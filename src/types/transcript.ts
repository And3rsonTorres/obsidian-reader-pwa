export interface TranscriptCue {
  id: string;
  startTime: number; // in seconds
  endTime: number; // in seconds
  text: string;
  speaker?: string;
  words?: {
    word: string;
    start: number;
    end: number;
  }[];
}

export interface AudiobookTranscript {
  id: string;
  bookId: string;
  format: 'vtt' | 'srt' | 'lrc' | 'json';
  cues: TranscriptCue[];
  language?: string;
}
