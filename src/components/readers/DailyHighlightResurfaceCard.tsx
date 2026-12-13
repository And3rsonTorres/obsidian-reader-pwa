'use client';

import React, { useMemo, useState } from 'react';
import { Sparkles, Shuffle, X, Bookmark, Feather, BookOpen, ArrowRight } from 'lucide-react';
import { Book, BookHighlight } from '@/types/book';
import { SolisReflectionPayload } from '@/lib/appLinks';
import {
  DailyResurfaceQuote,
  pickDailyResurfaceHighlights,
} from '@/lib/notes/commonplaceExport';
import { getLocalTodayIso } from '@/lib/modernWeb';
import { getEffectiveReadingStatus } from '@/lib/readers/bookStatus';
import { formatResumeSpot } from '@/lib/readers/readingSuggestions';

interface DailyHighlightResurfaceCardProps {
  books: Book[];
  highlights: BookHighlight[];
  onOpenHighlightsHub: () => void;
  onOpenBook: (book: Book, quote?: DailyResurfaceQuote) => void;
  onReflectInSolis?: (payload: SolisReflectionPayload) => void;
}

const DISMISS_STORAGE_KEY = 'lunaris_daily_resurface_dismissed_v1';

export const DailyHighlightResurfaceCard: React.FC<DailyHighlightResurfaceCardProps> = ({
  books,
  highlights,
  onOpenHighlightsHub,
  onOpenBook,
  onReflectInSolis,
}) => {
  const todayIso = getLocalTodayIso();
  const [shuffleOffset, setShuffleOffset] = useState(0);
  const [isDismissed, setIsDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(DISMISS_STORAGE_KEY) === todayIso;
    } catch {
      return false;
    }
  });

  const bookMap = useMemo(() => new Map<string, Book>(books.map((b) => [b.id, b])), [books]);

  const quotes = useMemo(
    () => pickDailyResurfaceHighlights(books, highlights, todayIso, shuffleOffset, 3),
    [books, highlights, todayIso, shuffleOffset]
  );

  if (isDismissed || quotes.length === 0) return null;

  const handleDismiss = () => {
    setIsDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, todayIso);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <section
      aria-label="Daily Highlight Resurface"
      data-daily-resurface-card="true"
      className="rounded-2xl bg-[var(--bg-secondary)]/90 border border-[var(--border-subtle)] p-4 space-y-3 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-normal)]">
            Daily Highlight Resurface
          </h2>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-amber-950/50 border border-amber-700/40 text-amber-300">
            {quotes.length} {quotes.length === 1 ? 'quote' : 'quotes'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setShuffleOffset((prev) => prev + 1)}
            aria-label="Shuffle daily highlights"
            className="touch-target sm:min-w-0 sm:min-h-0 px-2 py-1 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)] flex items-center gap-1 transition-colors"
          >
            <Shuffle className="w-3 h-3" aria-hidden="true" />
            <span>Shuffle</span>
          </button>

          <button
            type="button"
            onClick={onOpenHighlightsHub}
            className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg bg-purple-950/40 hover:bg-purple-900/50 border border-purple-700/40 text-purple-200 font-medium flex items-center gap-1 transition-colors"
          >
            <Bookmark className="w-3 h-3" aria-hidden="true" />
            <span>Highlights ({highlights.length})</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss Daily Highlight Resurface for today"
            title="Dismiss for today"
            className="touch-target sm:min-w-0 sm:min-h-0 p-1 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {quotes.map((item) => {
          const book = bookMap.get(item.bookId);
          return (
            <div
              key={item.id}
              className="p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-1.5">
                <p className="font-serif italic text-xs leading-relaxed text-[var(--text-normal)] line-clamp-4">
                  &ldquo;{item.text}&rdquo;
                </p>
                {item.note && (
                  <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                    Note: {item.note}
                  </p>
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]/70">
                <div className="flex items-center justify-between gap-1.5 text-[10px] text-[var(--text-faint)]">
                  <span className="font-semibold text-[var(--text-muted)] truncate">
                    {item.bookTitle}
                  </span>
                  <span className="font-mono shrink-0">{item.locationLabel}</span>
                </div>

                <div className="flex items-center gap-1.5 text-[10px]">
                  {onReflectInSolis && (
                    <button
                      type="button"
                      onClick={() =>
                        onReflectInSolis({
                          bookId: item.bookId,
                          bookTitle: item.bookTitle,
                          bookAuthor: item.bookAuthor,
                          resumeSpot: book ? formatResumeSpot(book) : item.locationLabel,
                          progressPct: book ? Math.round((book.progress || 0) * 100) : undefined,
                          isFinished: book ? getEffectiveReadingStatus(book) === 'finished' : false,
                          quoteText: item.text,
                          quoteLocation: item.locationLabel,
                          source: 'home',
                        })
                      }
                      className="flex-1 py-1 px-2 rounded-lg bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700/40 text-amber-200 font-semibold flex items-center justify-center gap-1 transition-colors"
                    >
                      <Feather className="w-2.5 h-2.5" aria-hidden="true" />
                      <span>Reflect</span>
                    </button>
                  )}

                  {book && (
                    <button
                      type="button"
                      onClick={() => onOpenBook(book, item)}
                      className="py-1 px-2 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium flex items-center justify-center gap-1 transition-colors"
                    >
                      <BookOpen className="w-2.5 h-2.5 text-purple-400" aria-hidden="true" />
                      <span>Open</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
