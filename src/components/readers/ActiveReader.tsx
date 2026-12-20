'use client';

import React, { useMemo, useCallback } from 'react';
import { CloudDownload } from 'lucide-react';
import { Book, BookHighlight, BookBookmark, BookQuoteSnippet } from '@/types/book';
import { ParsedEpub } from '@/lib/parsers/epubParser';
import { AudiobookTranscript, TranscriptCue } from '@/types/transcript';
import { normalizeSeriesKey, compareNatural } from '@/lib/metadata/seriesDetector';
import { SolisReflectionPayload } from '@/lib/appLinks';
import { EpubReader } from './EpubReader';
import { PdfReader } from './PdfReader';
import { ComicReader } from './ComicReader';
import { AudioBookPlayer } from './AudioBookPlayer';
import type { ReaderJumpTarget } from './HighlightPreviewPill';

interface ActiveReaderProps {
  book: Book;
  allBooks: Book[];
  parsedEpub: ParsedEpub | null;
  bookBlobUrl: string | null;
  highlights: BookHighlight[];
  bookmarks?: BookBookmark[];
  transcripts: Record<string, AudiobookTranscript>;
  isImmersiveMode?: boolean;
  onToggleImmersiveMode?: () => void;
  onBackToLibrary?: () => void;
  onAddHighlight: (highlight: Omit<BookHighlight, 'id' | 'createdAt'>) => void;
  onUpdateHighlight?: (highlight: BookHighlight) => void;
  onDeleteHighlight?: (highlightId: string) => void;
  onToggleBookmark?: (bookmark: Omit<BookBookmark, 'id' | 'createdAt'>) => void;
  onDeleteBookmark?: (bookmarkId: string) => void;
  onSaveQuoteToNote: (quote: string, location: string | number) => void;
  onUpdateProgress: (
    progress: number,
    pageOrTime?: number,
    totalDuration?: number,
    forcePersist?: boolean,
    cfi?: string
  ) => void;
  onCacheRecentQuotes?: (bookId: string, quotes: BookQuoteSnippet[]) => void;
  onReuploadPdf?: (file: File, buffer: ArrayBuffer) => void;
  onReuploadEpub?: (file: File, buffer: ArrayBuffer) => void;
  onSelectBook: (book: Book, autoPlayAudio?: boolean) => void;
  onAudioPlaybackUpdate?: (time: number, duration: number) => void;
  onAppendTranscriptCue?: (cue: TranscriptCue) => void;
  onMergeTranscriptCues?: (cues: TranscriptCue[], replaceAll?: boolean) => void;
  isWhispersyncActive?: boolean;
  onToggleWhispersync?: () => void;
  whispersyncTime?: number;
  onOpenAskAi?: (selectedText?: string) => void;
  onReflectInSolis?: (payload: SolisReflectionPayload) => void;
  autoPlayAudio?: boolean;
  isLoadingBookContent?: boolean;
  cloudDownloadPercent?: number | null;
  onManageSeries?: (book: Book) => void;
  onAudioSleepTimerFinished?: (book: Book, minutes: number) => void;
  /** Non-destructive highlight preview target (PDF page / EPUB chapter) */
  jumpTarget?: ReaderJumpTarget | null;
}

export const ActiveReader: React.FC<ActiveReaderProps> = ({
  book,
  allBooks,
  parsedEpub,
  bookBlobUrl,
  highlights,
  bookmarks = [],
  transcripts,
  isImmersiveMode = false,
  onToggleImmersiveMode,
  onBackToLibrary,
  onAddHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
  onToggleBookmark,
  onDeleteBookmark,
  onSaveQuoteToNote,
  onUpdateProgress,
  onCacheRecentQuotes,
  onReuploadPdf,
  onReuploadEpub,
  onSelectBook,
  onAudioPlaybackUpdate,
  onAppendTranscriptCue,
  onMergeTranscriptCues,
  isWhispersyncActive = false,
  onToggleWhispersync,
  whispersyncTime = 0,
  onOpenAskAi,
  onReflectInSolis,
  autoPlayAudio = false,
  isLoadingBookContent = false,
  cloudDownloadPercent = null,
  onManageSeries,
  onAudioSleepTimerFinished,
  jumpTarget = null
}) => {
  // Ordered list of all connected parts in the same series
  const seriesParts = useMemo(() => {
    const key = book.seriesId || (book.seriesTitle ? `series-${normalizeSeriesKey(book.seriesTitle)}` : null);
    if (!key) return [book];

    const matching = allBooks.filter(b => {
      const bKey = b.seriesId || (b.seriesTitle ? `series-${normalizeSeriesKey(b.seriesTitle)}` : null);
      return bKey === key && b.format === book.format;
    });

    if (matching.length <= 1) return [book];

    return [...matching].sort((a, b) => {
      const sA = a.seasonNumber || 1;
      const sB = b.seasonNumber || 1;
      if (sA !== sB) return sA - sB;
      const eA = a.episodeNumber ?? Number.MAX_SAFE_INTEGER;
      const eB = b.episodeNumber ?? Number.MAX_SAFE_INTEGER;
      if (eA !== eB) return eA - eB;
      return compareNatural(a.originalFileName || a.title, b.originalFileName || b.title);
    });
  }, [allBooks, book]);

  const handleNextEpisode = useCallback(() => {
    if (book.nextEpisodeId) {
      const nextBook = allBooks.find(b => b.id === book.nextEpisodeId);
      if (nextBook) onSelectBook(nextBook, true);
    }
  }, [allBooks, book.nextEpisodeId, onSelectBook]);

  const handlePrevEpisode = useCallback(() => {
    if (book.prevEpisodeId) {
      const prevBook = allBooks.find(b => b.id === book.prevEpisodeId);
      if (prevBook) onSelectBook(prevBook, true);
    }
  }, [allBooks, book.prevEpisodeId, onSelectBook]);

  const handleAudioProgress = useCallback(
    (time: number, dur: number, forcePersist?: boolean) => {
      onAudioPlaybackUpdate?.(time, dur);
      onUpdateProgress(dur > 0 ? Math.min(1, time / dur) : 0, time, dur, forcePersist);
    },
    [onAudioPlaybackUpdate, onUpdateProgress]
  );

  // Fullscreen decryption progress screen when streaming a non-audio book from Turso
  if (cloudDownloadPercent !== null && book.format !== 'audio') {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4 bg-[var(--surface-pane)]">
        <div className="w-16 h-16 rounded-2xl bg-cyan-950/60 border border-cyan-700/50 text-cyan-400 flex items-center justify-center shadow-inner">
          <CloudDownload className="w-8 h-8 animate-bounce" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-bold text-white">Decrypting &ldquo;{book.title}&rdquo; from Turso</h3>
          <p className="text-xs text-[var(--text-muted)]">
            Verifying AES-256-GCM chunks and caching locally in IndexedDB...
          </p>
        </div>
        <div className="w-full max-w-xs space-y-1.5">
          <progress
            value={cloudDownloadPercent}
            max={100}
            className="w-full h-2.5 rounded-full overflow-clip bg-zinc-800 accent-cyan-400"
          />
          <div className="font-mono text-sm font-bold text-cyan-300">{cloudDownloadPercent}%</div>
        </div>
      </div>
    );
  }

  if (book.format === 'epub') {
    return (
      <EpubReader
        key={book.id}
        book={book}
        parsedEpub={parsedEpub}
        highlights={highlights}
        bookmarks={bookmarks}
        onAddHighlight={onAddHighlight}
        onUpdateHighlight={onUpdateHighlight}
        onDeleteHighlight={onDeleteHighlight}
        onToggleBookmark={onToggleBookmark}
        onDeleteBookmark={onDeleteBookmark}
        onSaveQuoteToNote={onSaveQuoteToNote}
        onUpdateProgress={onUpdateProgress}
        onCacheRecentQuotes={onCacheRecentQuotes}
        isWhispersyncActive={isWhispersyncActive}
        onToggleWhispersync={onToggleWhispersync}
        whispersyncTime={whispersyncTime}
        isImmersiveMode={isImmersiveMode}
        onToggleImmersiveMode={onToggleImmersiveMode}
        onBackToLibrary={onBackToLibrary}
        onReuploadEpub={onReuploadEpub}
        onOpenAskAi={onOpenAskAi}
        onReflectInSolis={onReflectInSolis}
        jumpTarget={jumpTarget}
      />
    );
  }

  if (book.format === 'pdf') {
    return (
      <PdfReader
        key={book.id}
        book={book}
        pdfBlobUrl={bookBlobUrl}
        isLoadingPdf={isLoadingBookContent}
        highlights={highlights}
        bookmarks={bookmarks}
        onAddHighlight={onAddHighlight}
        onUpdateHighlight={onUpdateHighlight}
        onDeleteHighlight={onDeleteHighlight}
        onToggleBookmark={onToggleBookmark}
        onDeleteBookmark={onDeleteBookmark}
        onSaveQuoteToNote={onSaveQuoteToNote}
        onUpdateProgress={(progress, page, totalPages) =>
          onUpdateProgress(progress, page, totalPages)
        }
        onCacheRecentQuotes={onCacheRecentQuotes}
        isImmersiveMode={isImmersiveMode}
        onToggleImmersiveMode={onToggleImmersiveMode}
        onBackToLibrary={onBackToLibrary}
        onReuploadPdf={onReuploadPdf}
        onOpenAskAi={onOpenAskAi}
        onReflectInSolis={onReflectInSolis}
        jumpTarget={jumpTarget}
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
        seriesParts={seriesParts}
        autoPlayOnLoad={autoPlayAudio}
        isLoadingAudio={isLoadingBookContent}
        cloudDownloadPercent={cloudDownloadPercent}
        onExtractQuoteToNote={onSaveQuoteToNote}
        onAppendTranscriptCue={onAppendTranscriptCue || (() => {})}
        onMergeTranscriptCues={onMergeTranscriptCues}
        onOpenAskAi={onOpenAskAi}
        onReflectInSolis={onReflectInSolis}
        onNextEpisode={handleNextEpisode}
        onPrevEpisode={handlePrevEpisode}
        onSelectPart={(part, autoPlay) => onSelectBook(part, autoPlay)}
        onManageSeries={onManageSeries ? () => onManageSeries(book) : undefined}
        onUpdateProgress={handleAudioProgress}
        onCacheRecentQuotes={onCacheRecentQuotes}
        onSleepTimerFinished={onAudioSleepTimerFinished}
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
