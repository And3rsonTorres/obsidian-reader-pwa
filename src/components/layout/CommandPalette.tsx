'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  Search, 
  BookOpen, 
  FileText, 
  Headphones, 
  Sparkles, 
  Settings, 
  Upload, 
  HelpCircle,
  HardDrive,
  Flame,
  Feather,
  Brain,
  Lightbulb,
  Maximize2,
  Trash2,
  Smartphone
} from 'lucide-react';
import { Book } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { ActiveView } from '@/types/workspace';

interface CommandItem {
  id: string;
  title: string;
  category: 'Commands' | 'Books' | 'Notes';
  icon: React.ReactNode;
  action: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  books: Book[];
  notes: VaultNote[];
  setActiveView: (view: ActiveView) => void;
  onSelectBook: (book: Book) => void;
  onSelectNote: (note: VaultNote) => void;
  onOpenImportModal: () => void;
  onOpenSettingsModal: () => void;
  onStartTour: () => void;
  onLoadDemoData: () => void;
  onConnectLocalFolder: () => void;
  onOpenSpotlightSearch?: () => void;
  onToggleImmersiveReading?: () => void;
  onClearSlate?: () => void;
  onOpenDeviceSync?: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  books,
  notes,
  setActiveView,
  onSelectBook,
  onSelectNote,
  onOpenImportModal,
  onOpenSettingsModal,
  onStartTour,
  onLoadDemoData,
  onConnectLocalFolder,
  onOpenSpotlightSearch,
  onToggleImmersiveReading,
  onClearSlate,
  onOpenDeviceSync
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Define static commands
  const staticCommands: CommandItem[] = [
    {
      id: 'cmd-writing-studio',
      title: 'Open Atelier Writing Studio: Quests, Oracle, RPG Levels & Rater (Ctrl+4)',
      category: 'Commands',
      icon: <Feather className="w-4 h-4 text-amber-400" />,
      action: () => { setActiveView('writing-studio'); onClose(); }
    },
    {
      id: 'cmd-device-sync',
      title: 'Device Sync: Pair with Code & Access Books on Other Devices',
      category: 'Commands',
      icon: <Smartphone className="w-4 h-4 text-cyan-400" />,
      action: () => { onClose(); if (onOpenDeviceSync) onOpenDeviceSync(); }
    },
    {
      id: 'cmd-upload-content',
      title: 'Upload Content: Add Books, Audio, or Notes (.epub, .pdf, .mp3, .cbz, .md)',
      category: 'Commands',
      icon: <Upload className="w-4 h-4 text-purple-400" />,
      action: () => { onClose(); onOpenImportModal(); }
    },
    {
      id: 'cmd-zen-immersive',
      title: 'Toggle Zen Read-Only Mode (Distraction-Free, No Split Screen)',
      category: 'Commands',
      icon: <Maximize2 className="w-4 h-4 text-emerald-400" />,
      action: () => { onClose(); if (onToggleImmersiveReading) onToggleImmersiveReading(); }
    },
    {
      id: 'cmd-clear-slate',
      title: 'Clear Slate: Reset to Empty Vault (Remove Demo Content)',
      category: 'Commands',
      icon: <Trash2 className="w-4 h-4 text-rose-400" />,
      action: () => { onClose(); if (onClearSlate) onClearSlate(); }
    },
    {
      id: 'cmd-spotlight',
      title: 'Global Spotlight Full-Text Search (Ctrl+Shift+F)',
      category: 'Commands',
      icon: <Search className="w-4 h-4 text-purple-400" />,
      action: () => { onClose(); if (onOpenSpotlightSearch) onOpenSpotlightSearch(); }
    },
    {
      id: 'cmd-split',
      title: 'Toggle Split View: Reader + Notes',
      category: 'Commands',
      icon: <FileText className="w-4 h-4 text-sky-400" />,
      action: () => { setActiveView('split-reader-note'); onClose(); }
    },
    {
      id: 'cmd-audio',
      title: 'Open Audiobook & Synced Transcripts',
      category: 'Commands',
      icon: <Headphones className="w-4 h-4 text-amber-400" />,
      action: () => { setActiveView('audio-transcripts'); onClose(); }
    },
    {
      id: 'cmd-library',
      title: 'Open Book Library',
      category: 'Commands',
      icon: <BookOpen className="w-4 h-4 text-emerald-400" />,
      action: () => { setActiveView('library'); onClose(); }
    },
    {
      id: 'cmd-habits',
      title: 'Open Unified Reading & Writing Habit Meter',
      category: 'Commands',
      icon: <Flame className="w-4 h-4 text-amber-400" />,
      action: () => { setActiveView('habits'); onClose(); }
    },
    {
      id: 'cmd-flashcards',
      title: 'Open Spaced Repetition Flashcards (SM-2)',
      category: 'Commands',
      icon: <Brain className="w-4 h-4 text-indigo-400" />,
      action: () => { setActiveView('flashcards'); onClose(); }
    },
    {
      id: 'cmd-inspirations',
      title: 'Open Headway Daily Wisdom & Micro-Actions',
      category: 'Commands',
      icon: <Lightbulb className="w-4 h-4 text-amber-300" />,
      action: () => { setActiveView('inspirations'); onClose(); }
    },
    {
      id: 'cmd-import',
      title: 'Import Files (PDF, EPUB, Audio, CBZ, Markdown)',
      category: 'Commands',
      icon: <Upload className="w-4 h-4 text-purple-400" />,
      action: () => { onClose(); onOpenImportModal(); }
    },
    {
      id: 'cmd-fsa',
      title: 'Link Local Folder / Obsidian Vault on Disk',
      category: 'Commands',
      icon: <HardDrive className="w-4 h-4 text-emerald-400" />,
      action: () => { onClose(); onConnectLocalFolder(); }
    },
    {
      id: 'cmd-demo',
      title: 'Load Interactive Demo Vault & Sample Books',
      category: 'Commands',
      icon: <Sparkles className="w-4 h-4 text-pink-400" />,
      action: () => { onClose(); onLoadDemoData(); }
    },
    {
      id: 'cmd-tour',
      title: 'Start Interactive Feature Tour',
      category: 'Commands',
      icon: <HelpCircle className="w-4 h-4 text-yellow-400" />,
      action: () => { onClose(); onStartTour(); }
    },
    {
      id: 'cmd-highlights-hub',
      title: 'Open Commonplace Highlights Hub (Vault)',
      category: 'Commands',
      icon: <BookOpen className="w-4 h-4 text-amber-400" />,
      action: () => { setActiveView('highlights'); onClose(); }
    },
    {
      id: 'cmd-wisdom-hub',
      title: 'Open AI Daily Book Wisdom (Growth)',
      category: 'Commands',
      icon: <Sparkles className="w-4 h-4 text-purple-400" />,
      action: () => { setActiveView('inspirations'); onClose(); }
    },
    {
      id: 'cmd-settings',
      title: 'Open Settings & Theme Preferences',
      category: 'Commands',
      icon: <Settings className="w-4 h-4 text-slate-400" />,
      action: () => { onClose(); onOpenSettingsModal(); }
    }
  ];

  // Dynamic books
  const bookCommands: CommandItem[] = books.map(book => ({
    id: `book-${book.id}`,
    title: `Book: ${book.title} (${book.format.toUpperCase()})`,
    category: 'Books',
    icon: <BookOpen className="w-4 h-4 text-sky-400" />,
    action: () => { onSelectBook(book); onClose(); }
  }));

  // Dynamic notes
  const noteCommands: CommandItem[] = notes.map(note => ({
    id: `note-${note.id}`,
    title: `Note: ${note.title}`,
    category: 'Notes',
    icon: <FileText className="w-4 h-4 text-purple-400" />,
    action: () => { onSelectNote(note); onClose(); }
  }));

  const allItems = [...staticCommands, ...bookCommands, ...noteCommands];

  const filteredItems = allItems.filter(item =>
    item.title.toLowerCase().includes(query.toLowerCase())
  );

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(prev => (prev + 1) % Math.max(1, filteredItems.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(prev => (prev - 1 + filteredItems.length) % Math.max(1, filteredItems.length));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filteredItems[selectedIndex]) {
          filteredItems[selectedIndex].action();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filteredItems, selectedIndex, onClose]);

  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-start justify-center pt-24 z-50 p-4"
      onClick={onClose}
    >
      <div 
        role="dialog"
        aria-modal="true"
        aria-label="Obsidian Command Palette"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-[var(--surface-pane)] border border-[var(--border-subtle)] rounded-xl shadow-2xl shadow-black/80 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Input Bar */}
        <div className="flex items-center px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
          <Search className="w-4 h-4 text-purple-400 mr-3 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Type a command, book, or note name..."
            className="w-full bg-transparent text-[var(--text-normal)] placeholder-[var(--text-faint)] text-sm focus:outline-none"
          />
          <kbd className="text-[10px] bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-faint)] px-1.5 py-0.5 rounded font-mono">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filteredItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-faint)]">
              No matching commands or files.
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={item.id}
                  onClick={() => item.action()}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer text-xs transition-colors ${
                    isSelected
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
                  }`}
                >
                  <div className="flex items-center gap-3 truncate">
                    <span className={isSelected ? 'text-white' : ''}>{item.icon}</span>
                    <span className="truncate font-medium">{item.title}</span>
                  </div>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                    isSelected ? 'bg-purple-900/40 text-purple-200' : 'bg-[var(--bg-primary)] text-[var(--text-faint)]'
                  }`}>
                    {item.category}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
