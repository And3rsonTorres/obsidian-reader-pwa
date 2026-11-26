'use client';

import React from 'react';
import { Sun, RefreshCw, Sparkles, Timer, Feather, Maximize2, X } from 'lucide-react';
import { Book, BookQuoteSnippet } from '@/types/book';
import { DailyWriterSpark, WelcomeBackNudge } from '@/lib/writing/encouragement';
import { BookQuoteBox } from '@/components/common/BookQuoteBox';
import { WarmNoticeStrip } from '@/components/common/WarmNoticeStrip';

interface SolisEncouragementCardProps {
  nudge: WelcomeBackNudge;
  spark: DailyWriterSpark;
  readingBridge?: { book: Book; quotes: BookQuoteSnippet[] } | null;
  hasDraftWords: boolean;
  isDismissed: boolean;
  onDismiss: () => void;
  onRestore: () => void;
  onNextSpark: () => void;
  onFocusEditor: () => void;
  onStartWarmup: () => void;
  onStartGentleSprint: () => void;
  onOpenFocusMode: () => void;
  onRespondToQuote?: (book: Book, quote: BookQuoteSnippet) => void;
}

const CHIP_BTN =
  'touch-target sm:min-w-0 sm:min-h-0 px-3 py-1.5 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors';

export const SolisEncouragementCard: React.FC<SolisEncouragementCardProps> = ({
  nudge,
  spark,
  readingBridge,
  hasDraftWords,
  isDismissed,
  onDismiss,
  onRestore,
  onNextSpark,
  onFocusEditor,
  onStartWarmup,
  onStartGentleSprint,
  onOpenFocusMode,
  onRespondToQuote,
}) => {
  if (isDismissed) {
    return (
      <WarmNoticeStrip
        tone="amber"
        icon={<Sun className="w-3.5 h-3.5 text-amber-400" />}
        action={{ label: 'Expand', onClick: onRestore }}
      >
        <span className="text-[var(--text-muted)] truncate block">
          <strong className="text-[var(--text-normal)]">{spark.tag}:</strong> “{spark.text}”
        </span>
      </WarmNoticeStrip>
    );
  }

  const runPrimary = () => {
    if (nudge.ctaAction === 'focus-editor') onFocusEditor();
    else if (nudge.ctaAction === 'gentle-sprint') onStartGentleSprint();
    else onStartWarmup();
  };

  return (
    <section
      aria-labelledby="solis-encourage-heading"
      className="solis-encourage-banner rounded-2xl bg-[var(--bg-secondary)] border border-amber-700/40 p-4 sm:p-5 space-y-3 relative overflow-hidden"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-amber-400/80 via-orange-400/70 to-emerald-400/70"
      />

      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-950/60 text-amber-300 border border-amber-700/40">
              <Sun className="w-3 h-3" aria-hidden="true" />
              <span>{nudge.badge}</span>
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-faint)]">
              Daily Spark · {spark.tag}
            </span>
          </div>
          <h2 id="solis-encourage-heading" className="text-sm sm:text-base font-bold text-[var(--text-normal)] leading-snug">
            {nudge.headline}
          </h2>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">{nudge.body}</p>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Collapse writing encouragement card"
          className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] flex items-center justify-center shrink-0 transition-colors"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Daily Spark Quote + Refresh */}
      <div className="px-3 py-2 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <p className="font-serif italic text-[var(--text-normal)] leading-relaxed">“{spark.text}”</p>
        <button
          type="button"
          onClick={onNextSpark}
          className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-amber-500/60 text-[var(--text-muted)] hover:text-amber-300 text-[11px] font-medium flex items-center justify-center gap-1.5 shrink-0 transition-colors"
        >
          <RefreshCw className="w-3 h-3" aria-hidden="true" />
          <span>Another spark</span>
        </button>
      </div>

      {/* Reading-to-Writing Bridge: quote from your recent Lunaris reading */}
      {readingBridge && readingBridge.quotes.length > 0 && onRespondToQuote && (
        <BookQuoteBox
          key={readingBridge.book.id}
          quotes={readingBridge.quotes}
          leadIn={`Respond to what you just read in ${readingBridge.book.title}:`}
          action={{
            label: 'Respond to this quote',
            onClick: (q) => onRespondToQuote(readingBridge.book, q),
          }}
        />
      )}

      {/* Low-Pressure Action Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={runPrimary}
          className={`${CHIP_BTN} bg-amber-600 hover:bg-amber-500 text-white font-semibold shadow-sm`}
        >
          <Feather className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{nudge.ctaLabel}</span>
        </button>

        {!hasDraftWords && nudge.ctaAction !== 'warmup-50' && (
          <button
            type="button"
            onClick={onStartWarmup}
            className={`${CHIP_BTN} bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-amber-500/60 text-[var(--text-normal)]`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>50-Word Warm-Up</span>
          </button>
        )}

        {nudge.ctaAction !== 'gentle-sprint' && (
          <button
            type="button"
            onClick={onStartGentleSprint}
            className={`${CHIP_BTN} bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-amber-500/60 text-[var(--text-normal)]`}
          >
            <Timer className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>5-Min Gentle Sprint</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenFocusMode}
          className={`${CHIP_BTN} bg-amber-950/50 border border-amber-700/40 text-amber-300 hover:opacity-90`}
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sunlit Focus</span>
        </button>
      </div>
    </section>
  );
};
