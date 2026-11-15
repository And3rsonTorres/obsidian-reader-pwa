import { TranscriptCue, AudiobookTranscript } from '@/types/transcript';

export function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hrs > 0) {
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function parseTimestampToSeconds(timestamp: string): number {
  // Supports "00:01:23.456", "01:23.456", "00:01:23,456", "[01:23.45]"
  const clean = timestamp.trim().replace(/[\[\]]/g, '').replace(',', '.');
  const parts = clean.split(':').map(Number);
  
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  } else if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return 0;
}

export function parseVttOrSrt(content: string, bookId: string): AudiobookTranscript {
  const lines = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const cues: TranscriptCue[] = [];
  
  let i = 0;
  // Skip WEBVTT header if present
  if (lines[0]?.trim().startsWith('WEBVTT')) {
    i++;
  }

  let cueIndex = 0;
  while (i < lines.length) {
    let line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    // Check if line is cue identifier (number or string)
    if (!line.includes('-->') && i + 1 < lines.length && lines[i + 1].includes('-->')) {
      i++;
      line = lines[i].trim();
    }

    if (line.includes('-->')) {
      const [startStr, endStr] = line.split('-->').map(s => s.trim().split(' ')[0]);
      const startTime = parseTimestampToSeconds(startStr);
      const endTime = parseTimestampToSeconds(endStr);

      i++;
      const textLines: string[] = [];
      while (i < lines.length && lines[i].trim() !== '') {
        // Strip any HTML tags from subtitle text
        const cleanText = lines[i].replace(/<[^>]+>/g, '').trim();
        if (cleanText) textLines.push(cleanText);
        i++;
      }

      const text = textLines.join(' ');
      if (text) {
        // Build word cues for fine-grained interactive clicking
        const words = text.split(/\s+/).map((word, wIdx, arr) => {
          const duration = endTime - startTime;
          const wordDuration = duration / arr.length;
          return {
            word,
            start: startTime + wIdx * wordDuration,
            end: startTime + (wIdx + 1) * wordDuration
          };
        });

        cues.push({
          id: `cue-${cueIndex++}`,
          startTime,
          endTime,
          text,
          words
        });
      }
    }
    i++;
  }

  return {
    id: `transcript-${bookId}`,
    bookId,
    format: content.includes('WEBVTT') ? 'vtt' : 'srt',
    cues
  };
}

export function parseLrc(content: string, bookId: string): AudiobookTranscript {
  const lines = content.split('\n');
  const cues: TranscriptCue[] = [];
  const timeRegex = /\[(\d{2}:\d{2}(?:\.\d{2,3})?)\](.*)/;

  const rawEntries: { time: number; text: string }[] = [];

  for (const line of lines) {
    const match = line.match(timeRegex);
    if (match) {
      const time = parseTimestampToSeconds(match[1]);
      const text = match[2].trim();
      if (text) {
        rawEntries.push({ time, text });
      }
    }
  }

  rawEntries.sort((a, b) => a.time - b.time);

  for (let i = 0; i < rawEntries.length; i++) {
    const current = rawEntries[i];
    const next = rawEntries[i + 1];
    const endTime = next ? next.time : current.time + 5; // default 5s for last cue

    cues.push({
      id: `lrc-${i}`,
      startTime: current.time,
      endTime,
      text: current.text
    });
  }

  return {
    id: `transcript-${bookId}`,
    bookId,
    format: 'lrc',
    cues
  };
}
