import { Book, BookHighlight } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { WritingEntry } from '@/types/writing';
import { getEffectiveReadingStatus, getReadingStatusMeta } from '@/lib/readers/bookStatus';

export interface LinkedBookReflection {
  id: string;
  source: 'solis' | 'note';
  title: string;
  content: string;
  excerpt: string;
  updatedAt: number;
  dateLabel: string;
  wordCount: number;
  noteId?: string;
  score?: number;
  gradeLabel?: string;
  starred?: boolean;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function makeExcerpt(content: string, maxLen = 190): string {
  const compact = content
    .replace(/^>\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen).trimEnd()}…`;
}

function formatDateLabel(ts: number, fallbackIso?: string): string {
  if (fallbackIso && /^\d{4}-\d{2}-\d{2}$/.test(fallbackIso)) {
    const parsed = new Date(`${fallbackIso}T12:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    }
  }
  const d = new Date(ts || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function referencesBook(
  rawTitle: string,
  content: string,
  explicitLinks: string[] | undefined,
  normalizedBookTitle: string,
  wikilinkPattern: RegExp
): boolean {
  if (!normalizedBookTitle) return false;
  if (explicitLinks?.some((l) => l.trim().toLowerCase() === normalizedBookTitle)) {
    return true;
  }
  const lowerTitle = rawTitle.trim().toLowerCase();
  if (
    lowerTitle === `reflection on ${normalizedBookTitle}` ||
    lowerTitle === `${normalizedBookTitle} — notes` ||
    lowerTitle === `${normalizedBookTitle} - literature note` ||
    lowerTitle === `${normalizedBookTitle} (notes)`
  ) {
    return true;
  }
  return wikilinkPattern.test(content);
}

/**
 * Finds all saved Solis writing entries and Obsidian Vault notes referencing a book,
 * deduplicating notes already mirrored from a matched Solis entry.
 */
export function findLinkedBookReflections(
  book: Book,
  writingEntries: WritingEntry[],
  notes: VaultNote[]
): LinkedBookReflection[] {
  const cleanTitle = (book.title || '').trim();
  const normalized = cleanTitle.toLowerCase();
  if (!normalized) return [];

  const wikilinkPattern = new RegExp(`\\[\\[${escapeRegex(cleanTitle)}(?:[#|][^\\]]*)?\\]\\]`, 'i');
  const results: LinkedBookReflection[] = [];
  const mirroredNoteIds = new Set<string>();
  const existingNoteIds = new Set(notes.map((n) => n.id));

  for (const entry of writingEntries) {
    if (referencesBook(entry.title || '', entry.content || '', entry.linkedEntities, normalized, wikilinkPattern)) {
      if (entry.noteId) {
        mirroredNoteIds.add(entry.noteId);
      }
      const updatedAt = entry.updatedAt || entry.createdAt || 0;
      results.push({
        id: `solis-${entry.id}`,
        source: 'solis',
        title: entry.title?.trim() || `Reflection on ${cleanTitle}`,
        content: entry.content || '',
        excerpt: makeExcerpt(entry.content || ''),
        updatedAt,
        dateLabel: formatDateLabel(updatedAt, entry.dateKey),
        wordCount: entry.analysis?.metrics?.wordCount ?? countWords(entry.content || ''),
        noteId: entry.noteId && existingNoteIds.has(entry.noteId) ? entry.noteId : undefined,
        score: entry.analysis?.overallScore,
        gradeLabel: entry.analysis?.gradeLabel,
        starred: Boolean(entry.starred),
      });
    }
  }

  for (const note of notes) {
    if (mirroredNoteIds.has(note.id)) continue;
    if (referencesBook(note.title || '', note.content || '', note.links, normalized, wikilinkPattern)) {
      const updatedAt = note.updatedAt || note.createdAt || 0;
      results.push({
        id: `note-${note.id}`,
        source: 'note',
        title: note.title?.trim() || 'Untitled Note',
        content: note.content || '',
        excerpt: makeExcerpt(note.content || ''),
        updatedAt,
        dateLabel: formatDateLabel(updatedAt),
        wordCount: countWords(note.content || ''),
        noteId: note.id,
      });
    }
  }

  return results.sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Generates an Obsidian-ready Markdown export combining book metadata,
 * saved highlights, linked Solis reflections, and linked vault notes.
 */
export function buildBookReflectionsMarkdown(
  book: Book,
  highlights: BookHighlight[],
  reflections: LinkedBookReflection[]
): { filename: string; markdown: string } {
  const statusLabel = getReadingStatusMeta(getEffectiveReadingStatus(book)).label;
  const pct = Math.round((book.progress || 0) * 100);
  const exportedDate = new Date().toISOString().slice(0, 10);
  const yamlTitle = (book.title || 'Untitled Book').replace(/"/g, '\\"');
  const yamlAuthor = (book.author || 'Unknown').replace(/"/g, '\\"');

  const lines: string[] = [
    '---',
    `title: "${yamlTitle}"`,
    `author: "${yamlAuthor}"`,
    `format: ${book.format}`,
    `status: "${statusLabel}"`,
    `favorite: ${Boolean(book.isFavorite)}`,
    `progress: ${pct}%`,
    `exported: ${exportedDate}`,
    'tags: [lunaris, solis, highlights, reflections]',
    '---',
    '',
    `# ${book.title} — Highlights & Reflections`,
    '',
    `> **Author:** ${book.author || 'Unknown'} · **Status:** ${statusLabel} (${pct}%)${book.isFavorite ? ' · ★ Favorite' : ''}`,
    '',
  ];

  lines.push(`## Highlights (${highlights.length})`, '');
  if (highlights.length === 0) {
    lines.push('_No highlights saved yet._', '');
  } else {
    for (const hl of highlights) {
      const loc = hl.pageNumber
        ? `Page ${hl.pageNumber}`
        : hl.chapterIndex !== undefined
        ? `Chapter ${hl.chapterIndex + 1}`
        : '';
      lines.push(`> "${(hl.text || '').trim()}"`);
      lines.push(`— [[${book.title}]]${loc ? ` (${loc})` : ''}${hl.color ? ` · \`${hl.color}\`` : ''}`);
      if (hl.note?.trim()) {
        lines.push(`- Note: ${hl.note.trim()}`);
      }
      lines.push('');
    }
  }

  lines.push(`## Linked Reflections & Notes (${reflections.length})`, '');
  if (reflections.length === 0) {
    lines.push('_No linked Solis reflections or vault notes yet._', '');
  } else {
    for (const ref of reflections) {
      const origin = ref.source === 'solis' ? 'Solis Reflection' : 'Vault Note';
      const scorePart = ref.source === 'solis' && typeof ref.score === 'number' ? ` · ${ref.score}/100` : '';
      lines.push(`### ${ref.title}`);
      lines.push(`_${origin} · ${ref.dateLabel} · ${ref.wordCount} words${scorePart}_`, '');
      lines.push((ref.content || '').trim(), '', '---', '');
    }
  }

  const safeSlug = (book.title || 'book')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 80);

  return {
    filename: `${safeSlug || 'book'}-highlights-reflections.md`,
    markdown: lines.join('\n'),
  };
}
