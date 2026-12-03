import { NextRequest, NextResponse } from 'next/server';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  enforceFetchMetadata,
  getClientIp,
  validateByokGeminiKey,
} from '@/lib/security/apiGuard';

type GatewayKind = 'ai-studio' | 'vertex-express';

const TRANSCRIBE_MODELS = [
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

export interface TranscribedSegment {
  id: string;
  startTime: number;
  endTime: number;
  text: string;
  speaker?: string;
}

function parseTimestampValue(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) return parseFloat(trimmed);
    const parts = trimmed.split(':').map(Number);
    if (parts.every(n => Number.isFinite(n))) {
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
  }
  return null;
}

function extractSegmentsFromResponse(
  rawText: string,
  offsetSeconds: number,
  durationSeconds: number
): TranscribedSegment[] {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let parsed: any = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const arrMatch = cleaned.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      try {
        parsed = JSON.parse(arrMatch[0]);
      } catch {
        parsed = null;
      }
    }
  }

  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.segments)
      ? parsed.segments
      : Array.isArray(parsed?.cues)
        ? parsed.cues
        : [];

  const maxEnd = offsetSeconds + Math.max(1, durationSeconds);
  const results: TranscribedSegment[] = [];

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const text = typeof item?.text === 'string' ? item.text.trim() : '';
    if (!text) continue;

    let relStart = parseTimestampValue(item?.start ?? item?.startTime);
    let relEnd = parseTimestampValue(item?.end ?? item?.endTime);

    // Distribute timestamps proportionally if a model omitted them
    if (relStart === null) {
      relStart = (i / Math.max(1, list.length)) * durationSeconds;
    }
    if (relEnd === null || relEnd <= relStart) {
      const nextStart = parseTimestampValue(list[i + 1]?.start ?? list[i + 1]?.startTime);
      relEnd =
        nextStart !== null && nextStart > relStart
          ? nextStart
          : Math.min(durationSeconds, relStart + Math.max(2, durationSeconds / Math.max(1, list.length)));
    }

    // Clamp relative times inside the chunk duration before applying chunk offset
    const clampedStart = Math.max(0, Math.min(durationSeconds, relStart));
    const clampedEnd = Math.max(clampedStart + 0.4, Math.min(durationSeconds, relEnd));

    const absStart = Number((offsetSeconds + clampedStart).toFixed(2));
    const absEnd = Number(Math.min(maxEnd, offsetSeconds + clampedEnd).toFixed(2));
    const speaker =
      typeof item?.speaker === 'string' && item.speaker.trim() && item.speaker.trim().toLowerCase() !== 'unknown'
        ? item.speaker.trim().slice(0, 40)
        : undefined;

    results.push({
      id: `ai-cue-${Math.round(absStart * 100)}-${i}`,
      startTime: absStart,
      endTime: Math.max(absStart + 0.5, absEnd),
      text,
      ...(speaker ? { speaker } : {}),
    });
  }

  // Fallback if model returned plain transcript text instead of JSON
  if (results.length === 0 && cleaned.length > 0 && !cleaned.startsWith('{') && !cleaned.startsWith('[')) {
    const sentences = cleaned
      .split(/(?<=[.!?])\s+/)
      .map(s => s.trim())
      .filter(Boolean);
    const totalChars = sentences.reduce((sum, s) => sum + s.length, 0) || 1;
    let cursor = 0;
    sentences.forEach((sentence, idx) => {
      const span = (sentence.length / totalChars) * durationSeconds;
      const absStart = Number((offsetSeconds + cursor).toFixed(2));
      const absEnd = Number(Math.min(maxEnd, offsetSeconds + cursor + Math.max(1, span)).toFixed(2));
      cursor += span;
      results.push({
        id: `ai-cue-${Math.round(absStart * 100)}-${idx}`,
        startTime: absStart,
        endTime: Math.max(absStart + 0.5, absEnd),
        text: sentence,
      });
    });
  }

  return results;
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
          { error: 'BYOK mode: Add your personal Google Gemini API key in Settings to use AI audiobook transcription.' },
          { status: 401 }
        )
      );
    }

    const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const mimeType =
      typeof body?.mimeType === 'string' && body.mimeType.startsWith('audio/')
        ? body.mimeType.trim()
        : 'audio/wav';
    const offsetSeconds =
      typeof body?.offsetSeconds === 'number' && Number.isFinite(body.offsetSeconds)
        ? Math.max(0, body.offsetSeconds)
        : 0;
    const durationSeconds =
      typeof body?.durationSeconds === 'number' && Number.isFinite(body.durationSeconds)
        ? Math.max(1, Math.min(300, body.durationSeconds))
        : 60;
    const bookTitle = typeof body?.bookTitle === 'string' ? body.bookTitle.trim().slice(0, 140) : '';
    const previousContext =
      typeof body?.previousContext === 'string' ? body.previousContext.trim().slice(-240) : '';
    const languageHint =
      typeof body?.languageHint === 'string' ? body.languageHint.trim().slice(0, 32) : '';

    if (!audioBase64) {
      return applyApiSecurityHeaders(
        NextResponse.json({ error: 'audioBase64 is required.' }, { status: 400 })
      );
    }
    // Keep safely under Vercel serverless request limits (~4.5 MB)
    if (audioBase64.length > 4_200_000) {
      return applyApiSecurityHeaders(
        NextResponse.json(
          { error: 'Audio chunk exceeds 4.2 MB limit. Use a shorter chunk duration.' },
          { status: 413 }
        )
      );
    }

    const promptLines = [
      `Transcribe all spoken words in this ${Math.round(durationSeconds)}-second audio clip with accurate punctuation and natural sentence grouping.`,
      'Return ONLY a JSON object matching: {"segments":[{"start":0.0,"end":4.5,"text":"...","speaker":"Narrator"}]}.',
      `Timestamps "start" and "end" must be numbers in seconds relative to the start of THIS clip (0 to ${durationSeconds.toFixed(1)}).`,
      'Keep each segment concise (1-2 sentences, roughly 4-10 seconds) so readers can follow along live.',
      'Only include "speaker" if multiple distinct speakers are clearly heard (otherwise omit "speaker").',
      'If the clip is purely silence or music with no speech, return {"segments":[]}.',
    ];
    if (bookTitle) {
      promptLines.push(`Audiobook context title: "${bookTitle}".`);
    }
    if (previousContext) {
      promptLines.push(`Immediately preceding text for continuity (do not repeat it): "${previousContext}"`);
    }
    if (languageHint) {
      promptLines.push(`Primary language hint: ${languageHint}.`);
    }

    const payload = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: promptLines.join('\n') },
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 4096,
        responseMimeType: 'application/json',
      },
    };

    const candidates: Array<{ gateway: GatewayKind; model: string }> = [];
    for (const gateway of ['ai-studio', 'vertex-express'] as const) {
      for (const model of TRANSCRIBE_MODELS) {
        candidates.push({ gateway, model });
      }
    }

    let lastStatus = 502;
    let skipAiStudio = false;

    for (const candidate of candidates) {
      if (skipAiStudio && candidate.gateway === 'ai-studio') continue;

      const res = await fetch(buildEndpointUrl(candidate.gateway, candidate.model), {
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
          const cues = extractSegmentsFromResponse(text, offsetSeconds, durationSeconds);
          return applyApiSecurityHeaders(
            NextResponse.json({
              cues,
              model: candidate.model,
              gateway: candidate.gateway,
            })
          );
        }
      }

      lastStatus = res.status;
      if (candidate.gateway === 'ai-studio' && (res.status === 401 || res.status === 403)) {
        skipAiStudio = true;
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
              ? 'Your Gemini API key was rejected upstream. Verify it in Settings.'
              : 'Gemini audio transcription failed.',
        },
        { status: clientStatus }
      )
    );
  } catch (err) {
    console.error('/api/gemini/transcribe POST error:', err);
    return applyApiSecurityHeaders(
      NextResponse.json({ error: 'Unexpected transcription request error.' }, { status: 500 })
    );
  }
}
