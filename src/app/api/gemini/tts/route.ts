import { NextRequest, NextResponse } from 'next/server';

type GatewayKind = 'ai-studio' | 'vertex-express';
type SchemaVariant = 'v38-voice' | 'prebuilt-voice';

const TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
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

let cachedTtsRoute: { gateway: GatewayKind; model: string; variant: SchemaVariant } | null = null;

function buildEndpointUrl(gateway: GatewayKind, model: string): string {
  if (gateway === 'vertex-express') {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

/**
 * Wrap raw 16-bit signed little-endian PCM bytes in a standard 44-byte RIFF WAV header
 * when upstream returns headerless audio/L16 or audio/pcm so HTML5 <audio> plays natively everywhere.
 */
function ensureWavBuffer(rawBytes: Buffer, mimeType: string): Buffer {
  // Already a complete WAV container ("RIFF....WAVE")
  if (
    rawBytes.length >= 12 &&
    rawBytes.toString('ascii', 0, 4) === 'RIFF' &&
    rawBytes.toString('ascii', 8, 12) === 'WAVE'
  ) {
    return rawBytes;
  }

  // Parse sample rate from mimeType like "audio/L16;codec=pcm;rate=24000" (default 24000 Hz mono 16-bit)
  const rateMatch = /rate=(\d+)/i.exec(mimeType);
  const sampleRate = rateMatch ? Math.max(8000, Math.min(48000, parseInt(rateMatch[1], 10))) : 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = rawBytes.length;

  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, rawBytes]);
}

function buildPayload(text: string, voice: string, variant: SchemaVariant): Record<string, unknown> {
  const voiceConfig =
    variant === 'v38-voice'
      ? { voice }
      : { prebuiltVoiceConfig: { voiceName: voice } };

  return {
    contents: [
      {
        role: 'user',
        parts: [{ text }],
      },
    ],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig,
      },
    },
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
    const requestedVoice = typeof body?.voice === 'string' ? body.voice.trim() : 'Kore';
    const voice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';

    if (!rawText) {
      return NextResponse.json({ error: 'Text is required for TTS synthesis.' }, { status: 400 });
    }
    if (rawText.length > 2000) {
      return NextResponse.json(
        { error: 'TTS segment exceeds 2,000 character limit.' },
        { status: 413 }
      );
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

    const candidates: Array<{ gateway: GatewayKind; model: string; variant: SchemaVariant }> = [];
    if (usingServerKey && cachedTtsRoute) {
      candidates.push(cachedTtsRoute);
    }
    for (const gateway of ['ai-studio', 'vertex-express'] as const) {
      for (const model of TTS_MODELS) {
        for (const variant of ['v38-voice', 'prebuilt-voice'] as const) {
          if (
            !candidates.some(
              c => c.gateway === gateway && c.model === model && c.variant === variant
            )
          ) {
            candidates.push({ gateway, model, variant });
          }
        }
      }
    }

    let lastStatus = 502;
    let lastError = 'Gemini TTS synthesis failed.';
    let skipAiStudio = false;

    for (const candidate of candidates) {
      if (skipAiStudio && candidate.gateway === 'ai-studio') continue;

      const res = await fetch(buildEndpointUrl(candidate.gateway, candidate.model), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': activeKey,
        },
        body: JSON.stringify(buildPayload(rawText, voice, candidate.variant)),
      });

      if (res.ok) {
        const data = await res.json();
        const parts = data?.candidates?.[0]?.content?.parts;
        if (Array.isArray(parts)) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const audioPart = parts.find((p: any) => p?.inlineData?.data);
          if (audioPart?.inlineData?.data) {
            const mimeType = String(audioPart.inlineData.mimeType || 'audio/wav');
            const rawBuffer = Buffer.from(audioPart.inlineData.data, 'base64');
            const isCompressed =
              mimeType.includes('mpeg') ||
              mimeType.includes('mp3') ||
              mimeType.includes('ogg') ||
              mimeType.includes('mp4');

            const finalBuffer = isCompressed ? rawBuffer : ensureWavBuffer(rawBuffer, mimeType);
            const finalMime = isCompressed ? mimeType : 'audio/wav';

            if (usingServerKey) cachedTtsRoute = candidate;

            return new NextResponse(new Uint8Array(finalBuffer), {
              status: 200,
              headers: {
                'Content-Type': finalMime,
                'Cache-Control': 'private, max-age=300',
                'X-Lunaris-Tts-Model': candidate.model,
                'X-Lunaris-Tts-Voice': voice,
              },
            });
          }
        }
      }

      lastStatus = res.status;
      try {
        const errJson = await res.json();
        lastError = errJson?.error?.message || `HTTP ${res.status}`;
      } catch {
        lastError = `HTTP ${res.status}`;
      }

      if (candidate.gateway === 'ai-studio' && (res.status === 401 || res.status === 403)) {
        skipAiStudio = true;
      }
      if (res.status === 429) {
        break;
      }
    }

    return NextResponse.json(
      { error: lastError },
      { status: lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected TTS proxy error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
