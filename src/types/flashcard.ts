export type FlashcardGrade = 'again' | 'hard' | 'good' | 'easy'; // 0, 3, 4, 5

export interface Flashcard {
  id: string;
  bookId?: string;
  bookTitle?: string;
  front: string; // Question or prompt
  back: string; // Answer, quote, or explanation
  sourceQuote?: string;
  citation?: string; // e.g. "Page 42" or "01:23"
  tags: string[];
  createdAt: number;
  
  // SM-2 Spaced Repetition Scheduling
  repetitions: number; // consecutive correct reviews
  interval: number; // days until next review
  easeFactor: number; // default 2.5
  nextReviewDate: string; // YYYY-MM-DD
  lastReviewedDate?: string;
}

export interface HeadwayInspiration {
  id: string;
  bookTitle: string;
  author: string;
  category: 'Productivity' | 'Philosophy' | 'Mindset' | 'Systems' | 'Focus';
  headline: string;
  insight: string;
  quote: string;
  actionableStep: string;
  gradient: string;
}
