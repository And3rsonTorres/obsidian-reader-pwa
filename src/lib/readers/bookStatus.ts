import { Book, ReadingStatus } from '@/types/book';

export type LibraryStatusFilter = 'all' | ReadingStatus | 'favorites';

export interface ReadingStatusMeta {
  id: ReadingStatus;
  label: string;
  shortLabel: string;
  badgeClass: string;
}

export const READING_STATUS_OPTIONS: readonly ReadingStatusMeta[] = [
  {
    id: 'reading',
    label: 'Reading Now',
    shortLabel: 'Reading',
    badgeClass: 'bg-purple-950/60 text-purple-300 border-purple-700/40',
  },
  {
    id: 'want-to-read',
    label: 'Want to Read',
    shortLabel: 'Want to Read',
    badgeClass: 'bg-sky-950/60 text-sky-300 border-sky-700/40',
  },
  {
    id: 'finished',
    label: 'Finished',
    shortLabel: 'Finished',
    badgeClass: 'bg-emerald-950/60 text-emerald-300 border-emerald-700/40',
  },
] as const;

export function getReadingStatusMeta(status: ReadingStatus): ReadingStatusMeta {
  return READING_STATUS_OPTIONS.find((s) => s.id === status) || READING_STATUS_OPTIONS[0];
}

/**
 * Resolves a book's reading status: respects any explicit manual override on the book,
 * otherwise derives automatically from reading progress.
 */
export function getEffectiveReadingStatus(book: Book): ReadingStatus {
  if (
    book.readingStatus === 'want-to-read' ||
    book.readingStatus === 'reading' ||
    book.readingStatus === 'finished'
  ) {
    return book.readingStatus;
  }
  const progress = book.progress || 0;
  if (progress >= 0.96) return 'finished';
  if (progress > 0.01) return 'reading';
  return 'want-to-read';
}

/**
 * Resolves a grouped multi-part series card's reading status cleanly.
 */
export function getGroupReadingStatus(parts: Book[], unifiedProgress: number): ReadingStatus {
  if (parts.length === 1) return getEffectiveReadingStatus(parts[0]);
  const statuses = parts.map(getEffectiveReadingStatus);
  if (statuses.every((s) => s === 'finished')) return 'finished';
  if (statuses.some((s) => s === 'reading') || (unifiedProgress > 0.01 && unifiedProgress < 0.96)) {
    return 'reading';
  }
  if (statuses.some((s) => s === 'finished')) return 'reading';
  return 'want-to-read';
}
