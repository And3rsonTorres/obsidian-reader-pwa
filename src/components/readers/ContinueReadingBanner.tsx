'use client';

import React, { useState } from 'react';
import { BookOpen, Headphones, ArrowRight, Sparkles, Clock, Layers, X, Feather } from 'lucide-react';
import { Book, BookHighlight } from '@/types/book';
import { BookCoverImage } from '@/components/common/BookCoverImage';
import { BookFormatBadge } from '@/components/common/BookFormatBadge';
import { BookQuoteBox } from '@/components/common/BookQuoteBox';
import { SolisLogo } from '@/components/common/BrandMark';
import { WarmNoticeStrip } from '@/components/common/WarmNoticeStrip';
import { ReadingSuggestions, formatResumeSpot } from '@/lib/readers/readingSuggestions';
import { resolveBookQuotes } from '@/lib/readers/quoteExtractor';
import { SolisReflectionPayload } from '@/lib/appLinks';

interface ContinueReadingBannerProps {
  suggestions: ReadingSuggestions;
  highlights?: BookHighlight[];
  justReturnedFromBookId?: string | null;
  isDismissed: boolean;
  onDismiss: () => void;
  onRestore: () => void;
  onContinueBook: (book: Book) => void;
  onReflectInSolis?: (payload: SolisReflectionPayload) => void;
  onOpenAudioBriefing?: (book: Book) => void;
}

const TOUCH_BTN = 'touch-target sm:min-w-0 sm:min-h-0 flex items-center justify-center transition-all';

export const ContinueReadingBanner: React.FC<ContinueReadingBannerProps> = ({
  suggestions,
  highlights = [],
  justReturnedFromBookId = null,
  isDismissed,
  onDismiss,
  onRestore,
  onContinueBook,
  onReflectInSolis,
  onOpenAudioBriefing,
}) => {
  const [dismissedReflectBookId, setDismissedReflectBookId] = useState<string | null>(null);
  const { primary, nextInSeries, alsoInProgress } = suggestions;
  if (!primary) return null;

  if (isDismissed) {
    return (
      <WarmNoticeStrip
        tone="neutral"
        icon={<Sparkles className="w-3.5 h-3.5 text-amber-400" />}
        action={{ label: 'Continue', onClick: () => onContinueBook(primary.book), solid: true }}
        secondaryAction={{ label: 'Expand', onClick: onRestore }}
      >
        <span className="text-[var(--text-muted)] truncate block">
          Last opened: <strong className="text-[var(--text-normal)]">{primary.book.title}</strong> ({primary.resumeSpot})
        </span>
      </WarmNoticeStrip>
    );
  }

  const promoteNext = Boolean(nextInSeries && (primary.isFinished || primary.isNearlyDone));
  const PrimaryIcon = primary.book.format === 'audio' ? Headphones : BookOpen;
  const quotes = resolveBookQuotes(primary.book, highlights);
  const justReturned = Boolean(justReturnedFromBookId && justReturnedFromBookId === primary.book.id);
  const showSolisReflectPrompt =
    Boolean(onReflectInSolis) &&
    dismissedReflectBookId !== primary.book.id &&
    (justReturned || primary.progressPct > 0 || primary.isFinished);

  const handleOpenSolisReflection = () => {
    if (!onReflectInSolis) return;
    const topQuote = quotes[0];
    onReflectInSolis({
      bookId: primary.book.id,
      bookTitle: primary.book.title,
      bookAuthor: primary.book.author,
      resumeSpot: primary.resumeSpot,
      progressPct: primary.progressPct,
      isFinished: primary.isFinished,
      quoteText: topQuote?.text,
      quoteLocation: topQuote?.locationLabel,
      source: primary.isFinished ? 'finish' : 'home',
    });
  };

  return (
    <section
      aria-labelledby="continue-reading-heading"
      className="lunaris-warm-card rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-focus)]/60 shadow-lg p-4 sm:p-5 space-y-3.5 relative overflow-hidden"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-amber-400/70 via-purple-400/70 to-emerald-400/70" />

      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-950/60 text-amber-300 border border-amber-700/40">
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            <span>{primary.isSeries ? 'Continue Series' : primary.isStory ? 'Continue Your Story' : 'Pick Up Where You Left Off'}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-faint)]">
            <Clock className="w-3 h-3" aria-hidden="true" />
            <span>{primary.lastOpenedLabel}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Collapse continue reading suggestion"
          className={`${TOUCH_BTN} p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] shrink-0`}
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <button
          type="button"
          onClick={() => onContinueBook(primary.book)}
          aria-label={`${primary.ctaLabel}: ${primary.book.title}`}
          className="w-20 sm:w-24 shrink-0 text-left rounded-xl overflow-hidden focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <BookCoverImage book={primary.book} index={0} aspectRatio="aspect-[3/4]" showBadge={false} />
        </button>

        <div className="flex-1 min-w-0 space-y-2.5">
          <div className="space-y-1">
            <h2 id="continue-reading-heading" className="text-sm sm:text-base font-bold text-[var(--text-normal)] leading-snug">
              {primary.headline}
            </h2>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">{primary.warmNote}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <BookFormatBadge format={primary.book.format} size="xs" />
            <span className="font-semibold text-[var(--text-normal)] truncate max-w-[260px] sm:max-w-md">{primary.book.title}</span>
            {primary.book.author && <span className="text-[var(--text-faint)] truncate">by {primary.book.author}</span>}
          </div>

          {quotes.length > 0 && (
            <BookQuoteBox
              key={primary.book.id}
              quotes={quotes}
              leadIn="Hey, look back at where you left off:"
            />
          )}

          <div className="space-y-1 max-w-md">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
              <span>{primary.resumeSpot}</span>
              <span className="font-mono font-semibold text-[var(--accent)]">{primary.progressPct}%</span>
            </div>
            <progress
              className="mwg-bar"
              value={primary.progressPct}
              max={100}
              aria-label={`Reading progress for ${primary.book.title}: ${primary.progressPct}%`}
              style={{ ['--bar-fill' as string]: primary.isFinished ? '#10b981' : 'var(--accent)' }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => onContinueBook(primary.book)}
              className={`${TOUCH_BTN} px-4 py-2 rounded-xl bg-[var(--accent)] hover:opacity-95 active:scale-[0.97] text-white text-xs font-semibold gap-2 shadow-sm`}
            >
              <PrimaryIcon className="w-4 h-4" aria-hidden="true" />
              <span>{primary.ctaLabel}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {onOpenAudioBriefing && primary.progressPct > 0 && (
              <button
                type="button"
                data-testid="continue-previously-on-btn"
                onClick={() => onOpenAudioBriefing(primary.book)}
                className={`${TOUCH_BTN} px-3 py-2 rounded-xl bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] text-xs font-semibold gap-1.5`}
                title="Generate a spoiler-free Previously On… audio catch-up capped at your current progress"
              >
                <Headphones className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>Previously On…</span>
              </button>
            )}
            {promoteNext && nextInSeries && (
              <button
                type="button"
                onClick={() => onContinueBook(nextInSeries.book)}
                className={`${TOUCH_BTN} px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 active:scale-[0.97] text-white text-xs font-semibold gap-1.5 shadow-sm`}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Next in Series: {nextInSeries.nextLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Warm "Hey, you read this — want to write your thoughts about it in Solis?" invitation */}
      {showSolisReflectPrompt && (
        <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-950/60 border border-amber-700/40 text-amber-300 font-semibold text-[10px] shrink-0">
              <Feather className="w-3 h-3" aria-hidden="true" />
              <span>REFLECT IN SOLIS</span>
            </span>
            <p className="text-[var(--text-muted)] leading-snug">
              {primary.isFinished
                ? `Hey, you finished “${primary.book.title}” — want to write your thoughts about it in Solis?`
                : justReturned
                ? `Hey, you just read “${primary.book.title}” — want to write your thoughts about it in Solis?`
                : `Hey, you've been reading “${primary.book.title}” — want to write your thoughts about it in Solis?`}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleOpenSolisReflection}
              className={`${TOUCH_BTN} px-3 py-1.5 rounded-lg bg-amber-950/60 hover:bg-amber-900/70 active:scale-[0.97] border border-amber-600/50 text-amber-200 font-semibold gap-1.5`}
            >
              <SolisLogo className="w-3.5 h-3.5 shrink-0" />
              <span>Write in Solis</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setDismissedReflectBookId(primary.book.id)}
              aria-label="Dismiss Solis reflection prompt"
              className={`${TOUCH_BTN} p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]`}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {nextInSeries && (
        <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded-md bg-amber-950/60 border border-amber-700/40 text-amber-300 font-semibold text-[10px] shrink-0">
              UP NEXT IN SERIES
            </span>
            <p className="text-[var(--text-muted)] leading-snug">{nextInSeries.warmPrompt}</p>
          </div>
          {!promoteNext && (
            <button
              type="button"
              onClick={() => onContinueBook(nextInSeries.book)}
              className={`${TOUCH_BTN} px-3 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-amber-700/40 hover:border-amber-500 text-amber-300 font-semibold gap-1.5 shrink-0`}
            >
              <span className="truncate max-w-[180px]">{nextInSeries.book.title}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {alsoInProgress.length > 0 && (
        <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[11px] text-[var(--text-faint)] font-medium shrink-0">Also in progress:</span>
          {alsoInProgress.map((book) => (
            <button
              key={book.id}
              type="button"
              onClick={() => onContinueBook(book)}
              className={`${TOUCH_BTN} px-2.5 py-1 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-normal)] gap-1.5 max-w-full`}
            >
              <span className="truncate max-w-[160px] font-medium">{book.title}</span>
              <span className="text-[10px] font-mono text-[var(--text-faint)] shrink-0">{formatResumeSpot(book)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
