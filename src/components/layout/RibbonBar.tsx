'use client';

import React, { useEffect, useState } from 'react';
import { 
  BookOpen, 
  FileText, 
  Flame, 
  Search, 
  Command, 
  Upload, 
  HelpCircle,
  Settings,
  Download,
  Sparkles,
  Trash2,
  Smartphone
} from 'lucide-react';
import { PrimaryHub, ActiveView } from '@/types/workspace';

interface RibbonBarProps {
  primaryHub: PrimaryHub;
  setPrimaryHub: (hub: PrimaryHub) => void;
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  onOpenSpotlightSearch: () => void;
  onOpenCommandPalette: () => void;
  onOpenImportModal: () => void;
  onOpenSettingsModal: () => void;
  onStartTour: () => void;
  onLoadDemoData: () => void;
  hasBooksOrNotes: boolean;
  onClearSlate?: () => void;
  onOpenDeviceSync?: () => void;
  onOpenAskBook?: () => void;
}

export const RibbonBar: React.FC<RibbonBarProps> = ({
  primaryHub,
  setPrimaryHub,
  activeView,
  setActiveView,
  onOpenSpotlightSearch,
  onOpenCommandPalette,
  onOpenImportModal,
  onOpenSettingsModal,
  onStartTour,
  onLoadDemoData,
  hasBooksOrNotes,
  onClearSlate,
  onOpenDeviceSync,
  onOpenAskBook
}) => {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstallable, setIsInstallable] = useState(false);

  useEffect(() => {
    // Modern Web Guidance: Listen for beforeinstallprompt without intrusive banner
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
      {/* Top Group: 3 Primary Hubs */}
      <div className="flex flex-col items-center gap-2">
        {/* App Logo / Crystal Icon */}
        <div 
          className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-600 to-indigo-900 flex items-center justify-center cursor-pointer shadow-md shadow-purple-950/50 hover:scale-105 transition-transform mb-1"
          title="Obsidian Reader: Home"
          onClick={() => {
            setPrimaryHub('reader');
            setActiveView('library');
          }}
        >
          <span className="text-white font-bold text-xs">◈</span>
        </div>

        {/* 1. READER HUB (Library, Readers, Split, Audio) */}
        <button
          id="tour-ribbon-reader-hub"
          onClick={() => {
            setPrimaryHub('reader');
            if (activeView !== 'reader' && activeView !== 'split-reader-note' && activeView !== 'audio-transcripts') {
              setActiveView('library');
            }
          }}
          title="Reader Hub: Books & Audio (Ctrl+1)"
          className={`p-2.5 rounded-md transition-colors relative ${
            primaryHub === 'reader'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          {primaryHub === 'reader' && (
            <span className="absolute -left-1 top-1/2 -translate-y-1/2 w-1 h-3 bg-white rounded-r-full" />
          )}
        </button>

        {/* 2. VAULT HUB (Markdown Notes & Knowledge Graph) */}
        <button
          id="tour-ribbon-vault-hub"
          onClick={() => {
            setPrimaryHub('vault');
            if (activeView !== 'graph') {
              setActiveView('note-editor');
            }
          }}
          title="Knowledge Vault Hub: Notes & Graph (Ctrl+2)"
          className={`p-2.5 rounded-md transition-colors relative ${
            primaryHub === 'vault'
              ? 'bg-purple-600 text-white shadow-sm'
              : 'text-[var(--text-muted)] hover:text-purple-300 hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <FileText className="w-4 h-4" />
          {primaryHub === 'vault' && (
            <span className="absolute -left-1 top-1/2 -translate-y-1/2 w-1 h-3 bg-white rounded-r-full" />
          )}
        </button>

        {/* 3. GROWTH HUB (Habit Streaks, SM-2 Flashcards & Daily Wisdom) */}
        <button
          id="tour-ribbon-growth-hub"
          onClick={() => {
            setPrimaryHub('growth');
            if (activeView !== 'flashcards' && activeView !== 'inspirations') {
              setActiveView('habits');
            }
          }}
          title="Growth Hub: Habits, Flashcards & Wisdom (Ctrl+3)"
          className={`p-2.5 rounded-md transition-colors relative ${
            primaryHub === 'growth'
              ? 'bg-amber-600 text-white shadow-sm'
              : 'text-[var(--text-muted)] hover:text-amber-400 hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <Flame className="w-4 h-4" />
          {primaryHub === 'growth' && (
            <span className="absolute -left-1 top-1/2 -translate-y-1/2 w-1 h-3 bg-white rounded-r-full" />
          )}
        </button>

        <div className="w-6 h-px bg-[var(--border-subtle)] my-1" />

        {/* Ask this Book (AI Companion) */}
        {onOpenAskBook && (
          <button
            onClick={onOpenAskBook}
            title="Ask this Book (AI Assistant & Knowledge Synthesis)"
            className="p-2.5 rounded-md text-[var(--text-muted)] hover:text-purple-300 hover:bg-purple-950/40 transition-colors"
          >
            <Sparkles className="w-4 h-4 text-purple-400" />
          </button>
        )}

        {/* Global Spotlight Full-Text Search */}
        <button
          onClick={onOpenSpotlightSearch}
          title="Global Spotlight Search across all Books, Notes & Flashcards (Ctrl+Shift+F)"
          className="p-2.5 rounded-md text-[var(--text-muted)] hover:text-purple-300 hover:bg-[var(--bg-tertiary)] transition-colors"
        >
          <Search className="w-4 h-4" />
        </button>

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

      {/* Bottom Group: Utilities */}
      <div className="flex flex-col items-center gap-2">
        {/* Load Demo Data Toggle */}
        <button
          onClick={onLoadDemoData}
          title={hasBooksOrNotes ? "Reload Example Demo Books & Vault" : "Load Example Books & Vault"}
          className="p-2.5 rounded-md text-purple-400 hover:text-purple-300 hover:bg-purple-950/40 transition-colors"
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

        {/* Clear Slate Button */}
        {hasBooksOrNotes && onClearSlate && (
          <button
            onClick={onClearSlate}
            title="Clear Slate (Reset to empty vault)"
            className="p-2.5 rounded-md text-[var(--text-faint)] hover:text-rose-400 hover:bg-rose-950/40 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}

        {/* Device Sync Pairing */}
        {onOpenDeviceSync && (
          <button
            onClick={onOpenDeviceSync}
            title="Cross-Device Vault Sync (Pair with Code)"
            className="p-2.5 rounded-md text-cyan-400 hover:text-cyan-300 hover:bg-cyan-950/40 transition-colors"
          >
            <Smartphone className="w-4 h-4" />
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
