import { Book, BookHighlight } from '@/types/book';
import { Flashcard } from '@/types/flashcard';

/**
 * Generates interactive SuperMemo SM-2 flashcards from a book's key takeaways
 * and top highlights for retention in the Growth Hub.
 */
export function generateFlashcardsFromBook(
  book: Book,
  keyTakeaways: string[] = [],
  highlights: BookHighlight[] = []
): Flashcard[] {
  const cards: Flashcard[] = [];
  const todayStr = new Date().toISOString().split('T')[0];
  const tags = ['book-review', book.format, book.title.replace(/\s+/g, '-').toLowerCase()];

  // 1. Generate flashcards from key takeaways
  keyTakeaways.forEach((takeaway, idx) => {
    // If takeaway contains a colon like "Concept: Explanation"
    const parts = takeaway.split(/:\s*/);
    let front = '';
    let back = '';

    if (parts.length >= 2) {
      front = `What is the core principle behind "${parts[0].replace(/^[-\d.]\s*/, '')}" in "${book.title}"?`;
      back = parts.slice(1).join(': ').trim();
    } else {
      front = `According to "${book.title}", how should one understand: "${takeaway.slice(0, 60)}..."?`;
      back = takeaway;
    }

    cards.push({
      id: `card-${book.id}-takeaway-${idx}-${Date.now()}`,
      bookId: book.id,
      bookTitle: book.title,
      front,
      back,
      tags,
      citation: `Takeaway #${idx + 1}`,
      createdAt: Date.now(),
      repetitions: 0,
      interval: 1,
      easeFactor: 2.5,
      nextReviewDate: todayStr
    });
  });

  // 2. Generate flashcards from user highlights
  const topHighlights = highlights.filter(h => h.bookId === book.id || !h.bookId).slice(0, 3);
  topHighlights.forEach((h, idx) => {
    const loc = h.pageNumber ? `Page ${h.pageNumber}` : (h.chapterIndex !== undefined ? `Ch. ${h.chapterIndex + 1}` : '');
    cards.push({
      id: `card-${book.id}-quote-${idx}-${Date.now()}`,
      bookId: book.id,
      bookTitle: book.title,
      front: `What insight does ${book.author} emphasize here:\n\n"${h.text.slice(0, 100)}..."?`,
      back: `"${h.text}"\n\n— ${book.title}${loc ? ` (${loc})` : ''}`,
      sourceQuote: h.text,
      citation: loc,
      tags: [...tags, 'quote-recall'],
      createdAt: Date.now(),
      repetitions: 0,
      interval: 1,
      easeFactor: 2.5,
      nextReviewDate: todayStr
    });
  });

  return cards;
}
