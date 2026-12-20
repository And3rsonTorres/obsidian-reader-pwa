import { PodcastEpisode, PodcastTurn } from '@/types/writing';

export interface PodcastVoiceOption {
  id: string;
  label: string;
  vibe: string;
}

/** The 10 neural voices supported by /api/gemini/tts */
export const PODCAST_VOICES: readonly PodcastVoiceOption[] = [
  { id: 'Kore', label: 'Kore', vibe: 'Warm & clear host' },
  { id: 'Puck', label: 'Puck', vibe: 'Curious & lively co-host' },
  { id: 'Zephyr', label: 'Zephyr', vibe: 'Calm sunlit narrator' },
  { id: 'Charon', label: 'Charon', vibe: 'Deep & thoughtful critic' },
  { id: 'Aoede', label: 'Aoede', vibe: 'Expressive storyteller' },
  { id: 'Fenrir', label: 'Fenrir', vibe: 'Crisp & direct analyst' },
  { id: 'Leda', label: 'Leda', vibe: 'Gentle & reflective' },
  { id: 'Orus', label: 'Orus', vibe: 'Grounded & steady' },
  { id: 'Callirrhoe', label: 'Callirrhoe', vibe: 'Bright & conversational' },
  { id: 'Algieba', label: 'Algieba', vibe: 'Measured essayist' },
];

const TARGET_SAMPLE_RATE = 24_000;
const PAUSE_BETWEEN_TURNS_SEC = 0.28;

/**
 * Pure RIFF/WAVE 16-bit mono PCM encoder.
 * Works identically in Node (unit tests) and browser environments.
 */
export function encodeMonoWav16(samples: Float32Array, sampleRate = TARGET_SAMPLE_RATE): ArrayBuffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

/**
 * Linearly resamples a mono Float32Array from srcRate to dstRate.
 */
function resampleMono(input: Float32Array, srcRate: number, dstRate: number): Float32Array {
  if (srcRate === dstRate || input.length === 0) return input;
  const ratio = srcRate / dstRate;
  const outLen = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

export interface SynthesizeWavProgress {
  completedTurns: number;
  totalTurns: number;
  statusMessage: string;
}

/**
 * Synthesizes every turn of a PodcastEpisode via BYOK /api/gemini/tts,
 * stitches all turns into a single 24 kHz mono WAV Blob with natural 280 ms pauses,
 * and returns sample-accurate per-turn startTime/endTime timestamps.
 */
export async function synthesizePodcastWav(
  episode: PodcastEpisode,
  apiKey: string,
  options: {
    onProgress?: (p: SynthesizeWavProgress) => void;
    signal?: AbortSignal;
    /** When true (default for multi-turn episodes), tries native 1-call Gemini 3.8 multi-speaker TTS first, falling back to per-turn stitching if needed */
    fastMultiSpeaker?: boolean;
  } = {}
): Promise<{ blob: Blob; durationSec: number; timedTurns: PodcastTurn[] }> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('A personal Gemini API key is required to render downloadable .wav podcast audio.');
  }
  if (episode.turns.length === 0) {
    throw new Error('Cannot render audio for an episode with no dialogue turns.');
  }

  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!AudioCtx) {
    throw new Error('Web Audio API is unavailable in this browser.');
  }

  // Fast Multi-Speaker path: 1 expressive Gemini 3.8 TTS Interactions call for the whole episode
  const useFastMulti = options.fastMultiSpeaker !== false && episode.turns.length > 1;
  if (useFastMulti) {
    try {
      options.onProgress?.({
        completedTurns: 0,
        totalTurns: episode.turns.length,
        statusMessage: `Synthesizing ${episode.turns.length}-turn multi-speaker dialogue via Gemini 3.8 TTS…`,
      });
      const multiRes = await fetch('/api/gemini/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          turns: episode.turns.map((t) => ({
            speaker: t.speakerName,
            voice: t.speaker === 'hostB' ? episode.hostBVoice : episode.hostAVoice,
            text: t.text,
          })),
          userApiKey: cleanKey,
        }),
        signal: options.signal,
      });

      if (multiRes.ok) {
        const rawBuf = await multiRes.arrayBuffer();
        const blob = new Blob([rawBuf], { type: multiRes.headers.get('Content-Type') || 'audio/wav' });
        const probeCtx = new AudioCtx();
        let durationSec = 0;
        try {
          const decoded = await probeCtx.decodeAudioData(rawBuf.slice(0));
          durationSec = Number(decoded.duration.toFixed(2));
        } finally {
          await probeCtx.close().catch(() => {});
        }
        // Distribute proportional turn timestamps across the unified audio duration
        const totalChars = episode.turns.reduce((sum, t) => sum + Math.max(1, t.text.length), 0) || 1;
        let cursor = 0;
        const timedTurns: PodcastTurn[] = episode.turns.map((t) => {
          const span = (Math.max(1, t.text.length) / totalChars) * durationSec;
          const startTime = Number(cursor.toFixed(2));
          cursor += span;
          const endTime = Number(Math.min(durationSec, cursor).toFixed(2));
          return { ...t, startTime, endTime };
        });
        options.onProgress?.({
          completedTurns: episode.turns.length,
          totalTurns: episode.turns.length,
          statusMessage: 'Podcast audio ready!',
        });
        return { blob, durationSec, timedTurns };
      }
      if (multiRes.status === 401 || multiRes.status === 403) {
        const errBody = await multiRes.json().catch(() => ({}));
        throw new Error((errBody as { error?: string })?.error || 'Gemini API key rejected.');
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      // Fall through to per-turn WAV stitching for resilience
    }
  }

  const audioCtx = new AudioCtx();
  const segments: Float32Array[] = [];
  const timedTurns: PodcastTurn[] = [];
  const pauseSamples = Math.round(TARGET_SAMPLE_RATE * PAUSE_BETWEEN_TURNS_SEC);
  let cursorSamples = 0;

  try {
    for (let i = 0; i < episode.turns.length; i++) {
      if (options.signal?.aborted) {
        throw new DOMException('Podcast rendering cancelled', 'AbortError');
      }

      const turn = episode.turns[i];
      const voice = turn.speaker === 'hostB' ? episode.hostBVoice : episode.hostAVoice;
      options.onProgress?.({
        completedTurns: i,
        totalTurns: episode.turns.length,
        statusMessage: `Rendering turn ${i + 1} of ${episode.turns.length} (${turn.speakerName})…`,
      });

      let res: Response | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        res = await fetch('/api/gemini/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: turn.text,
            voice,
            userApiKey: cleanKey,
          }),
          signal: options.signal,
        });
        if (res.status === 429 && attempt === 0) {
          const retryAfter = Math.min(10, Math.max(2, Number(res.headers.get('Retry-After')) || 3));
          options.onProgress?.({
            completedTurns: i,
            totalTurns: episode.turns.length,
            statusMessage: `Pausing ${retryAfter}s for TTS rate limit…`,
          });
          await new Promise((r) => setTimeout(r, retryAfter * 1000));
          continue;
        }
        break;
      }

      if (!res || !res.ok) {
        const errBody = await res?.json().catch(() => ({}));
        throw new Error(
          (errBody as { error?: string })?.error ||
            `TTS synthesis failed on turn ${i + 1} (HTTP ${res?.status || 500}).`
        );
      }

      const rawBuf = await res.arrayBuffer();
      const decoded = await audioCtx.decodeAudioData(rawBuf.slice(0));

      // Mix down to mono
      const mono = new Float32Array(decoded.length);
      for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
        const chData = decoded.getChannelData(ch);
        for (let s = 0; s < decoded.length; s++) {
          mono[s] += chData[s] / decoded.numberOfChannels;
        }
      }
      const resampled = resampleMono(mono, decoded.sampleRate, TARGET_SAMPLE_RATE);

      const startTime = Number((cursorSamples / TARGET_SAMPLE_RATE).toFixed(2));
      cursorSamples += resampled.length;
      const endTime = Number((cursorSamples / TARGET_SAMPLE_RATE).toFixed(2));

      segments.push(resampled);
      timedTurns.push({ ...turn, startTime, endTime });

      if (i < episode.turns.length - 1) {
        segments.push(new Float32Array(pauseSamples));
        cursorSamples += pauseSamples;
      }
    }

    const totalBuffer = new Float32Array(cursorSamples);
    let offset = 0;
    for (const seg of segments) {
      totalBuffer.set(seg, offset);
      offset += seg.length;
    }

    const wavBuffer = encodeMonoWav16(totalBuffer, TARGET_SAMPLE_RATE);
    const blob = new Blob([wavBuffer], { type: 'audio/wav' });
    const durationSec = Number((cursorSamples / TARGET_SAMPLE_RATE).toFixed(2));

    options.onProgress?.({
      completedTurns: episode.turns.length,
      totalTurns: episode.turns.length,
      statusMessage: 'Podcast audio ready!',
    });

    return { blob, durationSec, timedTurns };
  } finally {
    await audioCtx.close().catch(() => {});
  }
}

export interface WebSpeechEpisodeController {
  playFrom: (turnIndex: number) => void;
  pause: () => void;
  stop: () => void;
  setRate: (rate: number) => void;
}

/**
 * Zero-key fallback player using browser Web Speech API with distinct voices/pitches for Host A & Host B.
 */
export function createWebSpeechEpisodePlayer(
  turns: PodcastTurn[],
  callbacks: {
    onTurnChange: (index: number) => void;
    onPlayingChange: (playing: boolean) => void;
    onEnded: () => void;
  }
): WebSpeechEpisodeController {
  let activeIndex = 0;
  let rate = 1.0;
  let stopped = false;

  const pickVoices = (): { voiceA: SpeechSynthesisVoice | null; voiceB: SpeechSynthesisVoice | null } => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return { voiceA: null, voiceB: null };
    }
    const voices = window.speechSynthesis.getVoices();
    const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    const pool = enVoices.length >= 2 ? enVoices : voices;
    return {
      voiceA: pool[0] || null,
      voiceB: pool[1] || pool[0] || null,
    };
  };

  const speakTurn = (idx: number) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (stopped || idx < 0 || idx >= turns.length) {
      callbacks.onPlayingChange(false);
      if (!stopped && idx >= turns.length) callbacks.onEnded();
      return;
    }
    activeIndex = idx;
    callbacks.onTurnChange(idx);
    callbacks.onPlayingChange(true);

    const turn = turns[idx];
    const { voiceA, voiceB } = pickVoices();
    const utter = new SpeechSynthesisUtterance(turn.text);
    utter.rate = rate;
    if (turn.speaker === 'hostB') {
      if (voiceB) utter.voice = voiceB;
      utter.pitch = 0.92;
    } else {
      if (voiceA) utter.voice = voiceA;
      utter.pitch = 1.04;
    }
    utter.onend = () => {
      if (!stopped) speakTurn(idx + 1);
    };
    utter.onerror = () => {
      callbacks.onPlayingChange(false);
    };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  };

  return {
    playFrom: (turnIndex: number) => {
      stopped = false;
      speakTurn(Math.max(0, Math.min(turnIndex, turns.length - 1)));
    },
    pause: () => {
      stopped = true;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      callbacks.onPlayingChange(false);
    },
    stop: () => {
      stopped = true;
      activeIndex = 0;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      callbacks.onPlayingChange(false);
    },
    setRate: (nextRate: number) => {
      rate = nextRate;
      if (!stopped && typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
        speakTurn(activeIndex);
      }
    },
  };
}
