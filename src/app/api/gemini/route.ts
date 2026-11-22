import { NextRequest, NextResponse } from 'next/server';

type GatewayKind = 'ai-studio' | 'vertex-express';

const MODEL_CANDIDATES = [
  'gemini-flash-latest',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
] as const;

let cachedServerRoute: { gateway: GatewayKind; model: string } | null = null;

function buildEndpointUrl(gateway: GatewayKind, model: string): string {
  if (gateway === 'vertex-express') {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

export async function GET() {
  const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
  return NextResponse.json({
    configured,
    model: cachedServerRoute?.model || MODEL_CANDIDATES[0],
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    const systemInstruction =
      typeof body?.systemInstruction === 'string' ? body.systemInstruction.trim() : '';
    const responseMimeType =
      body?.responseMimeType === 'application/json' ? 'application/json' : undefined;
    const temperature =
      typeof body?.temperature === 'number' && Number.isFinite(body.temperature)
        ? Math.min(1.5, Math.max(0, body.temperature))
        : 0.7;
    const maxOutputTokens =
      typeof body?.maxOutputTokens === 'number' && Number.isFinite(body.maxOutputTokens)
        ? Math.min(4096, Math.max(128, Math.round(body.maxOutputTokens)))
        : 1600;

    if (!prompt) {
      return NextResponse.json({ error: 'Prompt is required.' }, { status: 400 });
    }
    if (prompt.length > 40_000) {
      return NextResponse.json({ error: 'Prompt exceeds 40,000 character limit.' }, { status: 413 });
    }

    const userKey = typeof body?.userApiKey === 'string' ? body.userApiKey.trim() : '';
    const serverKey = (process.env.GEMINI_API_KEY || '').trim();
    const activeKey = userKey.length > 10 ? userKey : serverKey;
    const usingServerKey = activeKey === serverKey && serverKey.length > 10;

    if (!activeKey) {
      return NextResponse.json(
        { error: 'Gemini API key is not configured on this server.' },
        { status: 503 }
      );
    }

    const payload: Record<string, unknown> = {
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature,
        maxOutputTokens,
        ...(responseMimeType ? { responseMimeType } : {}),
      },
    };

    if (systemInstruction) {
      payload.systemInstruction = {
        parts: [{ text: systemInstruction }],
      };
    }

    // Build ordered (gateway, model) candidates: try cached winning route first when using server key
    const candidates: Array<{ gateway: GatewayKind; model: string }> = [];
    if (usingServerKey && cachedServerRoute) {
      candidates.push(cachedServerRoute);
    }
    for (const gateway of ['ai-studio', 'vertex-express'] as const) {
      for (const model of MODEL_CANDIDATES) {
        if (!candidates.some((c) => c.gateway === gateway && c.model === model)) {
          candidates.push({ gateway, model });
        }
      }
    }

    let lastStatus = 502;
    let lastError = 'Gemini upstream request failed.';
    let aiStudioError: string | null = null;
    let skipAiStudio = false;

    for (const candidate of candidates) {
      if (skipAiStudio && candidate.gateway === 'ai-studio') continue;

      const url = buildEndpointUrl(candidate.gateway, candidate.model);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': activeKey,
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        const parts = data?.candidates?.[0]?.content?.parts;
        const text = Array.isArray(parts)
          ? parts
              .map((p: { text?: string; thought?: boolean }) =>
                !p?.thought && typeof p?.text === 'string' ? p.text : ''
              )
              .join('')
              .trim()
          : '';
        if (text) {
          if (usingServerKey) {
            cachedServerRoute = candidate;
          }
          return NextResponse.json({
            text,
            model: candidate.model,
            gateway: candidate.gateway,
            engineUsed: 'gemini',
          });
        }
      }

      lastStatus = res.status;
      try {
        const errJson = await res.json();
        lastError = errJson?.error?.message || `HTTP ${res.status}`;
      } catch {
        lastError = `HTTP ${res.status}`;
      }

      if (candidate.gateway === 'ai-studio' && !aiStudioError) {
        aiStudioError = `${candidate.model} (${res.status}): ${lastError}`;
      }
      // If AI Studio explicitly blocks the key (401/403), skip remaining AI Studio models and try Vertex Express
      if (candidate.gateway === 'ai-studio' && (res.status === 401 || res.status === 403)) {
        skipAiStudio = true;
      }
      if (res.status === 429) {
        break;
      }
    }

    return NextResponse.json(
      { error: aiStudioError || lastError },
      { status: lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected Gemini proxy error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
