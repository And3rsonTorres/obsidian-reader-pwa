import { Book, BookHighlight } from '@/types/book';

export interface DailyResurfaceQuote {
  id: string;
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  text: string;
  note?: string;
  color?: BookHighlight['color'];
  locationLabel: string;
  source: 'highlight' | 'quote' | 'takeaway';
  highlightId?: string;
  pageNumber?: number;
  chapterIndex?: number;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function formatHighlightLocation(highlight: BookHighlight): string {
  if (typeof highlight.pageNumber === 'number' && highlight.pageNumber > 0) {
    return `Page ${highlight.pageNumber}`;
  }
  if (typeof highlight.chapterIndex === 'number' && highlight.chapterIndex >= 0) {
    return `Chapter ${highlight.chapterIndex + 1}`;
  }
  return 'Saved passage';
}

/**
 * Deterministically picks up to `limit` quotes for today's Daily Highlight Resurface,
 * prioritizing distinct books first and falling back gracefully to recentQuotes/takeaways.
 */
export function pickDailyResurfaceHighlights(
  books: Book[],
  highlights: BookHighlight[],
  dateIso: string,
  shuffleOffset = 0,
  limit = 3
): DailyResurfaceQuote[] {
  const bookMap = new Map<string, Book>(books.map((b) => [b.id, b]));
  const pool: DailyResurfaceQuote[] = [];

  for (const h of highlights) {
    const text = (h.text || '').trim();
    if (!text) continue;
    const book = bookMap.get(h.bookId);
    pool.push({
      id: `hl-${h.id}`,
      highlightId: h.id,
      bookId: h.bookId,
      bookTitle: book?.title || 'Library Book',
      bookAuthor: book?.author || 'Unknown Author',
      text,
      note: h.note?.trim() || undefined,
      color: h.color,
      locationLabel: formatHighlightLocation(h),
      source: 'highlight',
      pageNumber: h.pageNumber,
      chapterIndex: h.chapterIndex,
    });
  }

  // Fallback to captured book quotes / key takeaways when user has not highlighted yet
  if (pool.length === 0) {
    for (const book of books) {
      if (book.recentQuotes && book.recentQuotes.length > 0) {
        book.recentQuotes.forEach((q, idx) => {
          const text = (q.text || '').trim();
          if (!text) return;
          pool.push({
            id: `quote-${book.id}-${idx}`,
            bookId: book.id,
            bookTitle: book.title,
            bookAuthor: book.author,
            text,
            locationLabel: q.locationLabel || 'Recent passage',
            source: 'quote',
          });
        });
      } else if (book.keyTakeaways && book.keyTakeaways.length > 0) {
        book.keyTakeaways.slice(0, 2).forEach((tk, idx) => {
          const text = tk.trim();
          if (!text) return;
          pool.push({
            id: `takeaway-${book.id}-${idx}`,
            bookId: book.id,
            bookTitle: book.title,
            bookAuthor: book.author,
            text,
            locationLabel: 'Key Takeaway',
            source: 'takeaway',
          });
        });
      }
    }
  }

  if (pool.length === 0) return [];

  const ranked = [...pool].sort((a, b) => {
    const scoreA = hashSeed(`${dateIso}:${shuffleOffset}:${a.id}`);
    const scoreB = hashSeed(`${dateIso}:${shuffleOffset}:${b.id}`);
    return scoreA - scoreB;
  });

  // Spread across distinct books first so daily review feels varied
  const picked: DailyResurfaceQuote[] = [];
  const usedBookIds = new Set<string>();
  const overflow: DailyResurfaceQuote[] = [];

  for (const item of ranked) {
    if (picked.length >= limit) break;
    if (!usedBookIds.has(item.bookId)) {
      picked.push(item);
      usedBookIds.add(item.bookId);
    } else {
      overflow.push(item);
    }
  }

  for (const item of overflow) {
    if (picked.length >= limit) break;
    picked.push(item);
  }

  return picked;
}

/**
 * Generates an Obsidian-ready Markdown Commonplace Book export grouped by book.
 */
export function buildCommonplaceMarkdown(
  highlights: BookHighlight[],
  books: Book[],
  filterSummary?: string
): { filename: string; markdown: string } {
  const bookMap = new Map<string, Book>(books.map((b) => [b.id, b]));
  const now = new Date();
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;

  const grouped = new Map<string, { title: string; author: string; items: BookHighlight[] }>();
  for (const h of highlights) {
    const book = bookMap.get(h.bookId);
    const key = book?.id || h.bookId || 'unassigned';
    if (!grouped.has(key)) {
      grouped.set(key, {
        title: book?.title || 'Library Book',
        author: book?.author || 'Unknown Author',
        items: [],
      });
    }
    grouped.get(key)!.items.push(h);
  }

  const lines: string[] = [
    '---',
    'title: "Lunaris Commonplace Highlights"',
    `exported: ${today}`,
    `total_highlights: ${highlights.length}`,
    `books_represented: ${grouped.size}`,
    'tags: [lunaris, commonplace, highlights]',
    '---',
    '',
    '# Lunaris Commonplace Book — Highlights & Margin Notes',
    '',
  ];

  if (filterSummary) {
    lines.push(`> **Filter:** ${filterSummary} · **Count:** ${highlights.length}`, '');
  }

  if (highlights.length === 0) {
    lines.push('_No highlights matched this export._', '');
  } else {
    for (const group of grouped.values()) {
      lines.push(`## [[${group.title}]]`, `_by ${group.author}_`, '');
      const ordered = [...group.items].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      for (const h of ordered) {
        const loc = formatHighlightLocation(h);
        const quoteLines = (h.text || '').trim().replace(/\r\n?/g, '\n').split('\n');
        quoteLines.forEach((ql, idx) => {
          const prefix = idx === 0 ? '"' : '';
          const suffix = idx === quoteLines.length - 1 ? '"' : '';
          lines.push(`> ${prefix}${ql}${suffix}`);
        });
        const tagsPart =
          h.tags && h.tags.length > 0
            ? ` · ${h.tags.map((t) => `#${t.replace(/^#/, '')}`).join(' ')}`
            : '';
        lines.push(`— [[${group.title}]] (${loc}) · \`${h.color}\`${tagsPart}`);
        if (h.note?.trim()) {
          const noteLines = h.note.trim().replace(/\r\n?/g, '\n').split('\n');
          lines.push(`- **Margin Note:** ${noteLines[0]}`);
          for (let ni = 1; ni < noteLines.length; ni++) {
            lines.push(`  ${noteLines[ni]}`);
          }
        }
        lines.push('');
      }
      lines.push('---', '');
    }
  }

  return {
    filename: `lunaris-commonplace-highlights-${today}.md`,
    markdown: lines.join('\n'),
  };
}
