import { Book, BookHighlight } from '@/types/book';
import { VaultNote } from '@/types/vault';

/**
 * Generates an Obsidian-compatible Literature Note with YAML Frontmatter,
 * book metadata, executive summary, key takeaways, and highlights.
 */
export function generateLiteratureNote(
  book: Book,
  highlights: BookHighlight[] = [],
  summary?: string,
  keyTakeaways: string[] = []
): VaultNote {
  const today = new Date().toISOString().split('T')[0];
  const cleanTitle = book.title.replace(/[\\/:*?"<>|]/g, '').trim();
  const noteId = `notes/Literature - ${cleanTitle}.md`;
  const noteTitle = `Literature - ${cleanTitle}`;

  const effectiveSummary = summary || book.summary || book.description || 'No executive summary provided.';
  const effectiveTakeaways = keyTakeaways.length > 0 
    ? keyTakeaways 
    : (book.keyTakeaways && book.keyTakeaways.length > 0 ? book.keyTakeaways : []);

  // Format tags
  const tagsList = Array.from(new Set([
    'literature-note',
    'reading-vault',
    book.format,
    ...(book.tags || []).map(t => t.toLowerCase().replace(/\s+/g, '-'))
  ]));

  // Build Frontmatter
  const frontmatter = `---
title: "${cleanTitle}"
author: "${book.author}"
format: ${book.format}
tags: [${tagsList.join(', ')}]
progress: ${Math.round((book.progress || 0) * 100)}%
created: ${today}
updated: ${today}
source: obsidian-reader-pwa
${book.seriesTitle ? `series: "${book.seriesTitle}"\nepisode: ${book.episodeNumber || 1}` : ''}
---`;

  // Build Markdown Body
  let markdown = `${frontmatter}

# 📚 ${cleanTitle}

> **Author:** ${book.author}  
> **Format:** \`${book.format.toUpperCase()}\` • **Progress:** ${Math.round((book.progress || 0) * 100)}%  
> **Added to Vault:** ${today}  
${book.seriesTitle ? `> **Series:** [[${book.seriesTitle}]] (Part ${book.episodeNumber || 1})\n` : ''}

---

## 📖 Executive Synopsis
${effectiveSummary}

`;

  // Key Takeaways Section
  if (effectiveTakeaways.length > 0) {
    markdown += `## 💡 Core Principles & Key Takeaways\n\n`;
    effectiveTakeaways.forEach((takeaway, idx) => {
      markdown += `${idx + 1}. **${takeaway.replace(/^[-\d.]\s*/, '')}**\n`;
    });
    markdown += '\n---\n\n';
  }

  // Highlights & Quotes Section
  const bookHighlights = highlights.filter(h => h.bookId === book.id || !h.bookId);
  markdown += `## 📑 Captured Highlights & Annotations (${bookHighlights.length})\n\n`;

  if (bookHighlights.length > 0) {
    bookHighlights.forEach((h, idx) => {
      const location = h.pageNumber ? `Page ${h.pageNumber}` : (h.chapterIndex !== undefined ? `Chapter ${h.chapterIndex + 1}` : '');
      markdown += `> "${h.text}"  \n`;
      if (location || h.color) {
        markdown += `> — *${[location, h.color ? `${h.color} highlight` : ''].filter(Boolean).join(' • ')}*\n`;
      }
      if (h.note) {
        markdown += `\n**Personal Note:** ${h.note}\n`;
      }
      markdown += '\n';
    });
  } else {
    markdown += `*No highlights captured yet. Select text while reading to append quotes directly to this note.*\n\n`;
  }

  markdown += `---

## 🧠 Personal Reflections & Actions
- [ ] How can I apply these principles in my daily workflow?
- [ ] Connect with ideas in [[Principles of Systems Thinking]] or [[Atomic Habits]].
- [ ] Generate spaced-repetition flashcards for lifelong retention.
`;

  // Extract Wikilinks
  const extractedLinks: string[] = [];
  const linkRegex = /\[\[(.*?)\]\]/g;
  let match;
  while ((match = linkRegex.exec(markdown)) !== null) {
    if (match[1]) extractedLinks.push(match[1]);
  }

  return {
    id: noteId,
    title: noteTitle,
    path: noteId,
    content: markdown,
    tags: tagsList,
    links: Array.from(new Set(extractedLinks)),
    backlinks: [],
    bookId: book.id,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
}
