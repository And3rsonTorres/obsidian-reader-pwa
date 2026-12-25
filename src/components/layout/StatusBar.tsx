'use client';

import React, { useEffect, useState } from 'react';
import { Book } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { HardDrive, Sparkles, HelpCircle, Headphones, CheckCircle2, Database, Feather, Clock } from 'lucide-react';
import { formatTime } from '@/lib/parsers/audioParser';
import { createInitialTemporalContext, getTemporalContext } from '@/lib/modernWeb';

interface StatusBarProps {
  currentBook: Book | null;
  currentNote: VaultNote | null;
  hasFsaConnected: boolean;
  hasTursoConnected?: boolean;
  writingLevel?: number;
  writingRank?: string;
  writingXp?: number;
  onOpenWritingStudio?: () => void;
  audioState?: {
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    bookTitle: string;
  };
  onStartTour: () => void;
  onLoadDemoData: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  currentBook,
  currentNote,
  hasFsaConnected,
  hasTursoConnected,
  writingLevel = 1,
  writingRank = 'Novice Scribe',
  writingXp = 0,
  onOpenWritingStudio,
  audioState,
  onStartTour,
  onLoadDemoData
}) => {
  const [clock, setClock] = useState(() => createInitialTemporalContext());

  useEffect(() => {
    setClock(getTemporalContext());
    const t = setInterval(() => setClock(getTemporalContext()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Count words if note is open
  const noteWordCount = currentNote
    ? currentNote.content.trim().split(/\s+/).filter(Boolean).length
    : 0;

  return (
    <footer 
      id="obsidian-status-bar"
      className="hidden md:flex h-6 bg-[var(--bg-primary)] border-t border-[var(--border-subtle)] items-center justify-between px-3 text-[11px] text-[var(--text-faint)] select-none shrink-0 z-20 font-mono"
    >
      {/* Left items */}
      <div className="flex items-center gap-3 truncate">
        {currentBook ? (
          <div className="flex items-center gap-2 truncate">
            <span className="text-[var(--text-normal)] font-medium truncate max-w-[200px]">
              {currentBook.title}
            </span>
            <span className="text-[var(--accent)]">
              {Math.round((currentBook.progress || 0) * 100)}%
            </span>
            {currentBook.currentPage && currentBook.totalPages && (
              <span>• Page {currentBook.currentPage} of {currentBook.totalPages}</span>
            )}
          </div>
        ) : currentNote ? (
          <div className="flex items-center gap-2 truncate">
            <span className="text-[var(--text-normal)] font-medium truncate">{currentNote.title}</span>
            <span>• {noteWordCount} words</span>
            <span>• {currentNote.tags.length} tags</span>
          </div>
        ) : (
          <span>Lunaris • Dark Moon &amp; Solis Vault</span>
        )}
      </div>

      {/* Center audio indicator if playing */}
      {audioState && (
        <div className="hidden sm:flex items-center gap-2 text-purple-400">
          <Headphones className="w-3 h-3 animate-pulse" />
          <span className="truncate max-w-[150px]">{audioState.bookTitle}:</span>
          <span>{formatTime(audioState.currentTime)}</span>
        </div>
      )}

      {/* Right items */}
      <div className="flex items-center gap-3">
        {/* Solis Writing Level Pill */}
        {onOpenWritingStudio && (
          <button
            type="button"
            onClick={onOpenWritingStudio}
            className="flex items-center gap-1 text-amber-400 hover:text-amber-300 transition-colors"
            title={`Solis Writing Studio — Lv.${writingLevel} ${writingRank} (${writingXp} XP)`}
          >
            <Feather className="w-3 h-3" />
            <span>Lv.{writingLevel}</span>
            <span className="hidden xl:inline text-[var(--text-muted)]">({writingXp} XP)</span>
          </button>
        )}

        {/* Live Temporal Local Clock & Date */}
        <div
          className="hidden sm:flex items-center gap-1 text-[var(--text-muted)]"
          title={`Local Time Zone: ${clock.timeZone} • Daily quests reset in ${clock.timeUntilResetLabel}`}
        >
          <Clock className="w-3 h-3 text-purple-400" />
          <time dateTime={clock.todayIso}>
            {clock.formattedDate} • {clock.formattedTime}
          </time>
        </div>

        {/* Turso E2EE Database Connection */}
        <div 
          className="flex items-center gap-1" 
          title={hasTursoConnected ? "Turso Edge DB synced with AES-GCM-256 client encryption" : "Turso DB not configured"}
        >
          <Database className={`w-3 h-3 ${hasTursoConnected ? 'text-cyan-400' : 'text-[var(--text-faint)]'}`} />
          <span className="hidden lg:inline">{hasTursoConnected ? "Turso E2EE" : "Local"}</span>
        </div>

        {/* Vault Connection */}
        <div className="flex items-center gap-1" title={hasFsaConnected ? "Messy Vault synced with local Markdown folder" : "IndexedDB browser storage active"}>
          <HardDrive className={`w-3 h-3 ${hasFsaConnected ? 'text-emerald-400' : 'text-[var(--text-faint)]'}`} />
          <span className="hidden xl:inline">{hasFsaConnected ? "Disk Vault" : "Local Vault"}</span>
        </div>

        {/* Offline PWA Ready */}
        <div className="flex items-center gap-1 text-emerald-400/80" title="100% Offline Ready PWA">
          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
          <span className="hidden xl:inline">Offline</span>
        </div>

        {/* Tour trigger */}
        <button
          type="button"
          onClick={onStartTour}
          className="hover:text-[var(--text-normal)] flex items-center gap-1 transition-colors"
          title="Start Walkthrough Tour"
        >
          <HelpCircle className="w-3 h-3" />
          <span className="hidden sm:inline">Tour</span>
        </button>

        {/* Load demo data shortcut */}
        <button
          type="button"
          onClick={onLoadDemoData}
          className="hover:text-purple-300 text-purple-400/90 flex items-center gap-1 transition-colors"
          title="Load Sample Books & Demo Vault"
        >
          <Sparkles className="w-3 h-3" />
          <span className="hidden sm:inline">Examples</span>
        </button>
      </div>
    </footer>
  );
};
