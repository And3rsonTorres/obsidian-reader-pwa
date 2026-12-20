export interface SpeechTurnInput {
  speaker: string;
  voice: string;
  text: string;
  style?: string;
}

export interface SpeechMetadataContentItem {
  type: 'text';
  text: string;
  annotations: Array<{
    type: 'speech_metadata';
    speaker: string;
    style?: string;
  }>;
}

export interface SpeechConfigEntry {
  speaker: string;
  voice: string;
}

/**
 * Builds Gemini 3.8 TTS Interactions API input items & speech_config from 1 or more speaker turns.
 * Places speaker & style strictly in `annotations` (`speech_metadata`) so `text` is spoken verbatim.
 */
export function buildTtsInteractionsPayload(
  turns: SpeechTurnInput[],
  allowedVoices: ReadonlySet<string>
): {
  input: SpeechMetadataContentItem[];
  speechConfig: SpeechConfigEntry[];
} {
  const voiceBySpeaker = new Map<string, string>();
  const input: SpeechMetadataContentItem[] = [];

  for (const t of turns) {
    const cleanText = t.text.trim();
    if (!cleanText) continue;
    const speaker = (t.speaker || 'Host').trim().slice(0, 48) || 'Host';
    const voice = allowedVoices.has(t.voice) ? t.voice : 'Kore';
    if (!voiceBySpeaker.has(speaker)) {
      voiceBySpeaker.set(speaker, voice);
    }
    input.push({
      type: 'text',
      text: cleanText,
      annotations: [
        {
          type: 'speech_metadata',
          speaker,
          ...(t.style?.trim() ? { style: t.style.trim().slice(0, 160) } : {}),
        },
      ],
    });
  }

  const speechConfig: SpeechConfigEntry[] = Array.from(voiceBySpeaker.entries()).map(
    ([speaker, voice]) => ({ speaker, voice })
  );

  return { input, speechConfig };
}

export interface RawWordInfoAnnotation {
  type?: string;
  start_index?: number;
  end_index?: number;
  start_offset?: string | number;
  end_offset?: string | number;
  speaker_id?: string;
  language_code?: string;
}

export interface ParsedTranscriptSegment {
  id: string;
  startTime: number;
  endTime: number;
  text: string;
  speaker?: string;
}

function parseOffsetSeconds(val: string | number | undefined): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim().replace(/s$/i, '');
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Converts Gemini Transcribe 1 (`gemini-transcribe-1`) Interactions API text + UTF-8 byte-offset
 * `word_info` annotations into Lunaris `TranscriptCue`-compatible sentence segments.
 * Correctly handles multi-byte UTF-8 characters (accents, emoji, CJK) by slicing on UTF-8 bytes.
 */
export function buildSegmentsFromWordInfo(
  fullText: string,
  annotations: RawWordInfoAnnotation[],
  offsetSeconds: number,
  durationSeconds: number
): ParsedTranscriptSegment[] {
  const utf8Bytes = Buffer.from(fullText, 'utf8');
  const wordInfos = annotations.filter(
    (a) =>
      (a.type === 'word_info' || a.start_offset !== undefined || a.end_offset !== undefined) &&
      typeof a.start_index === 'number' &&
      typeof a.end_index === 'number'
  );

  if (wordInfos.length === 0) {
    return [];
  }

  const maxEnd = offsetSeconds + Math.max(1, durationSeconds);
  const segments: ParsedTranscriptSegment[] = [];

  let currentWords: string[] = [];
  let segStart: number | null = null;
  let segEnd = 0;
  let currentSpeaker: string | undefined;

  const flush = () => {
    const joined = currentWords.join(' ').replace(/\s+([.,!?;:])/g, '$1').trim();
    if (!joined || segStart === null) {
      currentWords = [];
      segStart = null;
      return;
    }
    const absStart = Number((offsetSeconds + Math.max(0, segStart)).toFixed(2));
    const absEnd = Number(
      Math.min(maxEnd, offsetSeconds + Math.max(segStart + 0.4, segEnd)).toFixed(2)
    );
    segments.push({
      id: `ai-cue-${Math.round(absStart * 100)}-${segments.length}`,
      startTime: absStart,
      endTime: Math.max(absStart + 0.4, absEnd),
      text: joined,
      ...(currentSpeaker ? { speaker: currentSpeaker } : {}),
    });
    currentWords = [];
    segStart = null;
  };

  for (const w of wordInfos) {
    const startIdx = Math.max(0, Math.min(utf8Bytes.length, w.start_index!));
    const endIdx = Math.max(startIdx, Math.min(utf8Bytes.length, w.end_index!));
    const wordText = utf8Bytes.subarray(startIdx, endIdx).toString('utf8').trim();
    if (!wordText) continue;

    const wStart = parseOffsetSeconds(w.start_offset) ?? segEnd;
    const wEnd = parseOffsetSeconds(w.end_offset) ?? wStart + 0.35;
    const speaker = w.speaker_id?.trim() || undefined;

    // Split segment on speaker change, sentence-ending punctuation, or >= 18 words
    if (currentWords.length > 0 && speaker && currentSpeaker && speaker !== currentSpeaker) {
      flush();
    }

    if (segStart === null) segStart = wStart;
    segEnd = Math.max(segEnd, wEnd);
    currentSpeaker = speaker || currentSpeaker;
    currentWords.push(wordText);

    if (/[.!?]$/.test(wordText) || currentWords.length >= 18) {
      flush();
    }
  }

  flush();
  return segments;
}
