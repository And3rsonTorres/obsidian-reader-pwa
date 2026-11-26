'use client';

import React, { useState } from 'react';
import { Quote, RefreshCw, Feather } from 'lucide-react';
import { BookQuoteSnippet } from '@/types/book';

interface BookQuoteBoxProps {
  quotes: BookQuoteSnippet[];
  leadIn: string;
  action?: {
    label: string;
    onClick: (quote: BookQuoteSnippet) => void;
  };
  className?: string;
}

const MINI_BTN =
  'touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 shrink-0 transition-colors';

/**
 * Shared spoiler-free quote preview card used in both Lunaris ContinueReadingBanner
 * and Solis Reading-to-Writing Bridge.
 */
export const BookQuoteBox: React.FC<BookQuoteBoxProps> = ({
  quotes,
  leadIn,
  action,
  className = '',
}) => {
  const [offset, setOffset] = useState(0);
  if (!quotes.length) return null;

  const active = quotes[offset % quotes.length];

  return (
    <div
      className={`lunaris-warm-card rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] border-l-2 border-l-amber-500/80 px-3.5 py-2.5 space-y-2 text-xs ${className}`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
          <Quote className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>{leadIn}</span>
        </span>
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-faint)] shrink-0">
          {active.locationLabel}
        </span>
      </div>

      <blockquote className="font-serif italic text-[var(--text-normal)] leading-relaxed text-xs sm:text-[13px]">
        &ldquo;{active.text}&rdquo;
      </blockquote>

      {(quotes.length > 1 || action) && (
        <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
          {quotes.length > 1 ? (
            <button
              type="button"
              onClick={() => setOffset((n) => (n + 1) % quotes.length)}
              className={`${MINI_BTN} bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-amber-500/60 text-[var(--text-muted)] hover:text-amber-300`}
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              <span>Another line</span>
            </button>
          ) : (
            <span />
          )}

          {action && (
            <button
              type="button"
              onClick={() => action.onClick(active)}
              className={`${MINI_BTN} bg-amber-950/60 border border-amber-700/40 text-amber-300 hover:opacity-90 font-semibold`}
            >
              <Feather className="w-3 h-3" aria-hidden="true" />
              <span>{action.label}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
