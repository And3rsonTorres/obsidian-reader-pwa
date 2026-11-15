'use client';

import React from 'react';
import { Book } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { HardDrive, Wifi, Sparkles, HelpCircle, Headphones, CheckCircle2, Database } from 'lucide-react';
import { formatTime } from '@/lib/parsers/audioParser';

interface StatusBarProps {
  currentBook: Book | null;
  currentNote: VaultNote | null;
  hasFsaConnected: boolean;
  hasTursoConnected?: boolean;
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
  audioState,
  onStartTour,
  onLoadDemoData
}) => {
  // Count words if note is open
  const noteWordCount = currentNote
    ? currentNote.content.trim().split(/\s+/).filter(Boolean).length
    : 0;

  return (
    <footer 
      id="obsidian-status-bar"
      className="h-6 bg-[var(--bg-primary)] border-t border-[var(--border-subtle)] flex items-center justify-between px-3 text-[11px] text-[var(--text-faint)] select-none shrink-0 z-20 font-mono"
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
          <span>Obsidian Reader Vault</span>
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
        {/* Turso E2EE Database Connection */}
        <div 
          className="flex items-center gap-1" 
          title={hasTursoConnected ? "Turso Edge DB synced with AES-GCM-256 client encryption" : "Turso DB not configured"}
        >
          <Database className={`w-3 h-3 ${hasTursoConnected ? 'text-cyan-400' : 'text-[var(--text-faint)]'}`} />
          <span className="hidden md:inline">{hasTursoConnected ? "Turso E2EE" : "Local"}</span>
        </div>

        {/* Vault Connection */}
        <div className="flex items-center gap-1" title={hasFsaConnected ? "Obsidian Vault synced with local disk" : "IndexedDB browser storage active"}>
          <HardDrive className={`w-3 h-3 ${hasFsaConnected ? 'text-emerald-400' : 'text-[var(--text-faint)]'}`} />
          <span className="hidden md:inline">{hasFsaConnected ? "Disk Vault" : "Local Vault"}</span>
        </div>

        {/* Offline PWA Ready */}
        <div className="flex items-center gap-1 text-emerald-400/80" title="100% Offline Ready PWA">
          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
          <span className="hidden lg:inline">Offline Ready</span>
        </div>

        {/* Tour trigger */}
        <button
          onClick={onStartTour}
          className="hover:text-[var(--text-normal)] flex items-center gap-1 transition-colors"
          title="Start Walkthrough Tour"
        >
          <HelpCircle className="w-3 h-3" />
          <span className="hidden sm:inline">Tour</span>
        </button>

        {/* Load demo data shortcut */}
        <button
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
