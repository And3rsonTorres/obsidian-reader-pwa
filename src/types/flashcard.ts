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

export type WisdomCategory =
  | 'Productivity'
  | 'Philosophy'
  | 'Mindset'
  | 'Systems'
  | 'Focus'
  | 'Literature'
  | 'Craft'
  | 'Insight';

export interface HeadwayInspiration {
  id: string;
  bookId?: string;
  bookTitle: string;
  author: string;
  category: WisdomCategory;
  headline: string;
  insight: string;
  quote: string;
  actionableStep: string;
  gradient: string;
  source?: 'starter' | 'ai-gemini' | 'ai-local' | 'heuristic';
  createdAt?: number;
}

export interface WisdomState {
  items: HeadwayInspiration[];
  deletedIds: string[];
  suppressedBookIds: string[];
  generatedBookIds: string[];
  showStarters?: boolean;
  /** Per-id deletion timestamps (LWW) */
  deletedAt?: Record<string, number>;
  /** Per-id restoration timestamps (LWW — beats older deletedAt on merge) */
  restoredAt?: Record<string, number>;
  /** Per-bookId suppression timestamps (LWW) */
  suppressedBookAt?: Record<string, number>;
  /** Per-bookId unsuppression timestamps (LWW — set when user explicitly generates for a book) */
  unsuppressedBookAt?: Record<string, number>;
}
