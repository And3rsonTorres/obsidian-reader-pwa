'use client';

import React, { useEffect, useState, useRef } from 'react';
import { 
  BookOpen, 
  FileText, 
  Flame, 
  Feather,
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
import { LunarisLogo, SolisLogo } from '@/components/common/BrandMark';

interface RibbonBarProps {
  primaryHub: PrimaryHub;
  setPrimaryHub: (hub: PrimaryHub) => void;
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  writingLevel?: number;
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
  onOpenWriterApp?: () => void;
}

export const RibbonBar: React.FC<RibbonBarProps> = ({
  primaryHub,
  setPrimaryHub,
  activeView,
  setActiveView,
  writingLevel = 1,
  onOpenSpotlightSearch,
  onOpenCommandPalette,
  onOpenImportModal,
  onOpenSettingsModal,
  onStartTour,
  onLoadDemoData,
  hasBooksOrNotes,
  onClearSlate,
  onOpenDeviceSync,
  onOpenAskBook,
  onOpenWriterApp
}) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const deferredPromptRef = useRef<any>(null);
  const [supportsWebInstall, setSupportsWebInstall] = useState(false);
  const [isInstallable, setIsInstallable] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [installStatus, setInstallStatus] = useState('');

  useEffect(() => {
    // Modern Web Guidance (install-web-app): Detect Navigator.prototype.install first, else beforeinstallprompt
    const hasNativeInstall =
      typeof Navigator !== 'undefined' &&
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      typeof (Navigator.prototype as any).install === 'function';

    if (hasNativeInstall) {
      setSupportsWebInstall(true);
      setIsInstallable(true);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handleBeforeInstall = (e: any) => {
      e.preventDefault();
      deferredPromptRef.current = e;
      if (!hasNativeInstall) {
        setIsInstallable(true);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  const handleInstallClick = async () => {
    if (isInstalling) return;
    // Use aria-disabled instead of disabled so activating the button never drops focus
    setIsInstalling(true);
    try {
      if (supportsWebInstall) {
        // Call directly in click handler to retain transient user activation
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (navigator as any).install();
        setInstallStatus('The app was installed or opened.');
        setIsInstallable(false);
      } else if (deferredPromptRef.current) {
        // Single-use event: clear reference before awaiting userChoice
        const promptEvent = deferredPromptRef.current;
        deferredPromptRef.current = null;
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        setInstallStatus(choice.outcome === 'accepted' ? 'The app was installed.' : 'Installation canceled.');
        if (!deferredPromptRef.current) {
          setIsInstallable(false);
        }
      }
    } catch (err: unknown) {
      const errorName = err instanceof Error ? err.name : '';
      if (errorName === 'AbortError') {
        setInstallStatus('Installation was canceled.');
      } else {
        setInstallStatus('Installation could not start.');
        console.error(err);
      }
    } finally {
      setIsInstalling(false);
    }
  };

  return (
    <aside 
      id="obsidian-ribbon"
      className="hidden md:flex w-12 bg-[var(--bg-primary)] border-r border-[var(--border-subtle)] flex-col items-center py-3 select-none z-30 shrink-0 justify-between"
      aria-label="Obsidian Ribbon Navigation"
    >
      {/* Accessible install status announcement */}
      <span className="sr-only" role="status">{installStatus}</span>

      {/* Top Group: 4 Primary Hubs */}
      <div className="flex flex-col items-center gap-2">
        {/* Lunaris Dark Moon Logo */}
        <button
          type="button"
          className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer shadow-md shadow-purple-950/50 hover:scale-105 transition-transform mb-1"
          title="Lunaris — Dark Moon Reader Home"
          aria-label="Lunaris Home"
          onClick={() => {
            setPrimaryHub('reader');
            setActiveView('library');
          }}
        >
          <LunarisLogo className="w-8 h-8" />
        </button>

        {/* 1. READER HUB (Library, Readers, Split, Audio) */}
        <button
          type="button"
          id="tour-ribbon-reader-hub"
          onClick={() => {
            setPrimaryHub('reader');
            if (activeView !== 'reader' && activeView !== 'split-reader-note' && activeView !== 'audio-transcripts') {
              setActiveView('library');
            }
          }}
          title="Lunaris Reader Hub: Books & Audio (Ctrl+1)"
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
          type="button"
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

        {/* 3. SOLIS WRITING STUDIO HUB (Embedded) */}
        <button
          type="button"
          id="tour-ribbon-writing-hub"
          onClick={() => {
            setPrimaryHub('writing');
            setActiveView('writing-studio');
          }}
          title={`Solis Writing Studio — Lv.${writingLevel} (Ctrl+4)`}
          className={`p-2.5 rounded-md transition-colors relative ${
            primaryHub === 'writing'
              ? 'bg-gradient-to-br from-amber-600 to-rose-600 text-white shadow-sm'
              : 'text-[var(--text-muted)] hover:text-amber-300 hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <Feather className="w-4 h-4" />
          <span
            className="absolute -bottom-0.5 -right-0.5 px-1 rounded bg-amber-500 text-[9px] font-mono font-bold text-black leading-tight"
            aria-hidden="true"
          >
            {writingLevel}
          </span>
          {primaryHub === 'writing' && (
            <span className="absolute -left-1 top-1/2 -translate-y-1/2 w-1 h-3 bg-white rounded-r-full" />
          )}
        </button>

        {/* 4. GROWTH HUB (Unified Habits, SM-2 Flashcards & Daily Wisdom) */}
        <button
          type="button"
          id="tour-ribbon-growth-hub"
          onClick={() => {
            setPrimaryHub('growth');
            if (activeView !== 'flashcards' && activeView !== 'inspirations') {
              setActiveView('habits');
            }
          }}
          title="Growth Hub: Unified Reading & Writing Habits, Flashcards & Wisdom (Ctrl+3)"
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

        {/* Companion Standalone Solis Writer App Launcher */}
        {onOpenWriterApp && (
          <button
            type="button"
            onClick={onOpenWriterApp}
            title="Open Solis — Standalone Sunlit Atelier Writer App (Auto-Synced)"
            aria-label="Open Solis Writer App"
            className="w-8 h-8 rounded-lg flex items-center justify-center hover:scale-105 transition-transform ring-1 ring-amber-500/40 shadow-sm mt-0.5"
          >
            <SolisLogo className="w-7 h-7" />
          </button>
        )}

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
            type="button"
            aria-disabled={isInstalling ? 'true' : undefined}
            onClick={handleInstallClick}
            title="Install Lunaris Reader PWA"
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
