'use client';

import React, { useEffect, useState } from 'react';
import { 
  BookOpen, 
  Share2, 
  FileText, 
  Headphones, 
  Command, 
  Upload, 
  HelpCircle, 
  Settings, 
  FolderPlus,
  Download,
  Sparkles,
  Flame,
  Brain,
  Lightbulb
} from 'lucide-react';
import { ActiveView } from '@/types/workspace';

interface RibbonBarProps {
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  onOpenCommandPalette: () => void;
  onOpenImportModal: () => void;
  onOpenSettingsModal: () => void;
  onStartTour: () => void;
  onLoadDemoData: () => void;
  hasBooksOrNotes: boolean;
}

export const RibbonBar: React.FC<RibbonBarProps> = ({
  activeView,
  setActiveView,
  onOpenCommandPalette,
  onOpenImportModal,
  onOpenSettingsModal,
  onStartTour,
  onLoadDemoData,
  hasBooksOrNotes
}) => {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstallable, setIsInstallable] = useState(false);

  useEffect(() => {
    // Web Install API & beforeinstallprompt handler per modern web guidance
    const handleBeforeInstall = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsInstallable(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  const handleInstallClick = async () => {
    if ((navigator as any).install) {
      try {
        await (navigator as any).install();
        setIsInstallable(false);
      } catch (err) {
        console.log('Installation dismissed or aborted', err);
      }
    } else if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstallable(false);
      }
      setDeferredPrompt(null);
    }
  };

  return (
    <aside 
      id="obsidian-ribbon"
      className="w-12 bg-[var(--bg-primary)] border-r border-[var(--border-subtle)] flex flex-col items-center py-3 select-none z-30 shrink-0 justify-between"
      aria-label="Obsidian Ribbon Navigation"
    >
      {/* Top Group */}
      <div className="flex flex-col items-center gap-2">
        {/* App Logo / Crystal Icon */}
        <div 
          className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-600 to-indigo-900 flex items-center justify-center cursor-pointer shadow-md shadow-purple-950/50 hover:scale-105 transition-transform mb-1"
          title="Obsidian Reader"
          onClick={() => setActiveView('library')}
        >
          <span className="text-white font-bold text-xs">◈</span>
        </div>

        {/* Library */}
        <button
          id="tour-ribbon-library"
          onClick={() => setActiveView('library')}
          title="Book Library (Ctrl+1)"
          className={`p-2.5 rounded-md transition-colors ${
            activeView === 'library'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <BookOpen className="w-4 h-4" />
        </button>

        {/* Note Editor */}
        <button
          id="tour-ribbon-notes"
          onClick={() => setActiveView('note-editor')}
          title="Obsidian Markdown Notes (Ctrl+2)"
          className={`p-2.5 rounded-md transition-colors ${
            activeView === 'note-editor'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <FileText className="w-4 h-4" />
        </button>

        {/* Split Reader & Notes Workspace */}
        <button
          id="tour-ribbon-split"
          onClick={() => setActiveView('split-reader-note')}
          title="Split View: Reader + Notes (Ctrl+3)"
          className={`p-2.5 rounded-md transition-colors ${
            activeView === 'split-reader-note'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <div className="w-4 h-4 border border-current rounded flex overflow-hidden">
            <div className="w-1/2 border-r border-current bg-current opacity-30"></div>
          </div>
        </button>

        {/* Knowledge Graph */}
        <button
          id="tour-ribbon-graph"
          onClick={() => setActiveView('graph')}
          title="Interactive Knowledge Graph (Ctrl+G)"
          className={`p-2.5 rounded-md transition-colors ${
            activeView === 'graph'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <Share2 className="w-4 h-4" />
        </button>

        {/* Audiobooks & Synced Transcripts */}
        <button
          id="tour-ribbon-audio"
          onClick={() => setActiveView('audio-transcripts')}
          title="Audiobook & Synced Transcripts"
          className={`p-2.5 rounded-md transition-colors ${
            activeView === 'audio-transcripts'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <Headphones className="w-4 h-4" />
        </button>

        {/* Habit Meter & Streaks */}
        <button
          id="tour-ribbon-habits"
          onClick={() => setActiveView('habits')}
          title="Reading Habit Meter & Streaks"
          className={`p-2.5 rounded-md transition-colors ${
            activeView === 'habits'
              ? 'bg-amber-600 text-white shadow-sm'
              : 'text-[var(--text-muted)] hover:text-amber-400 hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <Flame className="w-4 h-4" />
        </button>

        {/* Spaced Repetition Flashcards */}
        <button
          id="tour-ribbon-flashcards"
          onClick={() => setActiveView('flashcards')}
          title="Spaced Repetition Flashcards (SM-2)"
          className={`p-2.5 rounded-md transition-colors ${
            activeView === 'flashcards'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-[var(--text-muted)] hover:text-indigo-400 hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <Brain className="w-4 h-4" />
        </button>

        {/* Daily Inspirations & Wisdom */}
        <button
          id="tour-ribbon-inspirations"
          onClick={() => setActiveView('inspirations')}
          title="Headway Daily Book Wisdom & Micro-Actions"
          className={`p-2.5 rounded-md transition-colors ${
            activeView === 'inspirations'
              ? 'bg-amber-500 text-white shadow-sm'
              : 'text-[var(--text-muted)] hover:text-amber-300 hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <Lightbulb className="w-4 h-4" />
        </button>

        <div className="w-6 h-px bg-[var(--border-subtle)] my-1" />

        {/* Command Palette */}
        <button
          onClick={onOpenCommandPalette}
          title="Command Palette (Ctrl+P / Ctrl+K)"
          className="p-2.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
        >
          <Command className="w-4 h-4" />
        </button>

        {/* Import Files */}
        <button
          id="tour-ribbon-import"
          onClick={onOpenImportModal}
          title="Import Book, Audio, or Vault Files"
          className="p-2.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
        >
          <Upload className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Group */}
      <div className="flex flex-col items-center gap-2">
        {/* Load Demo Data Toggle (especially when empty or wanting examples) */}
        <button
          onClick={onLoadDemoData}
          title={hasBooksOrNotes ? "Reload Example Demo Books & Vault" : "Load Example Books & Vault"}
          className="p-2.5 rounded-md text-purple-400 hover:text-purple-300 hover:bg-purple-950/40 transition-colors animate-pulse-subtle"
        >
          <Sparkles className="w-4 h-4" />
        </button>

        {/* Guided Tour */}
        <button
          id="tour-ribbon-help"
          onClick={onStartTour}
          title="Interactive Feature Tour"
          className="p-2.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        {/* PWA Install Button (conditional) */}
        {isInstallable && (
          <button
            onClick={handleInstallClick}
            title="Install Obsidian Reader PWA"
            className="p-2.5 rounded-md text-emerald-400 hover:text-emerald-300 hover:bg-emerald-950/40 transition-colors"
          >
            <Download className="w-4 h-4" />
          </button>
        )}

        {/* Settings */}
        <button
          onClick={onOpenSettingsModal}
          title="Settings & Themes"
          className="p-2.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
