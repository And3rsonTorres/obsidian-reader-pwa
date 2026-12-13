'use client';

import React from 'react';
import { BookOpen, FileText, Flame } from 'lucide-react';
import { PrimaryHub, ActiveView } from '@/types/workspace';
import { SolisLogo } from '@/components/common/BrandMark';

interface MobileBottomNavProps {
  primaryHub: PrimaryHub;
  setPrimaryHub: (hub: PrimaryHub) => void;
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  onOpenWriterApp?: () => void;
}

/**
 * Calm 4-tab mobile bottom navigation for Lunaris (< md viewports).
 * Mirrors Solis's 4-tab rhythm with zero duplication against the topbar ⋯ menu.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  primaryHub,
  setPrimaryHub,
  activeView,
  setActiveView,
  onOpenWriterApp,
}) => {
  return (
    <nav
      aria-label="Lunaris Mobile Navigation"
      className="md:hidden bg-[var(--bg-secondary)]/95 backdrop-blur-md border-t border-[var(--border-subtle)] px-2 pt-1 safe-bottom grid grid-cols-4 gap-1 shrink-0 z-30 select-none"
    >
      <button
        type="button"
        aria-current={primaryHub === 'reader' ? 'page' : undefined}
        onClick={() => {
          setPrimaryHub('reader');
          if (activeView !== 'reader' && activeView !== 'split-reader-note' && activeView !== 'audio-transcripts') {
            setActiveView('library');
          }
        }}
        className={`touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium transition-colors ${
          primaryHub === 'reader'
            ? 'text-purple-400 bg-purple-950/40 font-semibold'
            : 'text-[var(--text-muted)]'
        }`}
      >
        <BookOpen className="w-5 h-5 mb-0.5" aria-hidden="true" />
        <span>Library</span>
      </button>

      <button
        type="button"
        aria-current={primaryHub === 'vault' ? 'page' : undefined}
        onClick={() => {
          setPrimaryHub('vault');
          if (activeView !== 'highlights') {
            setActiveView('note-editor');
          }
        }}
        className={`touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium transition-colors ${
          primaryHub === 'vault'
            ? 'text-purple-400 bg-purple-950/40 font-semibold'
            : 'text-[var(--text-muted)]'
        }`}
      >
        <FileText className="w-5 h-5 mb-0.5" aria-hidden="true" />
        <span>Vault</span>
      </button>

      <button
        type="button"
        aria-current={primaryHub === 'growth' ? 'page' : undefined}
        onClick={() => {
          setPrimaryHub('growth');
          if (activeView !== 'flashcards' && activeView !== 'inspirations') {
            setActiveView('habits');
          }
        }}
        className={`touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium transition-colors ${
          primaryHub === 'growth'
            ? 'text-amber-400 bg-amber-950/40 font-semibold'
            : 'text-[var(--text-muted)]'
        }`}
      >
        <Flame className="w-5 h-5 mb-0.5" aria-hidden="true" />
        <span>Growth</span>
      </button>

      <button
        type="button"
        onClick={onOpenWriterApp}
        className="touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold text-amber-300 bg-amber-950/30 transition-colors"
      >
        <SolisLogo className="w-5 h-5 mb-0.5" />
        <span>Solis ↗</span>
      </button>
    </nav>
  );
};
