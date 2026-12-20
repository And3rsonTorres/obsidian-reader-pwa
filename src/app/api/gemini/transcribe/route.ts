import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  enforceFetchMetadata,
  getClientIp,
  validateByokGeminiKey,
} from '@/lib/security/apiGuard';
import {
  buildSegmentsFromWordInfo,
  ParsedTranscriptSegment,
  RawWordInfoAnnotation,
} from '@/lib/ai/geminiHelpers';

export type TranscribedSegment = ParsedTranscriptSegment;

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/aiff',
  'audio/aac',
  'audio/ogg',
  'audio/flac',
  'audio/m4a',
  'audio/mp4',
  'audio/opus',
  'audio/webm',
]);

function normalizeAudioMime(raw: string): string {
  const base = raw.split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-wav') return 'audio/wav';
  if (base === 'audio/x-m4a' || base === 'audio/mp4') return 'audio/m4a';
  if (ALLOWED_AUDIO_MIMES.has(base)) return base;
  return 'audio/wav';
}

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

function splitPlainTextToSegments(
  plainText: string,
  offsetSeconds: number,
  durationSeconds: number
): TranscribedSegment[] {
  const sentences = plainText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length === 0) return [];
  const maxEnd = offsetSeconds + Math.max(1, durationSeconds);
  const totalChars = sentences.reduce((sum, s) => sum + s.length, 0) || 1;
  let cursor = 0;
  return sentences.map((sentence, idx) => {
    const span = (sentence.length / totalChars) * durationSeconds;
    const absStart = Number((offsetSeconds + cursor).toFixed(2));
    const absEnd = Number(Math.min(maxEnd, offsetSeconds + cursor + Math.max(0.8, span)).toFixed(2));
    cursor += span;
    return {
      id: `ai-cue-${Math.round(absStart * 100)}-${idx}`,
      startTime: absStart,
      endTime: Math.max(absStart + 0.4, absEnd),
      text: sentence,
    };
  });
}

export async function POST(request: NextRequest) {
  const blocked = enforceFetchMetadata(request);
  if (blocked) return blocked;

  const ip = getClientIp(request);
  const limit = checkRateLimit('gemini-transcribe', ip, 20, 60 * 1000);
  if (!limit.allowed) {
    const res = NextResponse.json(
      { error: 'Transcription rate limit exceeded. Please wait a moment.' },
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
          { error: 'BYOK mode: Add your personal Google Gemini API key in Settings to use AI transcription.' },
          { status: 401 }
        )
      );
    }

    const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const mimeType = normalizeAudioMime(typeof body?.mimeType === 'string' ? body.mimeType : 'audio/wav');
    const offsetSeconds =
      typeof body?.offsetSeconds === 'number' && Number.isFinite(body.offsetSeconds)
        ? Math.max(0, body.offsetSeconds)
        : 0;
    const durationSeconds =
      typeof body?.durationSeconds === 'number' && Number.isFinite(body.durationSeconds)
        ? Math.max(1, body.durationSeconds)
        : 60;
    const enableDiarization = body?.diarization !== false && durationSeconds <= 15 * 60;

    if (!audioBase64) {
      return applyApiSecurityHeaders(
        NextResponse.json({ error: 'Audio payload is required.' }, { status: 400 })
      );
    }
    if (audioBase64.length > 16_000_000) {
      return applyApiSecurityHeaders(
        NextResponse.json({ error: 'Audio chunk exceeds safe size limit (12 MB).' }, { status: 413 })
      );
    }

    // Dedicated gemini-transcribe-1 requires v1beta on @google/genai >= 3.8.0
    const ai = new GoogleGenAI({
      apiKey: activeKey,
      httpOptions: { apiVersion: 'v1beta', timeout: 60_000 },
    });

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-transcribe-1',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType,
          },
        ],
        generation_config: {
          transcription_config: {
            mode: {
              type: 'verbatim',
              timestamp_granularities: ['word'],
              ...(enableDiarization ? { diarization_mode: 'speaker' } : {}),
            },
          },
        },
        store: false,
      });

      // Extract text + UTF-8 byte-offset word_info annotations from model_output steps
      const steps = (interaction as { steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string; annotations?: RawWordInfoAnnotation[] }> }> }).steps || [];
      const segments: TranscribedSegment[] = [];

      for (const step of steps) {
        if (step.type !== 'model_output') continue;
        for (const item of step.content || []) {
          if (item.type === 'text' && typeof item.text === 'string' && item.text.trim()) {
            const parsed = buildSegmentsFromWordInfo(
              item.text,
              item.annotations || [],
              offsetSeconds,
              durationSeconds
            );
            if (parsed.length > 0) {
              segments.push(...parsed);
            } else {
              segments.push(...splitPlainTextToSegments(item.text, offsetSeconds, durationSeconds));
            }
          }
        }
      }

      if (segments.length === 0 && interaction.output_text?.trim()) {
        segments.push(
          ...splitPlainTextToSegments(interaction.output_text.trim(), offsetSeconds, durationSeconds)
        );
      }

      return applyApiSecurityHeaders(
        NextResponse.json({
          segments,
          model: 'gemini-transcribe-1',
          gateway: 'ai-studio',
        })
      );
    } catch (err) {
      const status = extractHttpStatus(err);
      const clientStatus = status === 401 || status === 403 || status === 429 ? status : 502;
      return applyApiSecurityHeaders(
        NextResponse.json(
          {
            error:
              clientStatus === 401 || clientStatus === 403
                ? 'Your Gemini API key was rejected upstream. Verify the key in Settings.'
                : clientStatus === 429
                ? 'Gemini transcription quota exceeded for your key.'
                : 'Gemini Transcribe 1 upstream request failed.',
          },
          { status: clientStatus }
        )
      );
    }
  } catch (err) {
    console.error('/api/gemini/transcribe POST error:', err);
    return applyApiSecurityHeaders(
      NextResponse.json({ error: 'Unexpected transcription request error.' }, { status: 500 })
    );
  }
}
