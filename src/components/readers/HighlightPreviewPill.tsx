'use client';

import React from 'react';
import { CornerUpLeft, MapPin } from 'lucide-react';

/**
 * A non-destructive "peek" into a book location (e.g. opening a highlight from the
 * Commonplace hub or the Daily Highlight card). While a jump preview is active the
 * reader must NOT persist reading progress, so the saved position is never clobbered
 * unless the user explicitly chooses "Stay here".
 */
export interface ReaderJumpTarget {
  bookId: string;
  /** 1-based PDF page */
  page?: number;
  /** 0-based EPUB spine/chapter index */
  chapterIndex?: number;
  highlightId?: string;
  /** Changes on every request so the same location can be re-opened */
  nonce: number;
}

export function getJumpTargetForBook(
  target: ReaderJumpTarget | null | undefined,
  bookId: string
): ReaderJumpTarget | null {
  return target && target.bookId === bookId ? target : null;
}

interface HighlightPreviewPillProps {
  viewingLabel: string;
  returnLabel: string;
  onReturn: () => void;
  onStay: () => void;
}

export const HighlightPreviewPill: React.FC<HighlightPreviewPillProps> = ({
  viewingLabel,
  returnLabel,
  onReturn,
  onStay
}) => (
  <div
    role="status"
    data-testid="highlight-preview-pill"
    className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100%-1.5rem)] flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 rounded-2xl bg-[var(--bg-secondary)]/95 backdrop-blur-md border border-[var(--border-subtle)] shadow-xl text-[11px] text-[var(--text-normal)]"
  >
    <span className="flex items-center gap-1 font-medium">
      <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
      {viewingLabel}
    </span>
    <button
      type="button"
      onClick={onReturn}
      data-testid="highlight-preview-return"
      className="touch-target sm:min-w-0 sm:min-h-0 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white font-semibold"
    >
      <CornerUpLeft className="w-3 h-3" aria-hidden="true" />
      {returnLabel}
    </button>
    <button
      type="button"
      onClick={onStay}
      data-testid="highlight-preview-stay"
      className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] font-semibold"
    >
      Stay here
    </button>
  </div>
);
