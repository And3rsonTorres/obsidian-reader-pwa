import { Book } from '@/types/book';
import { compareNatural } from '@/lib/metadata/seriesDetector';

export type BookSortField =
  | 'recent'
  | 'added'
  | 'title'
  | 'author'
  | 'progress'
  | 'series'
  | 'format';

export type BookSortDirection = 'asc' | 'desc';

export interface BookSortOption {
  id: BookSortField;
  label: string;
  defaultDir: BookSortDirection;
  ascLabel: string;
  descLabel: string;
}

export interface BookSortPreference {
  field: BookSortField;
  direction: BookSortDirection;
}

export interface SortableLibraryItem {
  id: string;
  title: string;
  author: string;
  format: string;
  addedAt: number;
  lastReadAt: number;
  progress: number;
  seriesTitle?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  isLastOpened?: boolean;
}

export const BOOK_SORT_STORAGE_KEY = 'lunaris_library_sort_v1';

export const BOOK_SORT_OPTIONS: readonly BookSortOption[] = [
  {
    id: 'recent',
    label: 'Recently Read',
    defaultDir: 'desc',
    descLabel: 'Most recent first',
    ascLabel: 'Least recently read',
  },
  {
    id: 'added',
    label: 'Recently Added',
    defaultDir: 'desc',
    descLabel: 'Newest added first',
    ascLabel: 'Oldest added first',
  },
  {
    id: 'title',
    label: 'Title',
    defaultDir: 'asc',
    ascLabel: 'A to Z',
    descLabel: 'Z to A',
  },
  {
    id: 'author',
    label: 'Author',
    defaultDir: 'asc',
    ascLabel: 'A to Z',
    descLabel: 'Z to A',
  },
  {
    id: 'progress',
    label: 'Progress',
    defaultDir: 'desc',
    descLabel: 'Most read first',
    ascLabel: 'Least read first',
  },
  {
    id: 'series',
    label: 'Series',
    defaultDir: 'asc',
    ascLabel: 'Series A to Z',
    descLabel: 'Series Z to A',
  },
  {
    id: 'format',
    label: 'Format',
    defaultDir: 'asc',
    ascLabel: 'A to Z',
    descLabel: 'Z to A',
  },
] as const;

const VALID_FIELDS = new Set<BookSortField>(BOOK_SORT_OPTIONS.map((o) => o.id));

export function getBookSortOption(field: BookSortField): BookSortOption {
  return BOOK_SORT_OPTIONS.find((o) => o.id === field) || BOOK_SORT_OPTIONS[0];
}

export function getDefaultSortDirection(field: BookSortField): BookSortDirection {
  return getBookSortOption(field).defaultDir;
}

export function describeSortOrder(
  field: BookSortField,
  direction: BookSortDirection,
  itemCount?: number
): string {
  const opt = getBookSortOption(field);
  const dirText = direction === 'asc' ? opt.ascLabel : opt.descLabel;
  if (typeof itemCount === 'number') {
    const noun = itemCount === 1 ? 'item' : 'items';
    return `Sorted by ${opt.label}, ${dirText}, ${itemCount} ${noun}`;
  }
  return `${opt.label}, ${dirText}`;
}

export function loadBookSortPreference(): BookSortPreference {
  if (typeof window === 'undefined') {
    return { field: 'recent', direction: 'desc' };
  }
  try {
    const raw = localStorage.getItem(BOOK_SORT_STORAGE_KEY);
    if (!raw) return { field: 'recent', direction: 'desc' };
    const parsed = JSON.parse(raw) as Partial<BookSortPreference> | null;
    const field: BookSortField =
      parsed?.field && VALID_FIELDS.has(parsed.field) ? parsed.field : 'recent';
    const direction: BookSortDirection =
      parsed?.direction === 'asc' || parsed?.direction === 'desc'
        ? parsed.direction
        : getDefaultSortDirection(field);
    return { field, direction };
  } catch {
    return { field: 'recent', direction: 'desc' };
  }
}

export function saveBookSortPreference(field: BookSortField, direction: BookSortDirection): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(BOOK_SORT_STORAGE_KEY, JSON.stringify({ field, direction }));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function isUnknownAuthor(author: string): boolean {
  const normalized = author.trim().toLowerCase();
  return !normalized || normalized === 'unknown' || normalized === 'unknown author';
}

export function compareSortableLibraryItems(
  a: SortableLibraryItem,
  b: SortableLibraryItem,
  field: BookSortField,
  direction: BookSortDirection,
  lastOpenedBookId?: string | null
): number {
  const dir = direction === 'asc' ? 1 : -1;

  if (field === 'recent') {
    // When viewing default "Recently Read (Most recent first)", pin the remembered last-opened book first
    if (direction === 'desc') {
      const aLast = Boolean(a.isLastOpened || (lastOpenedBookId && a.id === lastOpenedBookId));
      const bLast = Boolean(b.isLastOpened || (lastOpenedBookId && b.id === lastOpenedBookId));
      if (aLast !== bLast) return aLast ? -1 : 1;
    }
    const diff = (a.lastReadAt || a.addedAt || 0) - (b.lastReadAt || b.addedAt || 0);
    if (diff !== 0) return diff * dir;
    return compareNatural(a.title, b.title);
  }

  if (field === 'added') {
    const diff = (a.addedAt || 0) - (b.addedAt || 0);
    if (diff !== 0) return diff * dir;
    return compareNatural(a.title, b.title);
  }

  if (field === 'title') {
    const diff = compareNatural(a.title || '', b.title || '');
    if (diff !== 0) return diff * dir;
    return (b.addedAt || 0) - (a.addedAt || 0);
  }

  if (field === 'author') {
    const aMissing = isUnknownAuthor(a.author || '');
    const bMissing = isUnknownAuthor(b.author || '');
    if (aMissing !== bMissing) return aMissing ? 1 : -1;
    const diff = compareNatural(a.author || '', b.author || '');
    if (diff !== 0) return diff * dir;
    return compareNatural(a.title || '', b.title || '');
  }

  if (field === 'progress') {
    const diff = (a.progress || 0) - (b.progress || 0);
    if (Math.abs(diff) > 0.0005) return diff * dir;
    const recentDiff = (b.lastReadAt || b.addedAt || 0) - (a.lastReadAt || a.addedAt || 0);
    if (recentDiff !== 0) return recentDiff;
    return compareNatural(a.title || '', b.title || '');
  }

  if (field === 'series') {
    const aSeries = (a.seriesTitle || '').trim();
    const bSeries = (b.seriesTitle || '').trim();
    if (Boolean(aSeries) !== Boolean(bSeries)) return aSeries ? -1 : 1;
    if (aSeries && bSeries) {
      const sDiff = compareNatural(aSeries, bSeries);
      if (sDiff !== 0) return sDiff * dir;
      // Keep parts within the same series in natural reading order
      const seasonDiff = (a.seasonNumber || 1) - (b.seasonNumber || 1);
      if (seasonDiff !== 0) return seasonDiff;
      const epDiff = (a.episodeNumber ?? Number.MAX_SAFE_INTEGER) - (b.episodeNumber ?? Number.MAX_SAFE_INTEGER);
      if (epDiff !== 0) return epDiff;
    }
    const titleDiff = compareNatural(a.title || '', b.title || '');
    return titleDiff * dir;
  }

  if (field === 'format') {
    const fmtDiff = compareNatural(a.format || '', b.format || '');
    if (fmtDiff !== 0) return fmtDiff * dir;
    return compareNatural(a.title || '', b.title || '');
  }

  return 0;
}

export function sortBooks(
  books: Book[],
  field: BookSortField,
  direction: BookSortDirection,
  lastOpenedBookId?: string | null
): Book[] {
  if (books.length <= 1) return books;
  return [...books].sort((a, b) =>
    compareSortableLibraryItems(
      {
        id: a.id,
        title: a.title,
        author: a.author,
        format: a.format,
        addedAt: a.addedAt,
        lastReadAt: a.lastReadAt,
        progress: a.progress,
        seriesTitle: a.seriesTitle,
        seasonNumber: a.seasonNumber,
        episodeNumber: a.episodeNumber,
        isLastOpened: Boolean(lastOpenedBookId && a.id === lastOpenedBookId),
      },
      {
        id: b.id,
        title: b.title,
        author: b.author,
        format: b.format,
        addedAt: b.addedAt,
        lastReadAt: b.lastReadAt,
        progress: b.progress,
        seriesTitle: b.seriesTitle,
        seasonNumber: b.seasonNumber,
        episodeNumber: b.episodeNumber,
        isLastOpened: Boolean(lastOpenedBookId && b.id === lastOpenedBookId),
      },
      field,
      direction,
      lastOpenedBookId
    )
  );
}
