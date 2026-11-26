import { Book, BookHighlight, BookQuoteSnippet } from '@/types/book';

export interface PageTextSource {
  text: string;
  locationLabel: string;
}

const BOILERPLATE_RE =
  /\b(copyright|all rights reserved|isbn|table of contents|published by|printed in|www\.|https?:\/\/|edition\s+\d)\b/i;

function normalizeText(raw: string): string {
  return raw
    .replace(/(\w)-\s*\n\s*(\w)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitCleanSentences(text: string): string[] {
  const clean = normalizeText(text);
  if (clean.length < 25) return [];
  const rawParts = clean.match(/[^.!?]+(?:[.!?]+["”’']?|$)/g) || [];
  return rawParts
    .map((s) => s.trim())
    .filter((s) => {
      if (s.length < 24 || s.length > 260) return false;
      if (BOILERPLATE_RE.test(s)) return false;
      const letters = (s.match(/[a-zA-Z]/g) || []).length;
      if (letters < 16 || letters / s.length < 0.55) return false;
      // Skip ALL-CAPS headers or pure numbers
      if (s === s.toUpperCase() && letters > 6) return false;
      return true;
    });
}

function scoreHook(text: string, recencyBonus: number): number {
  let score = recencyBonus;
  const len = text.length;
  if (len >= 70 && len <= 190) score += 3;
  else if (len >= 45 && len <= 230) score += 1.5;

  if (/[.!?]["”’']?$/.test(text)) score += 2;
  if (/["“”‘’]/.test(text)) score += 2.5; // dialogue / quoted thought
  if (/[?!—–:]/.test(text)) score += 1.8; // curiosity, contrast, or punch
  const words = text.toLowerCase().match(/[a-z]{4,}/g) || [];
  const uniqueRatio = words.length ? new Set(words).size / words.length : 0;
  if (uniqueRatio > 0.72) score += 1.2;
  if (/^(chapter|part|section|figure|table|page)\s+\d+/i.test(text)) score -= 4;
  return score;
}

/**
 * Offline smart quote picker: scans recent pages/segments strictly up to the reader's
 * current position and returns up to `maxQuotes` vivid, complete 1–2 sentence hooks.
 */
export function extractMemorableQuotes(
  sources: PageTextSource[],
  maxQuotes = 3,
  capturedAt = Date.now()
): BookQuoteSnippet[] {
  const candidates: Array<{ text: string; locationLabel: string; score: number }> = [];

  sources.forEach((src, srcIdx) => {
    const sentences = splitCleanSentences(src.text);
    const recencyBonus = ((srcIdx + 1) / Math.max(1, sources.length)) * 1.5;

    for (let i = 0; i < sentences.length; i += 1) {
      const s1 = sentences[i];
      candidates.push({ text: s1, locationLabel: src.locationLabel, score: scoreHook(s1, recencyBonus) });

      // Pair two short adjacent sentences for a richer 2-sentence hook
      if (i + 1 < sentences.length && s1.length < 105) {
        const pair = `${s1} ${sentences[i + 1]}`;
        if (pair.length <= 230) {
          candidates.push({ text: pair, locationLabel: src.locationLabel, score: scoreHook(pair, recencyBonus) + 0.6 });
        }
      }
    }
  });

  candidates.sort((a, b) => b.score - a.score);

  const picked: BookQuoteSnippet[] = [];
  for (const c of candidates) {
    const norm = c.text.toLowerCase().slice(0, 40);
    if (picked.some((p) => p.text.toLowerCase().includes(norm) || c.text.toLowerCase().includes(p.text.toLowerCase().slice(0, 40)))) {
      continue;
    }
    picked.push({ text: c.text, locationLabel: c.locationLabel, capturedAt });
    if (picked.length >= maxQuotes) break;
  }

  return picked;
}

/**
 * Returns cached last-pages quotes for a book, falling back cleanly to the user's
 * most recent highlights for that book if page text hasn't been captured yet.
 */
export function resolveBookQuotes(book: Book, highlights: BookHighlight[]): BookQuoteSnippet[] {
  if (book.recentQuotes && book.recentQuotes.length > 0) {
    return book.recentQuotes;
  }
  return highlights
    .filter((h) => h.bookId === book.id && h.text.trim().length >= 16)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 3)
    .map((h) => ({
      text: h.text.trim().slice(0, 240),
      locationLabel: h.pageNumber
        ? `Highlight · Page ${h.pageNumber}`
        : h.chapterIndex !== undefined
        ? `Highlight · Ch. ${h.chapterIndex + 1}`
        : 'Your highlight',
      capturedAt: h.createdAt || 0,
    }));
}

/**
 * Finds the most recently read Lunaris book that has at least one quote or highlight
 * ready to spark a reflection in Solis.
 */
export function pickReadingQuoteForSolis(
  books: Book[],
  highlights: BookHighlight[]
): { book: Book; quotes: BookQuoteSnippet[] } | null {
  const ordered = [...books]
    .filter((b) => !b.isProcessing)
    .sort((a, b) => (b.lastReadAt || b.addedAt || 0) - (a.lastReadAt || a.addedAt || 0));

  for (const book of ordered) {
    const quotes = resolveBookQuotes(book, highlights);
    if (quotes.length > 0) return { book, quotes };
  }
  return null;
}
