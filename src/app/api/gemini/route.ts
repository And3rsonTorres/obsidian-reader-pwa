import { NextRequest, NextResponse } from 'next/server';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  enforceFetchMetadata,
  getClientIp,
  validateByokGeminiKey,
} from '@/lib/security/apiGuard';

type GatewayKind = 'ai-studio' | 'vertex-express';

const MODEL_CANDIDATES = [
  'gemini-flash-latest',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
] as const;

function buildEndpointUrl(gateway: GatewayKind, model: string): string {
  if (gateway === 'vertex-express') {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

export async function GET(request: NextRequest) {
  const blocked = enforceFetchMetadata(request);
  if (blocked) return blocked;

  // Pure BYOK mode: never expose or consume a server-held GEMINI_API_KEY
  return applyApiSecurityHeaders(
    NextResponse.json({
      configured: false,
      mode: 'byok',
      model: MODEL_CANDIDATES[0],
    })
  );
}

export async function POST(request: NextRequest) {
  const blocked = enforceFetchMetadata(request);
  if (blocked) return blocked;

  const ip = getClientIp(request);
  const limit = checkRateLimit('gemini-text', ip, 30, 60 * 1000);
  if (!limit.allowed) {
    const res = NextResponse.json(
      { error: 'Rate limit exceeded. Please wait a moment and try again.' },
      { status: 429 }
    );
    res.headers.set('Retry-After', String(limit.retryAfterSec));
    return applyApiSecurityHeaders(res);
  }

  try {
    const body = await request.json();
    const activeKey = validateByokGeminiKey(body?.userApiKey);
    if (!activeKey) {
      return applyApiSecurityHeaders(
        NextResponse.json(
          { error: 'BYOK mode: Add your personal Google Gemini API key in Settings to use cloud AI features.' },
          { status: 401 }
        )
      );
    }

    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    const systemInstruction =
      typeof body?.systemInstruction === 'string' ? body.systemInstruction.trim().slice(0, 8_000) : '';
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
      return applyApiSecurityHeaders(
        NextResponse.json({ error: 'Prompt is required.' }, { status: 400 })
      );
    }
    if (prompt.length > 40_000) {
      return applyApiSecurityHeaders(
        NextResponse.json({ error: 'Prompt exceeds 40,000 character limit.' }, { status: 413 })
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

    const candidates: Array<{ gateway: GatewayKind; model: string }> = [];
    for (const gateway of ['ai-studio', 'vertex-express'] as const) {
      for (const model of MODEL_CANDIDATES) {
        candidates.push({ gateway, model });
      }
    }

    let lastStatus = 502;
    let skipAiStudio = false;
    let skipVertexExpress = false;

    for (const candidate of candidates) {
      if (skipAiStudio && candidate.gateway === 'ai-studio') continue;
      if (skipVertexExpress && candidate.gateway === 'vertex-express') continue;

      const url = buildEndpointUrl(candidate.gateway, candidate.model);
      let res: Response;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': activeKey,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15_000),
        });
      } catch {
        lastStatus = 504;
        continue;
      }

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
          return applyApiSecurityHeaders(
            NextResponse.json({
              text,
              model: candidate.model,
              gateway: candidate.gateway,
              engineUsed: 'gemini',
            })
          );
        }
      }

      lastStatus = res.status;
      if (res.status === 401 || res.status === 403) {
        if (candidate.gateway === 'ai-studio') skipAiStudio = true;
        else skipVertexExpress = true;
      }
      if (res.status === 429) {
        break;
      }
    }

    const clientStatus = lastStatus === 401 || lastStatus === 403 || lastStatus === 429 ? lastStatus : 502;
    return applyApiSecurityHeaders(
      NextResponse.json(
        {
          error:
            clientStatus === 401 || clientStatus === 403
              ? 'Your Gemini API key was rejected upstream. Verify the key in Settings.'
              : clientStatus === 429
              ? 'Gemini API quota exceeded for your key.'
              : 'Gemini upstream request failed.',
        },
        { status: clientStatus }
      )
    );
  } catch (err) {
    console.error('/api/gemini POST error:', err);
    return applyApiSecurityHeaders(
      NextResponse.json({ error: 'Unexpected AI request error.' }, { status: 500 })
    );
  }
}
