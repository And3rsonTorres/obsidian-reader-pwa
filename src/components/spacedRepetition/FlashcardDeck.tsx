'use client';

import React, { useState } from 'react';
import { 
  Brain, 
  RotateCw, 
  Check, 
  Sparkles, 
  Trophy, 
  Calendar, 
  BookOpen, 
  HelpCircle,
  Plus
} from 'lucide-react';
import { Flashcard, FlashcardGrade } from '@/types/flashcard';
import { isCardDue } from '@/lib/spacedRepetition/sm2';

interface FlashcardDeckProps {
  cards: Flashcard[];
  onReviewCard: (cardId: string, grade: FlashcardGrade) => void;
  onCreateSampleCards: () => void;
}

export const FlashcardDeck: React.FC<FlashcardDeckProps> = ({
  cards,
  onReviewCard,
  onCreateSampleCards
}) => {
  const [isFlipped, setIsFlipped] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);

  // Filter due cards
  const dueCards = cards.filter(isCardDue);
  const currentCard = dueCards[currentIndex] || dueCards[0];

  const handleGrade = (grade: FlashcardGrade) => {
    if (!currentCard) return;
    onReviewCard(currentCard.id, grade);
    setIsFlipped(false);
    if (currentIndex >= dueCards.length - 1) {
      setCurrentIndex(0);
    }
  };

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6 text-xs text-[var(--text-normal)] select-none">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-purple-950/60 border border-purple-800/40 text-purple-400 flex items-center justify-center">
            <Brain className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-base font-bold text-[var(--text-normal)]">Spaced Repetition Review Deck</h1>
            <p className="text-[11px] text-[var(--text-muted)]">SM-2 Algorithm • Active Recall from Book Highlights</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-900/40 text-purple-300 border border-purple-700/40">
            {dueCards.length} Due Today
          </span>
        </div>
      </div>

      {dueCards.length === 0 ? (
        /* Empty State */
        <div className="p-10 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-purple-950/40 border border-purple-500/20 text-purple-400 mx-auto flex items-center justify-center text-3xl">
            🎉
          </div>
          <div>
            <h2 className="text-base font-bold text-white">All Caught Up for Today!</h2>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto mt-1">
              You have completed all scheduled cards in your review queue. Cards will reappear as their SM-2 review intervals mature.
            </p>
          </div>

          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={onCreateSampleCards}
              className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-medium text-xs flex items-center gap-1.5 shadow-sm"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Generate Cards from Book Highlights</span>
            </button>
          </div>
        </div>
      ) : (
        /* Active Flashcard */
        <div className="space-y-4">
          {/* Card Progress */}
          <div className="flex items-center justify-between text-[11px] text-[var(--text-faint)] font-mono">
            <span>Card {currentIndex + 1} of {dueCards.length}</span>
            <span>Interval: {currentCard.interval} days</span>
          </div>

          {/* Flip Card Container */}
          <div
            onClick={() => setIsFlipped(!isFlipped)}
            className="w-full min-h-[260px] p-8 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-purple-500/60 transition-all cursor-pointer shadow-xl flex flex-col justify-between relative group"
          >
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)] mb-4">
                <span className="text-[10px] font-mono text-[var(--accent)] uppercase tracking-wider font-semibold">
                  {isFlipped ? "Answer / Insight" : "Question / Recall Prompt"}
                </span>
                <span className="text-[10px] text-[var(--text-faint)]">
                  {currentCard.bookTitle || "Literature Note"}
                </span>
              </div>

              {!isFlipped ? (
                /* FRONT */
                <div className="space-y-3 py-4">
                  <h3 className="text-base font-bold text-white leading-relaxed">
                    {currentCard.front}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] italic">
                    (Click anywhere on card to flip and reveal answer)
                  </p>
                </div>
              ) : (
                /* BACK */
                <div className="space-y-4 py-4 animate-in fade-in">
                  <div className="p-4 rounded-xl bg-[var(--bg-primary)] border-l-4 border-purple-500 text-purple-200 text-sm italic font-serif leading-relaxed">
                    "{currentCard.back}"
                  </div>
                  {currentCard.citation && (
                    <div className="text-[11px] text-purple-400 font-mono">
                      — {currentCard.citation}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] text-[var(--text-faint)] pt-4 border-t border-[var(--border-subtle)]">
              <span className="flex items-center gap-1">
                <RotateCw className="w-3 h-3 group-hover:rotate-180 transition-transform duration-300" />
                <span>Click to Flip</span>
              </span>
              <span>Ease: {currentCard.easeFactor.toFixed(2)}</span>
            </div>
          </div>

          {/* SM-2 Rating Controls (Shown after flip) */}
          {isFlipped && (
            <div className="grid grid-cols-4 gap-2 animate-in fade-in pt-2">
              <button
                onClick={() => handleGrade('again')}
                className="py-2.5 px-3 rounded-xl bg-rose-950/40 hover:bg-rose-950/70 border border-rose-800/40 text-rose-300 flex flex-col items-center gap-0.5 transition-colors"
              >
                <span className="font-bold text-xs">Again</span>
                <span className="text-[10px] opacity-70 font-mono">&lt; 1 day</span>
              </button>

              <button
                onClick={() => handleGrade('hard')}
                className="py-2.5 px-3 rounded-xl bg-amber-950/40 hover:bg-amber-950/70 border border-amber-800/40 text-amber-300 flex flex-col items-center gap-0.5 transition-colors"
              >
                <span className="font-bold text-xs">Hard</span>
                <span className="text-[10px] opacity-70 font-mono">{Math.max(1, Math.round(currentCard.interval * 1.2))}d</span>
              </button>

              <button
                onClick={() => handleGrade('good')}
                className="py-2.5 px-3 rounded-xl bg-purple-950/40 hover:bg-purple-950/70 border border-purple-800/40 text-purple-300 flex flex-col items-center gap-0.5 transition-colors"
              >
                <span className="font-bold text-xs">Good</span>
                <span className="text-[10px] opacity-70 font-mono">{Math.round((currentCard.interval || 1) * currentCard.easeFactor)}d</span>
              </button>

              <button
                onClick={() => handleGrade('easy')}
                className="py-2.5 px-3 rounded-xl bg-emerald-950/40 hover:bg-emerald-950/70 border border-emerald-800/40 text-emerald-300 flex flex-col items-center gap-0.5 transition-colors"
              >
                <span className="font-bold text-xs">Easy</span>
                <span className="text-[10px] opacity-70 font-mono">{Math.round((currentCard.interval || 1) * currentCard.easeFactor * 1.3)}d</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
