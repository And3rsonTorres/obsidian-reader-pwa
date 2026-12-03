'use client';

import { TranscriptCue } from '@/types/transcript';
import { formatTime } from '@/lib/parsers/audioParser';
import { getBookBlob, getSettings } from '@/lib/storage/idb';

const TARGET_SAMPLE_RATE = 12_000; // 12 kHz mono 16-bit WAV (~1.44 MB/min raw, ideal speech clarity under Vercel 4.5 MB cap)
const DEFAULT_CHUNK_SECONDS = 60;

// Single-entry decoded AudioBuffer cache so resuming/jumping in the same book never re-decodes
let cachedDecodedBook: { key: string; buffer: AudioBuffer } | null = null;

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Downsample and mix a time range [startSec, endSec] of an AudioBuffer into a compact
 * 12 kHz mono 16-bit PCM WAV byte array suitable for fast Gemini multimodal transcription.
 */
function encodeSliceToMonoWav(
  audioBuffer: AudioBuffer,
  startSec: number,
  endSec: number
): Uint8Array {
  const srcRate = audioBuffer.sampleRate;
  const srcStart = Math.max(0, Math.floor(startSec * srcRate));
  const srcEnd = Math.min(audioBuffer.length, Math.ceil(endSec * srcRate));
  const srcLen = Math.max(1, srcEnd - srcStart);

  const ratio = srcRate / TARGET_SAMPLE_RATE;
  const outLen = Math.max(1, Math.floor(srcLen / ratio));
  const numChannels = audioBuffer.numberOfChannels;

  const channelArrays: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channelArrays.push(audioBuffer.getChannelData(ch));
  }

  const dataByteLen = outLen * 2;
  const wav = new Uint8Array(44 + dataByteLen);
  const view = new DataView(wav.buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) wav[offset + i] = s.charCodeAt(i);
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true); // linear PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataByteLen, true);

  let writeOffset = 44;
  for (let i = 0; i < outLen; i++) {
    const srcIdx = Math.min(audioBuffer.length - 1, srcStart + Math.floor(i * ratio));
    let sample = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      sample += channelArrays[ch][srcIdx] || 0;
    }
    sample /= numChannels;
    const clamped = Math.max(-1, Math.min(1, sample));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(writeOffset, int16, true);
    writeOffset += 2;
  }

  return wav;
}

async function decodeAudioForBook(
  bookId: string,
  audioBlobUrl?: string | null
): Promise<AudioBuffer> {
  if (cachedDecodedBook && cachedDecodedBook.key === bookId) {
    return cachedDecodedBook.buffer;
  }

  let arrayBuffer: ArrayBuffer | null = null;
  if (audioBlobUrl) {
    try {
      const res = await fetch(audioBlobUrl);
      if (res.ok) arrayBuffer = await res.arrayBuffer();
    } catch {
      // Fall back to IndexedDB directly
    }
  }
  if (!arrayBuffer) {
    const storedBlob = await getBookBlob(bookId);
    if (storedBlob) {
      arrayBuffer = await storedBlob.arrayBuffer();
    }
  }
  if (!arrayBuffer) {
    throw new Error(
      'Audio file is not cached on this device yet. Upload or sync the audiobook file first.'
    );
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is unavailable in this browser.');
  }

  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    cachedDecodedBook = { key: bookId, buffer: decoded };
    return decoded;
  } finally {
    await ctx.close().catch(() => {});
  }
}

export function clearDecodedAudioCache(cacheKey?: string): void {
  if (!cacheKey || cachedDecodedBook?.key === cacheKey) {
    cachedDecodedBook = null;
  }
}

/**
 * Merge newly transcribed cues into existing cues cleanly without duplicating the same time range.
 */
export function mergeTranscriptCues(
  existing: TranscriptCue[],
  incoming: TranscriptCue[]
): TranscriptCue[] {
  if (incoming.length === 0) return existing;
  const minIn = Math.min(...incoming.map(c => c.startTime));
  const maxIn = Math.max(...incoming.map(c => c.endTime));

  // Keep existing cues outside the newly transcribed chunk window (small 0.5s guard)
  const kept = existing.filter(c => c.endTime <= minIn + 0.5 || c.startTime >= maxIn - 0.5);
  return [...kept, ...incoming].sort((a, b) => a.startTime - b.startTime);
}

function isWindowAlreadyCovered(
  existing: TranscriptCue[],
  startSec: number,
  endSec: number
): boolean {
  const windowLen = Math.max(1, endSec - startSec);
  let covered = 0;
  for (const cue of existing) {
    const overlapStart = Math.max(startSec, cue.startTime);
    const overlapEnd = Math.min(endSec, cue.endTime);
    if (overlapEnd > overlapStart) {
      covered += overlapEnd - overlapStart;
    }
  }
  return covered / windowLen >= 0.45;
}

export interface ProgressiveTranscribeProgress {
  phase: 'decoding' | 'transcribing' | 'completed';
  completedChunks: number;
  totalChunks: number;
  currentWindowStart: number;
  currentWindowEnd: number;
  model?: string;
}

export interface ProgressiveTranscribeOptions {
  bookId: string;
  bookTitle: string;
  audioBlobUrl?: string | null;
  startFromSeconds: number;
  existingCues: TranscriptCue[];
  includeEarlierSegments?: boolean;
  chunkSeconds?: number;
  signal: AbortSignal;
  onProgress: (progress: ProgressiveTranscribeProgress) => void;
  onChunkReady: (cues: TranscriptCue[], model?: string) => void;
}

/**
 * Playhead-First Progressive AI Transcription:
 * 1. Decodes the audiobook once in browser memory.
 * 2. Queues 60s chunks starting right at `startFromSeconds` -> end of file (and optionally 0 -> playhead after).
 * 3. Skips any chunk already covered by existing cached cues.
 * 4. Sends compact 12 kHz mono WAV chunks to `/api/gemini/transcribe` and emits synced cues as each chunk completes.
 */
export async function transcribeAudioProgressive(
  opts: ProgressiveTranscribeOptions
): Promise<{ totalAdded: number; skippedChunks: number }> {
  const {
    bookId,
    bookTitle,
    audioBlobUrl,
    startFromSeconds,
    existingCues,
    includeEarlierSegments = false,
    chunkSeconds = DEFAULT_CHUNK_SECONDS,
    signal,
    onProgress,
    onChunkReady,
  } = opts;

  onProgress({
    phase: 'decoding',
    completedChunks: 0,
    totalChunks: 1,
    currentWindowStart: startFromSeconds,
    currentWindowEnd: startFromSeconds + chunkSeconds,
  });

  const audioBuffer = await decodeAudioForBook(bookId, audioBlobUrl);
  if (signal.aborted) return { totalAdded: 0, skippedChunks: 0 };

  const totalDur = audioBuffer.duration;
  const totalChunkCount = Math.max(1, Math.ceil(totalDur / chunkSeconds));
  const playheadChunkIdx = Math.min(
    totalChunkCount - 1,
    Math.max(0, Math.floor(startFromSeconds / chunkSeconds))
  );

  // Build Playhead-First chunk order
  const orderedIndices: number[] = [];
  for (let i = playheadChunkIdx; i < totalChunkCount; i++) {
    orderedIndices.push(i);
  }
  if (includeEarlierSegments) {
    for (let i = 0; i < playheadChunkIdx; i++) {
      orderedIndices.push(i);
    }
  }

  let runningCues = [...existingCues];
  let completedChunks = 0;
  let skippedChunks = 0;
  let totalAdded = 0;
  let lastContext = '';
  let lastModel: string | undefined;

  for (const idx of orderedIndices) {
    if (signal.aborted) break;

    const startSec = idx * chunkSeconds;
    const endSec = Math.min(totalDur, (idx + 1) * chunkSeconds);
    const durSec = Math.max(1, endSec - startSec);

    if (isWindowAlreadyCovered(runningCues, startSec, endSec)) {
      completedChunks++;
      skippedChunks++;
      const trailingCue = runningCues
        .filter(c => c.endTime <= endSec + 1)
        .slice(-1)[0];
      if (trailingCue) lastContext = trailingCue.text.slice(-180);
      continue;
    }

    onProgress({
      phase: 'transcribing',
      completedChunks,
      totalChunks: orderedIndices.length,
      currentWindowStart: startSec,
      currentWindowEnd: endSec,
      model: lastModel,
    });

    const wavBytes = encodeSliceToMonoWav(audioBuffer, startSec, endSec);
    const audioBase64 = uint8ToBase64(wavBytes);
    const currentSettings = await getSettings().catch(() => null);
    const userApiKey = currentSettings?.geminiApiKey?.trim() || '';

    if (userApiKey.length < 20) {
      throw new Error('BYOK mode: Add your personal Google Gemini API key in Settings to use AI audiobook transcription.');
    }

    const res = await fetch('/api/gemini/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        audioBase64,
        mimeType: 'audio/wav',
        offsetSeconds: startSec,
        durationSeconds: durSec,
        bookTitle,
        previousContext: lastContext,
        userApiKey,
      }),
    });

    if (!res.ok) {
      let errMsg = `Transcription failed (HTTP ${res.status})`;
      try {
        const errData = await res.json();
        if (errData?.error) errMsg = errData.error;
      } catch {
        // Keep status message
      }
      throw new Error(errMsg);
    }

    const data = await res.json();
    const newCues: TranscriptCue[] = Array.isArray(data?.cues) ? data.cues : [];
    lastModel = typeof data?.model === 'string' ? data.model : lastModel;

    if (newCues.length > 0) {
      runningCues = mergeTranscriptCues(runningCues, newCues);
      totalAdded += newCues.length;
      lastContext = newCues[newCues.length - 1].text.slice(-180);
      onChunkReady(newCues, lastModel);
    }

    completedChunks++;
    onProgress({
      phase: 'transcribing',
      completedChunks,
      totalChunks: orderedIndices.length,
      currentWindowStart: startSec,
      currentWindowEnd: endSec,
      model: lastModel,
    });
  }

  onProgress({
    phase: 'completed',
    completedChunks: orderedIndices.length,
    totalChunks: orderedIndices.length,
    currentWindowStart: totalDur,
    currentWindowEnd: totalDur,
    model: lastModel,
  });

  return { totalAdded, skippedChunks };
}

function formatVttTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(
    2,
    '0'
  )}.${String(ms).padStart(3, '0')}`;
}

export function formatTranscriptAsVtt(cues: TranscriptCue[]): string {
  const lines = ['WEBVTT', ''];
  for (const cue of cues) {
    lines.push(`${formatVttTimestamp(cue.startTime)} --> ${formatVttTimestamp(cue.endTime)}`);
    lines.push(cue.speaker ? `<v ${cue.speaker}>${cue.text}` : cue.text);
    lines.push('');
  }
  return lines.join('\n');
}

export function formatTranscriptAsMarkdown(bookTitle: string, cues: TranscriptCue[]): string {
  const lines = [`# ${bookTitle} — AI Transcript`, ''];
  for (const cue of cues) {
    const stamp = formatTime(cue.startTime);
    const prefix = cue.speaker ? `**${cue.speaker}** ` : '';
    lines.push(`- **[${stamp}]** ${prefix}${cue.text}`);
  }
  lines.push('');
  return lines.join('\n');
}
