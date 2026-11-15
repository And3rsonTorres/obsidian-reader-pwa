'use client';

import React, { useState } from 'react';
import { 
  Sparkles, 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Check, 
  BookOpen, 
  Quote, 
  Brain,
  FileText
} from 'lucide-react';
import { HEADWAY_INSPIRATIONS } from '@/lib/inspirations/headwayInspirations';
import { HeadwayInspiration } from '@/types/flashcard';

interface DailyInspirationsProps {
  onAddCardToDeck: (inspiration: HeadwayInspiration) => void;
  onSaveQuoteToNote: (quote: string, source: string) => void;
}

export const DailyInspirations: React.FC<DailyInspirationsProps> = ({
  onAddCardToDeck,
  onSaveQuoteToNote
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [addedDeckId, setAddedDeckId] = useState<string | null>(null);
  const [savedNoteId, setSavedNoteId] = useState<string | null>(null);

  const inspirations = HEADWAY_INSPIRATIONS;
  const current = inspirations[currentIndex];

  const handleAddToDeck = () => {
    onAddCardToDeck(current);
    setAddedDeckId(current.id);
    setTimeout(() => setAddedDeckId(null), 2500);
  };

  const handleSaveToNote = () => {
    onSaveQuoteToNote(current.quote, current.bookTitle);
    setSavedNoteId(current.id);
    setTimeout(() => setSavedNoteId(null), 2500);
  };

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-4 text-xs text-[var(--text-normal)] select-none">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center text-white shadow-md">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-base font-bold text-[var(--text-normal)]">Daily Book Inspirations</h1>
            <p className="text-[11px] text-[var(--text-muted)]">Headway-style bite-sized mental models and key book takeaways</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-[var(--text-faint)] font-mono">
          <span>{currentIndex + 1} / {inspirations.length}</span>
        </div>
      </div>

      {/* Main Inspiration Card */}
      <div className={`w-full rounded-2xl bg-gradient-to-br ${current.gradient} p-8 text-white shadow-2xl flex flex-col justify-between space-y-6 relative overflow-hidden transition-all duration-300`}>
        {/* Glow Shards */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-white/10 rounded-full blur-3xl pointer-events-none" />

        <div className="space-y-4 relative z-10">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-md border border-white/20 tracking-wider">
              {current.category}
            </span>
            <span className="text-xs text-white/80 font-medium">
              {current.bookTitle} • {current.author}
            </span>
          </div>

          <h2 className="text-xl font-extrabold leading-snug tracking-tight text-white">
            {current.headline}
          </h2>

          <p className="text-xs text-white/90 leading-relaxed font-sans">
            {current.insight}
          </p>

          {/* Quote Block */}
          <div className="p-4 rounded-xl bg-black/25 backdrop-blur-md border border-white/15 space-y-1.5">
            <div className="flex items-center gap-1.5 text-purple-200 text-[10px] uppercase font-mono tracking-wider">
              <Quote className="w-3 h-3" />
              <span>Key Quote</span>
            </div>
            <p className="font-serif italic text-sm text-white/95 leading-relaxed">
              "{current.quote}"
            </p>
          </div>

          {/* Actionable Micro-Step */}
          <div className="text-[11px] text-white/85 pt-1">
            <strong>Today's Action:</strong> {current.actionableStep}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center justify-between pt-4 border-t border-white/15 relative z-10">
          <div className="flex items-center gap-2">
            <button
              onClick={handleAddToDeck}
              className="px-3.5 py-2 rounded-xl bg-white/20 hover:bg-white/30 backdrop-blur-md text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
            >
              {addedDeckId === current.id ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Added to Review Deck!</span>
                </>
              ) : (
                <>
                  <Brain className="w-3.5 h-3.5" />
                  <span>Add to Flashcard Deck</span>
                </>
              )}
            </button>

            <button
              onClick={handleSaveToNote}
              className="px-3.5 py-2 rounded-xl bg-black/30 hover:bg-black/40 text-white text-xs font-medium flex items-center gap-1.5 border border-white/20 transition-colors"
            >
              {savedNoteId === current.id ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Saved to Vault!</span>
                </>
              ) : (
                <>
                  <FileText className="w-3.5 h-3.5" />
                  <span>Save to Note</span>
                </>
              )}
            </button>
          </div>

          {/* Prev / Next carousel triggers */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setCurrentIndex(prev => (prev - 1 + inspirations.length) % inspirations.length)}
              className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setCurrentIndex(prev => (prev + 1) % inspirations.length)}
              className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
