'use client';

import React from 'react';
import { Book, BookHighlight } from '@/types/book';
import { ParsedEpub } from '@/lib/parsers/epubParser';
import { AudiobookTranscript, TranscriptCue } from '@/types/transcript';
import { EpubReader } from './EpubReader';
import { PdfReader } from './PdfReader';
import { ComicReader } from './ComicReader';
import { AudioBookPlayer } from './AudioBookPlayer';

interface ActiveReaderProps {
  book: Book;
  allBooks: Book[];
  parsedEpub: ParsedEpub | null;
  bookBlobUrl: string | null;
  highlights: BookHighlight[];
  transcripts: Record<string, AudiobookTranscript>;
  isImmersiveMode?: boolean;
  onToggleImmersiveMode?: () => void;
  onAddHighlight: (highlight: Omit<BookHighlight, 'id' | 'createdAt'>) => void;
  onSaveQuoteToNote: (quote: string, location: any) => void;
  onUpdateProgress: (progress: number, pageOrTime?: number) => void;
  onReuploadPdf?: (file: File, buffer: ArrayBuffer) => void;
  onReuploadEpub?: (file: File, buffer: ArrayBuffer) => void;
  onSelectBook: (book: Book) => void;
  onAudioPlaybackUpdate?: (time: number, duration: number) => void;
  onAppendTranscriptCue?: (cue: TranscriptCue) => void;
  isWhispersyncActive?: boolean;
  onToggleWhispersync?: () => void;
  whispersyncTime?: number;
  onOpenAskAi?: (selectedText?: string) => void;
}

export const ActiveReader: React.FC<ActiveReaderProps> = ({
  book,
  allBooks,
  parsedEpub,
  bookBlobUrl,
  highlights,
  transcripts,
  isImmersiveMode = false,
  onToggleImmersiveMode,
  onAddHighlight,
  onSaveQuoteToNote,
  onUpdateProgress,
  onReuploadPdf,
  onReuploadEpub,
  onSelectBook,
  onAudioPlaybackUpdate,
  onAppendTranscriptCue,
  isWhispersyncActive = false,
  onToggleWhispersync,
  whispersyncTime = 0,
  onOpenAskAi
}) => {
  const handleNextEpisode = () => {
    if (book.nextEpisodeId) {
      const nextBook = allBooks.find(b => b.id === book.nextEpisodeId);
      if (nextBook) onSelectBook(nextBook);
    }
  };

  const handlePrevEpisode = () => {
    if (book.prevEpisodeId) {
      const prevBook = allBooks.find(b => b.id === book.prevEpisodeId);
      if (prevBook) onSelectBook(prevBook);
    }
  };

  if (book.format === 'epub') {
    return (
      <EpubReader
        book={book}
        parsedEpub={parsedEpub}
        highlights={highlights}
        onAddHighlight={onAddHighlight}
        onSaveQuoteToNote={onSaveQuoteToNote}
        onUpdateProgress={onUpdateProgress}
        isWhispersyncActive={isWhispersyncActive}
        onToggleWhispersync={onToggleWhispersync}
        whispersyncTime={whispersyncTime}
        isImmersiveMode={isImmersiveMode}
        onToggleImmersiveMode={onToggleImmersiveMode}
        onReuploadEpub={onReuploadEpub}
        onOpenAskAi={onOpenAskAi}
      />
    );
  }

  if (book.format === 'pdf') {
    return (
      <PdfReader
        book={book}
        pdfBlobUrl={bookBlobUrl}
        highlights={highlights}
        onAddHighlight={onAddHighlight}
        onSaveQuoteToNote={onSaveQuoteToNote}
        onUpdateProgress={onUpdateProgress}
        isImmersiveMode={isImmersiveMode}
        onToggleImmersiveMode={onToggleImmersiveMode}
        onReuploadPdf={onReuploadPdf}
        onOpenAskAi={onOpenAskAi}
      />
    );
  }

  if (book.format === 'cbz' || book.format === 'cbr') {
    return (
      <ComicReader
        book={book}
        comicData={null}
        onUpdateProgress={onUpdateProgress}
        isImmersiveMode={isImmersiveMode}
        onToggleImmersiveMode={onToggleImmersiveMode}
      />
    );
  }

  if (book.format === 'audio') {
    return (
      <AudioBookPlayer
        book={book}
        audioBlobUrl={bookBlobUrl}
        transcript={transcripts[book.id] || null}
        onExtractQuoteToNote={onSaveQuoteToNote}
        onAppendTranscriptCue={onAppendTranscriptCue || (() => {})}
        onNextEpisode={handleNextEpisode}
        onPrevEpisode={handlePrevEpisode}
        onUpdateProgress={(time, dur) => {
          onAudioPlaybackUpdate?.(time, dur);
          onUpdateProgress(time / (dur || 1), time);
        }}
      />
    );
  }

  return (
    <div className="h-full flex flex-col items-center justify-center p-8 text-center text-xs text-[var(--text-muted)] space-y-2">
      <p className="font-semibold text-white">Unsupported Reader Format: {book.format}</p>
      <p>Convert this document to EPUB or PDF for interactive reading.</p>
    </div>
  );
};
