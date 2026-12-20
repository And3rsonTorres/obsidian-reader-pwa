import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  enforceFetchMetadata,
  getClientIp,
  validateByokGeminiKey,
} from '@/lib/security/apiGuard';

const MODEL_CANDIDATES = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
] as const;

type ThinkingLevel = 'low' | 'medium' | 'high';

function extractHttpStatus(err: unknown): number {
  if (err && typeof err === 'object') {
    const rec = err as { status?: number; statusCode?: number; code?: number };
    const code = rec.status ?? rec.statusCode ?? rec.code;
    if (typeof code === 'number' && code >= 400 && code < 600) return code;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  if (/\b401\b|API_KEY_INVALID|UNAUTHENTICATED/i.test(msg)) return 401;
  if (/\b403\b|PERMISSION_DENIED/i.test(msg)) return 403;
  if (/\b429\b|RESOURCE_EXHAUSTED|RATE_LIMIT/i.test(msg)) return 429;
  return 502;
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
      api: 'interactions-v1',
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
    const wantsJson = body?.responseMimeType === 'application/json';
    const wantsStream = body?.stream === true && !wantsJson;
    const rawLevel = body?.thinkingLevel;
    const thinkingLevel: ThinkingLevel =
      rawLevel === 'low' || rawLevel === 'medium' || rawLevel === 'high' ? rawLevel : 'low';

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

    const ai = new GoogleGenAI({
      apiKey: activeKey,
      httpOptions: { timeout: 25_000 },
    });

    // Optional SSE streaming path for progressive answers (e.g. Ask-Book AI)
    if (wantsStream) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          try {
            const events = await ai.interactions.create({
              model: MODEL_CANDIDATES[0],
              input: prompt,
              ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
              generation_config: {
                thinking_level: thinkingLevel,
                max_output_tokens: 32_768,
              },
              store: false,
              stream: true,
            });
            for await (const ev of events) {
              const e = ev as { event_type?: string; delta?: { type?: string; text?: string } };
              if (e.event_type === 'content.delta' && e.delta?.type === 'text' && e.delta.text) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta: e.delta.text })}\n\n`));
              }
            }
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Stream error';
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: msg })}\n\n`));
          } finally {
            controller.close();
          }
        },
      });
      return new NextResponse(stream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Vary': 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site',
        },
      });
    }

    // Standard Interactions API call (no deprecated temperature/top_p/top_k; store: false for Pure BYOK privacy)
    let lastStatus = 502;
    for (const model of MODEL_CANDIDATES) {
      try {
        const interaction = await ai.interactions.create({
          model,
          input: wantsJson
            ? `${prompt}\n\nRespond with valid JSON only (no markdown fences).`
            : prompt,
          ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
          generation_config: {
            thinking_level: thinkingLevel,
            // Gemini 4 Hydrogen shares one 1M window across input, thinking, and output; keep >= 32,768
            max_output_tokens: 32_768,
          },
          store: false,
        });

        const text = (interaction.output_text || '').trim();
        if (text) {
          return applyApiSecurityHeaders(
            NextResponse.json({
              text,
              model,
              gateway: 'ai-studio',
              engineUsed: 'gemini',
            })
          );
        }
      } catch (err) {
        lastStatus = extractHttpStatus(err);
        if (lastStatus === 401 || lastStatus === 403 || lastStatus === 429) {
          break;
        }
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
