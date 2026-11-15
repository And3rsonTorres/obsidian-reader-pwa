import { Flashcard, FlashcardGrade } from '@/types/flashcard';

export function calculateNextReview(card: Flashcard, grade: FlashcardGrade): Flashcard {
  let gradeNum = 4;
  switch (grade) {
    case 'again': gradeNum = 0; break;
    case 'hard': gradeNum = 3; break;
    case 'good': gradeNum = 4; break;
    case 'easy': gradeNum = 5; break;
  }

  let { repetitions, interval, easeFactor } = card;

  // 1. Update ease factor
  easeFactor = easeFactor + (0.1 - (5 - gradeNum) * (0.08 + (5 - gradeNum) * 0.02));
  if (easeFactor < 1.3) easeFactor = 1.3;

  // 2. Update repetitions and interval
  if (gradeNum < 3) {
    // Failed recall: reset repetitions, review tomorrow
    repetitions = 0;
    interval = 1;
  } else {
    if (repetitions === 0) {
      interval = 1;
    } else if (repetitions === 1) {
      interval = 6;
    } else {
      const bonus = grade === 'easy' ? 1.3 : (grade === 'hard' ? 0.85 : 1.0);
      interval = Math.round(interval * easeFactor * bonus);
    }
    repetitions++;
  }

  // 3. Compute next review date
  const now = new Date();
  now.setDate(now.getDate() + interval);
  const nextDateStr = now.toISOString().split('T')[0];
  const todayStr = new Date().toISOString().split('T')[0];

  return {
    ...card,
    repetitions,
    interval,
    easeFactor,
    nextReviewDate: nextDateStr,
    lastReviewedDate: todayStr
  };
}

export function isCardDue(card: Flashcard): boolean {
  const todayStr = new Date().toISOString().split('T')[0];
  return !card.nextReviewDate || card.nextReviewDate <= todayStr;
}

export function createFlashcardFromHighlight(
  quoteText: string,
  bookTitle: string,
  citation?: string
): Flashcard {
  const todayStr = new Date().toISOString().split('T')[0];
  return {
    id: `fc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    bookTitle,
    front: `What key insight does this passage from "${bookTitle}" convey?`,
    back: quoteText,
    sourceQuote: quoteText,
    citation: citation || `Citation: ${bookTitle}`,
    tags: [bookTitle.replace(/\s+/g, '-').toLowerCase(), 'highlights'],
    createdAt: Date.now(),
    repetitions: 0,
    interval: 1,
    easeFactor: 2.5,
    nextReviewDate: todayStr
  };
}
