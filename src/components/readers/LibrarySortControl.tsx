'use client';

import React, { useId } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ArrowUpDown } from 'lucide-react';
import {
  BOOK_SORT_OPTIONS,
  BookSortDirection,
  BookSortField,
  getBookSortOption,
} from '@/lib/readers/bookSort';

interface LibrarySortControlProps {
  field: BookSortField;
  direction: BookSortDirection;
  onChangeField: (field: BookSortField) => void;
  onToggleDirection: () => void;
  compact?: boolean;
}

export const LibrarySortControl: React.FC<LibrarySortControlProps> = ({
  field,
  direction,
  onChangeField,
  onToggleDirection,
  compact = false,
}) => {
  const selectId = useId();
  const activeOption = getBookSortOption(field);
  const currentDirLabel = direction === 'asc' ? activeOption.ascLabel : activeOption.descLabel;

  return (
    <div
      className={`inline-flex items-center gap-1 shrink-0 ${compact ? 'w-full' : ''}`}
      role="group"
      aria-label="Sort books"
    >
      <label htmlFor={selectId} className="sr-only">
        Sort books by
      </label>

      <div className={`relative inline-flex items-center ${compact ? 'flex-1 min-w-0' : ''}`}>
        <ArrowUpDown
          className="w-3.5 h-3.5 text-[var(--text-faint)] pointer-events-none absolute left-2.5 z-10"
          aria-hidden="true"
        />
        <select
          id={selectId}
          name="librarySort"
          value={field}
          onChange={(e) => onChangeField(e.target.value as BookSortField)}
          className={`lunaris-sort-select touch-target sm:min-h-0 pl-8 pr-3 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] text-[var(--text-normal)] font-medium transition-colors cursor-pointer ${
            compact ? 'w-full text-[11px] min-w-0' : 'text-xs'
          }`}
        >
          {BOOK_SORT_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <button
        type="button"
        onClick={onToggleDirection}
        aria-pressed={direction === 'asc'}
        aria-label={`Sort order: ${currentDirLabel}`}
        title={`${currentDirLabel} — click to reverse`}
        className={`touch-target sm:min-w-0 sm:min-h-0 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-muted)] hover:text-[var(--text-normal)] flex items-center justify-center gap-1 transition-colors shrink-0 ${
          compact ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        }`}
      >
        {direction === 'asc' ? (
          <ArrowUpNarrowWide className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
        ) : (
          <ArrowDownWideNarrow className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
        )}
        {!compact && <span className="hidden lg:inline text-[11px]">{currentDirLabel}</span>}
      </button>
    </div>
  );
};
