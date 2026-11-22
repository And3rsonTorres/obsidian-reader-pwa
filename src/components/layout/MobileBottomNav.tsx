'use client';

import React, { useState } from 'react';
import {
  BookOpen,
  FileText,
  Feather,
  Flame,
  Smartphone,
  MoreHorizontal,
  Upload,
  Sparkles,
  Search,
  Settings,
  X,
  HelpCircle,
  Command,
  ExternalLink
} from 'lucide-react';
import { PrimaryHub, ActiveView } from '@/types/workspace';
import { SolisLogo } from '@/components/common/BrandMark';

interface MobileBottomNavProps {
  primaryHub: PrimaryHub;
  setPrimaryHub: (hub: PrimaryHub) => void;
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  writingLevel?: number;
  hasTursoConnected?: boolean;
  onOpenImportModal: () => void;
  onOpenDeviceSync: () => void;
  onOpenAskBook: () => void;
  onOpenSpotlightSearch: () => void;
  onOpenSettingsModal: () => void;
  onOpenCommandPalette: () => void;
  onStartTour: () => void;
  onOpenWriterApp?: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  primaryHub,
  setPrimaryHub,
  activeView,
  setActiveView,
  writingLevel = 1,
  hasTursoConnected = false,
  onOpenImportModal,
  onOpenDeviceSync,
  onOpenAskBook,
  onOpenSpotlightSearch,
  onOpenSettingsModal,
  onOpenCommandPalette,
  onStartTour,
  onOpenWriterApp
}) => {
  const [showMoreSheet, setShowMoreSheet] = useState(false);

  return (
    <>
      {/* Mobile "More Actions" Bottom Sheet */}
      {showMoreSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end md:hidden animate-in fade-in"
          onClick={() => setShowMoreSheet(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More actions"
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-[var(--bg-secondary)] border-t border-[var(--border-subtle)] rounded-t-2xl p-4 safe-bottom space-y-3 shadow-2xl animate-in slide-in-from-bottom"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
              <span className="font-bold text-sm text-[var(--text-normal)]">Lunaris Quick Tools</span>
              <button
                type="button"
                onClick={() => setShowMoreSheet(false)}
                aria-label="Close tools menu"
                className="touch-target p-2 rounded-lg text-[var(--text-muted)] hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {onOpenWriterApp && (
              <button
                type="button"
                onClick={() => { setShowMoreSheet(false); onOpenWriterApp(); }}
                className="touch-target w-full p-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 text-white font-semibold text-xs flex items-center justify-between shadow-sm"
              >
                <span className="flex items-center gap-2.5">
                  <SolisLogo className="w-5 h-5 shrink-0" />
                  <span>Open Solis Writer (Sunlit Atelier)</span>
                </span>
                <ExternalLink className="w-4 h-4 shrink-0" />
              </button>
            )}

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => { setShowMoreSheet(false); onOpenImportModal(); }}
                className="touch-target p-3 rounded-xl bg-[var(--accent)] text-white font-semibold flex items-center gap-2.5 shadow-sm"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Upload Books</span>
              </button>

              <button
                type="button"
                onClick={() => { setShowMoreSheet(false); onOpenDeviceSync(); }}
                className="touch-target p-3 rounded-xl bg-cyan-950/60 border border-cyan-700/50 text-cyan-200 font-semibold flex items-center gap-2.5"
              >
                <Smartphone className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>Device Sync</span>
              </button>

              <button
                type="button"
                onClick={() => { setShowMoreSheet(false); onOpenAskBook(); }}
                className="touch-target p-3 rounded-xl bg-purple-950/50 border border-purple-700/40 text-purple-200 font-medium flex items-center gap-2.5"
              >
                <Sparkles className="w-4 h-4 text-purple-400 shrink-0" />
                <span>Ask this Book</span>
              </button>

              <button
                type="button"
                onClick={() => { setShowMoreSheet(false); onOpenSpotlightSearch(); }}
                className="touch-target p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium flex items-center gap-2.5"
              >
                <Search className="w-4 h-4 text-purple-400 shrink-0" />
                <span>Search Vault</span>
              </button>

              <button
                type="button"
                onClick={() => { setShowMoreSheet(false); onOpenSettingsModal(); }}
                className="touch-target p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium flex items-center gap-2.5"
              >
                <Settings className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                <span>Settings &amp; Turso</span>
              </button>

              <button
                type="button"
                onClick={() => { setShowMoreSheet(false); onOpenCommandPalette(); }}
                className="touch-target p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium flex items-center gap-2.5"
              >
                <Command className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                <span>Commands</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => { setShowMoreSheet(false); onStartTour(); }}
              className="w-full py-2.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] flex items-center justify-center gap-1.5"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Interactive Tour &amp; Help</span>
            </button>
          </div>
        </div>
      )}

      {/* Persistent Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Primary Navigation"
        className="md:hidden bg-[var(--bg-primary)]/95 backdrop-blur-md border-t border-[var(--border-subtle)] px-1 pt-1 safe-bottom grid grid-cols-5 gap-0.5 shrink-0 z-30 select-none"
      >
        <button
          type="button"
          onClick={() => {
            setPrimaryHub('reader');
            if (activeView !== 'reader' && activeView !== 'audio-transcripts') {
              setActiveView('library');
            }
          }}
          className={`touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium transition-colors ${
            primaryHub === 'reader'
              ? 'text-purple-400 bg-purple-950/40'
              : 'text-[var(--text-muted)]'
          }`}
        >
          <BookOpen className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>Reader</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPrimaryHub('vault');
            if (activeView !== 'graph') setActiveView('note-editor');
          }}
          className={`touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium transition-colors ${
            primaryHub === 'vault'
              ? 'text-purple-400 bg-purple-950/40'
              : 'text-[var(--text-muted)]'
          }`}
        >
          <FileText className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>Vault</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPrimaryHub('writing');
            setActiveView('writing-studio');
          }}
          className={`touch-target relative flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium transition-colors ${
            primaryHub === 'writing'
              ? 'text-amber-400 bg-amber-950/40'
              : 'text-[var(--text-muted)]'
          }`}
        >
          <Feather className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>Solis</span>
          <span className="absolute top-1 right-2.5 px-1 rounded bg-amber-500 text-[8px] font-mono font-bold text-black leading-tight">
            {writingLevel}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPrimaryHub('growth');
            if (activeView !== 'flashcards' && activeView !== 'inspirations') {
              setActiveView('habits');
            }
          }}
          className={`touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium transition-colors ${
            primaryHub === 'growth'
              ? 'text-amber-400 bg-amber-950/40'
              : 'text-[var(--text-muted)]'
          }`}
        >
          <Flame className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>Growth</span>
        </button>

        <button
          type="button"
          onClick={() => setShowMoreSheet(true)}
          aria-label="Open more actions"
          className="touch-target relative flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium text-[var(--text-muted)] hover:text-white transition-colors"
        >
          <MoreHorizontal className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>More</span>
          {hasTursoConnected && (
            <span
              className="absolute top-1.5 right-3 w-2 h-2 rounded-full bg-emerald-400"
              aria-hidden="true"
            />
          )}
        </button>
      </nav>
    </>
  );
};
