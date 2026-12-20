import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  enforceFetchMetadata,
  getClientIp,
  validateByokGeminiKey,
} from '@/lib/security/apiGuard';
import { buildTtsInteractionsPayload, SpeechTurnInput } from '@/lib/ai/geminiHelpers';

const SINGLE_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
] as const;

const MULTI_SPEAKER_TTS_MODELS = [
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
] as const;

const ALLOWED_VOICES = new Set([
  'Kore',
  'Puck',
  'Zephyr',
  'Charon',
  'Aoede',
  'Fenrir',
  'Leda',
  'Orus',
  'Callirrhoe',
  'Algieba',
]);

/**
 * Defensive RIFF WAV header wrapper ONLY if upstream returns headerless audio/l16 or audio/pcm.
 * Gemini 3.8 TTS unary Interactions requests default to standard `audio/wav`.
 */
function ensureWavBuffer(rawBuffer: Buffer, mimeType: string): Buffer {
  if (
    rawBuffer.length >= 12 &&
    rawBuffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    rawBuffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return rawBuffer;
  }

  const rateMatch = mimeType.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = rawBuffer.length;

  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 4, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 4, 'ascii');
  header.write('fmt ', 12, 4, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 4, 'ascii');
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, rawBuffer]);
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

export async function POST(request: NextRequest) {
  const blocked = enforceFetchMetadata(request);
  if (blocked) return blocked;

  const ip = getClientIp(request);
  const limit = checkRateLimit('gemini-tts', ip, 30, 60 * 1000);
  if (!limit.allowed) {
    const res = NextResponse.json(
      { error: 'TTS rate limit exceeded. Please wait a moment.' },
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
          { error: 'BYOK mode: Add your personal Google Gemini API key in Settings for neural TTS (or use built-in Device Voice).' },
          { status: 401 }
        )
      );
    }

    // Support both single-turn `{ text, voice, style }` and native multi-speaker `{ turns: [...] }`
    const rawTurns: SpeechTurnInput[] = [];
    if (Array.isArray(body?.turns) && body.turns.length > 0) {
      let totalChars = 0;
      for (const t of body.turns.slice(0, 24)) {
        const text = typeof t?.text === 'string' ? t.text.trim() : '';
        if (!text) continue;
        totalChars += text.length;
        rawTurns.push({
          speaker: typeof t?.speaker === 'string' && t.speaker.trim() ? t.speaker.trim() : 'Host',
          voice: typeof t?.voice === 'string' && ALLOWED_VOICES.has(t.voice.trim()) ? t.voice.trim() : 'Kore',
          text,
          style: typeof t?.style === 'string' ? t.style.trim() : undefined,
        });
      }
      if (totalChars > 12_000) {
        return applyApiSecurityHeaders(
          NextResponse.json({ error: 'Multi-speaker TTS script exceeds 12,000 character limit.' }, { status: 413 })
        );
      }
    } else {
      const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
      const requestedVoice = typeof body?.voice === 'string' ? body.voice.trim() : 'Kore';
      const voice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';
      const speaker = typeof body?.speaker === 'string' && body.speaker.trim() ? body.speaker.trim() : 'Narrator';
      const style = typeof body?.style === 'string' ? body.style.trim() : undefined;

      if (!rawText) {
        return applyApiSecurityHeaders(
          NextResponse.json({ error: 'Text is required for TTS synthesis.' }, { status: 400 })
        );
      }
      if (rawText.length > 2000) {
        return applyApiSecurityHeaders(
          NextResponse.json({ error: 'TTS segment exceeds 2,000 character limit.' }, { status: 413 })
        );
      }
      rawTurns.push({ speaker, voice, text: rawText, style });
    }

    if (rawTurns.length === 0) {
      return applyApiSecurityHeaders(
        NextResponse.json({ error: 'At least one non-empty speech turn is required.' }, { status: 400 })
      );
    }

    const isMultiSpeaker = new Set(rawTurns.map((t) => t.speaker)).size > 1 || rawTurns.length > 1;
    const { input, speechConfig } = buildTtsInteractionsPayload(rawTurns, ALLOWED_VOICES);
    const models = isMultiSpeaker ? MULTI_SPEAKER_TTS_MODELS : SINGLE_TTS_MODELS;

    const ai = new GoogleGenAI({
      apiKey: activeKey,
      httpOptions: { timeout: isMultiSpeaker ? 60_000 : 25_000 },
    });

    let lastStatus = 502;
    for (const model of models) {
      try {
        const interaction = await ai.interactions.create({
          model,
          input,
          response_modalities: ['audio'],
          generation_config: {
            speech_config: speechConfig,
          },
          store: false,
        });

        const audio = interaction.output_audio;
        if (audio?.data) {
          const mimeType = String(audio.mime_type || 'audio/wav');
          const rawBuffer = Buffer.from(audio.data, 'base64');
          const isCompressed =
            mimeType.includes('mpeg') ||
            mimeType.includes('mp3') ||
            mimeType.includes('ogg') ||
            mimeType.includes('mp4');

          const finalBuffer = isCompressed ? rawBuffer : ensureWavBuffer(rawBuffer, mimeType);
          const finalMime = isCompressed ? mimeType : 'audio/wav';

          return new NextResponse(new Uint8Array(finalBuffer), {
            status: 200,
            headers: {
              'Content-Type': finalMime,
              'Cache-Control': 'private, max-age=300',
              'Cross-Origin-Resource-Policy': 'same-origin',
              'Vary': 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site',
              'X-Lunaris-Tts-Model': model,
              'X-Lunaris-Tts-Voice': speechConfig.map((s) => s.voice).join(','),
            },
          });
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
        { error: 'Gemini TTS synthesis failed.' },
        { status: clientStatus }
      )
    );
  } catch (err) {
    console.error('/api/gemini/tts POST error:', err);
    return applyApiSecurityHeaders(
      NextResponse.json({ error: 'Unexpected TTS request error.' }, { status: 500 })
    );
  }
}
