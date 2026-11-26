import { Book } from '@/types/book';
import { TimeOfDayPhase } from '@/lib/modernWeb';
import { formatTime } from '@/lib/parsers/audioParser';
import { normalizeSeriesKey, compareNatural } from '@/lib/metadata/seriesDetector';

const STORY_RE =
  /fiction|novel|stor(y|ies)|fantasy|sci-?fi|mystery|romance|thriller|manga|comic|graphic-novel|classics?|literature|adventure|drama|horror|myth|tale|cyberpunk|existentialism/i;

export interface PrimaryContinueSuggestion {
  book: Book;
  headline: string;
  warmNote: string;
  resumeSpot: string;
  progressPct: number;
  isStory: boolean;
  isSeries: boolean;
  isNearlyDone: boolean;
  isFinished: boolean;
  lastOpenedLabel: string;
  ctaLabel: string;
}

export interface NextSeriesSuggestion {
  book: Book;
  seriesTitle: string;
  nextLabel: string;
  warmPrompt: string;
}

export interface ReadingSuggestions {
  primary: PrimaryContinueSuggestion | null;
  nextInSeries: NextSeriesSuggestion | null;
  alsoInProgress: Book[];
}

export const isStoryBook = (book: Book): boolean =>
  Boolean(book.seriesTitle) ||
  book.format === 'cbz' ||
  book.format === 'cbr' ||
  (book.tags || []).some((t) => STORY_RE.test(t));

export function formatResumeSpot(book: Book): string {
  const pct = Math.round((book.progress || 0) * 100);
  if (book.format === 'audio') {
    const pos = book.currentAudioTime || 0;
    const dur = book.totalAudioDuration || 0;
    if (dur > 0 && pos > 5) {
      return `${formatTime(pos)} in · ~${Math.max(1, Math.round(Math.max(0, dur - pos) / 60))}m left`;
    }
    return pct > 0 ? `${pct}% listened` : 'Ready to listen';
  }
  if (book.format === 'epub') {
    const m = book.currentCfi ? /^ch:(\d+):scroll:([0-9.]+)$/.exec(book.currentCfi) : null;
    const ch = m ? parseInt(m[1], 10) + 1 : book.currentPage && book.currentPage >= 1 ? book.currentPage : null;
    return ch ? (pct > 0 ? `Chapter ${ch} · ${pct}% read` : `Chapter ${ch}`) : pct > 0 ? `${pct}% read` : 'Ready from Chapter 1';
  }
  if (book.format === 'pdf' || book.format === 'cbz' || book.format === 'cbr') {
    const p = Math.max(1, book.currentPage || 1);
    if (book.totalPages && book.totalPages > 1 && book.totalPages >= p) {
      return `Page ${p} of ${book.totalPages} · ${pct}%`;
    }
    return p > 1 ? `Page ${p} · ${pct}%` : pct > 0 ? `${pct}% read` : 'Page 1 ready';
  }
  return pct > 0 ? `${pct}% read` : 'Saved in your library';
}

export function formatRelativeOpenedTime(epochMs?: number, nowMs?: number): string {
  if (!epochMs || !nowMs || !Number.isFinite(epochMs)) return 'Recently opened';
  const min = Math.max(0, Math.round((nowMs - epochMs) / 60_000));
  if (min < 2) return 'Just opened';
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.round(hr / 24);
  return days === 1 ? 'Yesterday' : days < 7 ? `${days} days ago` : 'A little while ago';
}

const seriesKey = (b: Book) => b.seriesId || (b.seriesTitle ? `series-${normalizeSeriesKey(b.seriesTitle)}` : null);

export function findNextBookInSeries(book: Book, allBooks: Book[]): Book | null {
  if (book.nextEpisodeId) {
    const direct = allBooks.find((b) => b.id === book.nextEpisodeId && !b.isProcessing);
    if (direct) return direct;
  }
  const key = seriesKey(book);
  if (!key) return null;
  const siblings = allBooks
    .filter((b) => !b.isProcessing && seriesKey(b) === key)
    .sort((a, b) =>
      (a.seasonNumber || 1) - (b.seasonNumber || 1) ||
      (a.episodeNumber ?? Number.MAX_SAFE_INTEGER) - (b.episodeNumber ?? Number.MAX_SAFE_INTEGER) ||
      compareNatural(a.originalFileName || a.title, b.originalFileName || b.title)
    );
  const idx = siblings.findIndex((b) => b.id === book.id);
  return idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null;
}

export function buildReadingSuggestions(params: {
  books: Book[];
  lastOpenedBookId: string | null;
  phase: TimeOfDayPhase;
  nowMs?: number;
}): ReadingSuggestions {
  const { books, lastOpenedBookId, phase, nowMs } = params;
  const ready = books.filter((b) => !b.isProcessing);
  if (!ready.length) return { primary: null, nextInSeries: null, alsoInProgress: [] };

  const byRecent = [...ready].sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0));
  const primaryBook =
    (lastOpenedBookId && ready.find((b) => b.id === lastOpenedBookId)) ||
    byRecent.find((b) => (b.progress || 0) > 0.01 && (b.progress || 0) < 0.97) ||
    byRecent[0];
  if (!primaryBook) return { primary: null, nextInSeries: null, alsoInProgress: [] };

  const progress = primaryBook.progress || 0;
  const progressPct = Math.round(progress * 100);
  const isStory = isStoryBook(primaryBook);
  const isSeries = Boolean(primaryBook.seriesTitle);
  const isFinished = progress >= 0.96;
  const isNearlyDone = progress >= 0.84 && !isFinished;
  const resumeSpot = formatResumeSpot(primaryBook);

  let headline = 'Hey, you can continue with this book';
  let warmNote = `Your place at ${resumeSpot} is saved and ready whenever you want to dive back in.`;

  if (isFinished) {
    headline = isSeries ? `You finished this part of ${primaryBook.seriesTitle}!` : 'You finished this book — nicely done!';
    warmNote = isSeries
      ? 'Ready for the next chapter of the series, or want to revisit a favorite passage?'
      : 'Revisit your highlights anytime, or open another story from your shelf below.';
  } else if (progressPct === 0) {
    headline = isSeries
      ? `Hey, ready to start ${primaryBook.seriesTitle}?`
      : isStory
      ? 'Hey, ready to dive into this story?'
      : 'Hey, ready to dive into this book?';
    warmNote = isStory
      ? 'This story is queued right at the top for you — open page one whenever you’re ready.'
      : 'Your last-selected book is waiting right here so you can start in one tap.';
  } else if (isNearlyDone) {
    headline = isStory ? 'Hey, you’re almost at the end of this story' : 'Hey, you’re in the home stretch of this book';
    warmNote = `Only ${Math.max(1, 100 - progressPct)}% left from ${resumeSpot} — a cozy few minutes could wrap it up!`;
  } else if (isStory && phase === 'evening') {
    headline = 'Cozy evening — hey, you can continue this story';
    warmNote = `Pick right back up at ${resumeSpot} and enjoy a calm chapter tonight.`;
  } else if (isStory && phase === 'late-night') {
    headline = 'Quiet night reading — continue your story';
    warmNote = `Your bookmark at ${resumeSpot} is waiting right where you left off.`;
  } else if (phase === 'morning') {
    headline = 'Good morning — hey, you can continue with this book';
    warmNote = `Ease into the day from ${resumeSpot}. Even a few pages build a wonderful rhythm.`;
  } else if (isSeries) {
    headline = `Hey, you can continue ${primaryBook.seriesTitle}`;
    const part = primaryBook.episodeNumber
      ? `Part ${primaryBook.episodeNumber}${primaryBook.totalEpisodes ? ` of ${primaryBook.totalEpisodes}` : ''}`
      : 'your current part';
    warmNote = `You left off in ${part} (${resumeSpot}). Ready to jump back in?`;
  }

  const ctaLabel =
    primaryBook.format === 'audio'
      ? progressPct > 0 ? 'Continue Listening' : 'Start Listening'
      : isFinished ? 'Reopen Book' : progressPct > 0 ? 'Continue Reading' : 'Start Reading';

  const nextBook = findNextBookInSeries(primaryBook, ready);
  const nextInSeries: NextSeriesSuggestion | null = nextBook
    ? (() => {
        const seriesTitle = primaryBook.seriesTitle || nextBook.seriesTitle || 'this series';
        const nextLabel = nextBook.episodeNumber ? `Part ${nextBook.episodeNumber}` : nextBook.title;
        return {
          book: nextBook,
          seriesTitle,
          nextLabel,
          warmPrompt:
            isFinished || isNearlyDone
              ? `Ready for what happens next in ${seriesTitle}? ${nextLabel} is waiting for you.`
              : `Up next in ${seriesTitle}: ${nextBook.title} is queued right behind this one.`,
        };
      })()
    : null;

  const alsoInProgress = byRecent
    .filter((b) => b.id !== primaryBook.id && b.id !== nextBook?.id && (b.progress || 0) > 0.01 && (b.progress || 0) < 0.96)
    .slice(0, 2);

  return {
    primary: {
      book: primaryBook,
      headline,
      warmNote,
      resumeSpot,
      progressPct,
      isStory,
      isSeries,
      isNearlyDone,
      isFinished,
      lastOpenedLabel: formatRelativeOpenedTime(primaryBook.lastReadAt, nowMs),
      ctaLabel,
    },
    nextInSeries,
    alsoInProgress,
  };
}
