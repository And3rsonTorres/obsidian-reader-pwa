'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  ChevronLeft, 
  ChevronRight, 
  Type, 
  Highlighter, 
  Plus, 
  Bookmark, 
  List, 
  Check, 
  Copy,
  Sparkles,
  Headphones,
  Maximize2,
  Minimize2,
  BookOpen,
  Upload
} from 'lucide-react';
import { Book, BookHighlight } from '@/types/book';
import { ParsedEpub, EpubChapter } from '@/lib/parsers/epubParser';
import { getDemoEpubKafka } from '@/lib/demoData';

interface EpubReaderProps {
  book: Book;
  parsedEpub: ParsedEpub | null;
  highlights: BookHighlight[];
  onAddHighlight: (highlight: Omit<BookHighlight, 'id' | 'createdAt'>) => void;
  onSaveQuoteToNote: (quote: string, chapterTitle: string) => void;
  onUpdateProgress: (progress: number) => void;
  isWhispersyncActive?: boolean;
  onToggleWhispersync?: () => void;
  whispersyncTime?: number;
  isImmersiveMode?: boolean;
  onToggleImmersiveMode?: () => void;
  onReuploadEpub?: (file: File, buffer: ArrayBuffer) => void;
  onOpenAskAi?: (selectedText?: string) => void;
}

export const EpubReader: React.FC<EpubReaderProps> = ({
  book,
  parsedEpub,
  highlights,
  onAddHighlight,
  onSaveQuoteToNote,
  onUpdateProgress,
  isWhispersyncActive,
  onToggleWhispersync,
  whispersyncTime,
  isImmersiveMode = false,
  onToggleImmersiveMode,
  onReuploadEpub,
  onOpenAskAi
}) => {
  const [currentChapterIndex, setCurrentChapterIndex] = useState(0);
  const [fontSize, setFontSize] = useState(18);
  const [fontFamily, setFontFamily] = useState<'serif' | 'sans' | 'mono'>('serif');
  const [lineHeight, setLineHeight] = useState(1.8);
  const [marginWidth, setMarginWidth] = useState<'narrow' | 'medium' | 'wide'>('medium');
  const [showTypographySettings, setShowTypographySettings] = useState(false);
  const [showToc, setShowToc] = useState(false);
  const [selectedText, setSelectedText] = useState('');
  const [selectionPosition, setSelectionPosition] = useState<{ x: number; y: number } | null>(null);

  const contentRef = useRef<HTMLDivElement>(null);

  // Fallback to Kafka demo chapters if demo-epub-1 without custom parsedEpub
  const effectiveEpub: ParsedEpub | null = parsedEpub || (book.id === 'demo-epub-1' ? getDemoEpubKafka() : null);
  const chapters = effectiveEpub?.chapters || [];
  const currentChapter: EpubChapter | undefined = chapters[currentChapterIndex];
  const tocItems = effectiveEpub?.toc || [];

  // Reset chapter index when book changes
  useEffect(() => {
    setCurrentChapterIndex(0);
  }, [book.id]);

  const onUpdateProgressRef = useRef(onUpdateProgress);
  onUpdateProgressRef.current = onUpdateProgress;

  // Update progress based on chapter
  useEffect(() => {
    if (chapters.length > 0) {
      const progress = (currentChapterIndex + 1) / chapters.length;
      onUpdateProgressRef.current(progress);
    }
  }, [currentChapterIndex, chapters.length, book.id]);

  // Handle text selection for highlights & Obsidian quotes
  const handleMouseUp = () => {
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) {
      const text = selection.toString().trim();
      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      setSelectedText(text);
      setSelectionPosition({
        x: rect.left + rect.width / 2,
        y: rect.top - 10
      });
    } else {
      setSelectedText('');
      setSelectionPosition(null);
    }
  };

  const createHighlight = (color: 'purple' | 'yellow' | 'green' | 'blue' | 'red') => {
    if (!selectedText) return;
    onAddHighlight({
      bookId: book.id,
      chapterIndex: currentChapterIndex,
      text: selectedText,
      color,
      tags: [book.title.replace(/\s+/g, '-').toLowerCase()]
    });
    setSelectedText('');
    setSelectionPosition(null);
    window.getSelection()?.removeAllRanges();
  };

  const handleExportQuote = () => {
    if (!selectedText) return;
    onSaveQuoteToNote(selectedText, currentChapter?.title || `Chapter ${currentChapterIndex + 1}`);
    setSelectedText('');
    setSelectionPosition(null);
    window.getSelection()?.removeAllRanges();
  };

  const getContainerMaxWidth = () => {
    switch (marginWidth) {
      case 'narrow': return 'max-w-2xl';
      case 'medium': return 'max-w-3xl';
      case 'wide': return 'max-w-4xl';
    }
  };

  const getFontFamilyClass = () => {
    switch (fontFamily) {
      case 'serif': return 'font-serif';
      case 'sans': return 'font-sans';
      case 'mono': return 'font-mono';
    }
  };

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        if (currentChapterIndex < chapters.length - 1) {
          setCurrentChapterIndex(prev => prev + 1);
          contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (currentChapterIndex > 0) {
          setCurrentChapterIndex(prev => prev - 1);
          contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentChapterIndex, chapters.length]);

  return (
    <div className="flex flex-col h-full bg-[var(--surface-pane)] text-[var(--text-normal)] select-none relative">
      {/* Top Header / Reading Controls */}
      <div className="px-3 sm:px-6 py-2.5 sm:py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 truncate">
          <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40 font-semibold shrink-0">
            EPUB
          </span>
          <span className="font-semibold text-[var(--text-normal)] truncate">{book.title}</span>
          <span className="text-[var(--text-faint)] truncate hidden sm:inline">• {currentChapter?.title || 'Chapter'}</span>
        </div>

        {/* Right tools */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {/* Table of Contents Toggle */}
          <button
            onClick={() => {
              setShowToc(!showToc);
              setShowTypographySettings(false);
            }}
            className={`p-1.5 rounded transition-colors ${
              showToc ? 'bg-[var(--accent)] text-white' : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
            title="Table of Contents"
          >
            <List className="w-4 h-4" />
          </button>

          {/* Whispersync Dual-Track Toggle */}
          {onToggleWhispersync && (
            <button
              onClick={onToggleWhispersync}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                isWhispersyncActive
                  ? 'bg-purple-950/60 text-purple-300 border-purple-500/50 shadow-sm animate-pulse-subtle'
                  : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-normal)]'
              }`}
              title="Toggle Whispersync: synchronized audio narration and text tracking"
            >
              <Headphones className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Whispersync</span>
            </button>
          )}

          {/* Ask AI Companion */}
          {onOpenAskAi && (
            <button
              onClick={() => onOpenAskAi()}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-700/50 text-purple-300 hover:text-white hover:bg-purple-900/60 text-xs font-medium transition-colors"
              title="Ask this Book (AI Companion)"
            >
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              <span className="hidden sm:inline">Ask AI</span>
            </button>
          )}

          {/* Typography Settings Menu */}
          <button
            onClick={() => {
              setShowTypographySettings(!showTypographySettings);
              setShowToc(false);
            }}
            className={`p-1.5 rounded transition-colors ${
              showTypographySettings ? 'bg-[var(--accent)] text-white' : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
            title="Appearance & Typography"
          >
            <Type className="w-4 h-4" />
          </button>

          {/* Zen Read-Only Mode Toggle */}
          {onToggleImmersiveMode && (
            <button
              onClick={onToggleImmersiveMode}
              className={`p-1.5 rounded transition-colors ${
                isImmersiveMode 
                  ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/50' 
                  : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-emerald-400'
              }`}
              title={isImmersiveMode ? "Exit Zen Read-Only Mode (Esc)" : "Enter Zen Read-Only Mode"}
            >
              {isImmersiveMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}

          {/* Chapter counter */}
          <span className="font-mono text-[11px] text-[var(--text-faint)]">
            {currentChapterIndex + 1} / {Math.max(1, chapters.length)}
          </span>
        </div>
      </div>

      {/* Table of Contents Popover Drawer */}
      {showToc && (
        <div className="absolute top-12 right-6 w-80 max-h-96 bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-xl shadow-2xl p-3 z-40 space-y-2 text-xs flex flex-col animate-in fade-in zoom-in-95">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
            <span className="font-bold text-[var(--text-normal)]">Table of Contents</span>
            <span className="text-[10px] text-[var(--text-faint)]">{chapters.length} Chapters</span>
          </div>
          <div className="overflow-y-auto space-y-1 flex-1 pr-1">
            {chapters.length > 0 ? (
              chapters.map((ch, idx) => (
                <button
                  key={ch.id || idx}
                  onClick={() => {
                    setCurrentChapterIndex(idx);
                    setShowToc(false);
                    contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors flex items-center justify-between ${
                    idx === currentChapterIndex 
                      ? 'bg-[var(--accent)] text-white font-semibold' 
                      : 'text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
                  }`}
                >
                  <span className="truncate pr-2">{ch.title || `Chapter ${idx + 1}`}</span>
                  <span className="text-[10px] opacity-70 font-mono">#{idx + 1}</span>
                </button>
              ))
            ) : (
              <p className="py-4 text-center text-xs text-[var(--text-muted)]">No chapters indexed.</p>
            )}
          </div>
        </div>
      )}

      {/* Typography Drawer Dropdown */}
      {showTypographySettings && (
        <div className="absolute top-12 right-6 w-72 bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-xl shadow-xl p-4 z-40 space-y-3 text-xs animate-in fade-in zoom-in-95">
          <div className="font-semibold text-[var(--text-normal)] pb-1 border-b border-[var(--border-subtle)]">
            Reading Settings
          </div>

          {/* Font Size */}
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Font Size</span>
            <div className="flex items-center gap-2">
              <button 
                onClick={() => setFontSize(prev => Math.max(12, prev - 2))}
                className="w-7 h-7 rounded bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] flex items-center justify-center text-xs font-mono"
              >
                -
              </button>
              <span className="font-mono text-xs w-6 text-center">{fontSize}</span>
              <button 
                onClick={() => setFontSize(prev => Math.min(28, prev + 2))}
                className="w-7 h-7 rounded bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] flex items-center justify-center text-xs font-mono"
              >
                +
              </button>
            </div>
          </div>

          {/* Font Family */}
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Font</span>
            <div className="flex rounded bg-[var(--bg-tertiary)] p-0.5">
              {(['serif', 'sans', 'mono'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setFontFamily(f)}
                  className={`px-2 py-0.5 rounded capitalize ${fontFamily === f ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'}`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {/* Margins */}
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Margins</span>
            <div className="flex rounded bg-[var(--bg-tertiary)] p-0.5">
              {(['narrow', 'medium', 'wide'] as const).map(m => (
                <button
                  key={m}
                  onClick={() => setMarginWidth(m)}
                  className={`px-2 py-0.5 rounded capitalize ${marginWidth === m ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'}`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Floating Selection Tooltip for Highlight / Quote */}
      {selectionPosition && selectedText && (
        <div 
          className="fixed transform -translate-x-1/2 -translate-y-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-lg shadow-xl p-1.5 flex items-center gap-1.5 z-50 animate-in fade-in zoom-in-95"
          style={{ left: `${selectionPosition.x}px`, top: `${selectionPosition.y}px` }}
        >
          {/* Highlight colors */}
          <button 
            onClick={() => createHighlight('purple')}
            title="Highlight Purple"
            className="w-5 h-5 rounded-full bg-purple-500 hover:scale-110 transition-transform"
          />
          <button 
            onClick={() => createHighlight('yellow')}
            title="Highlight Yellow"
            className="w-5 h-5 rounded-full bg-amber-400 hover:scale-110 transition-transform"
          />
          <button 
            onClick={() => createHighlight('green')}
            title="Highlight Green"
            className="w-5 h-5 rounded-full bg-emerald-500 hover:scale-110 transition-transform"
          />
          <div className="w-px h-4 bg-[var(--border-subtle)] mx-1" />
          {/* Ask AI */}
          {onOpenAskAi && (
            <button
              onClick={() => onOpenAskAi(selectedText)}
              className="flex items-center gap-1 px-2 py-1 rounded bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium"
              title="Ask AI about this passage"
            >
              <Sparkles className="w-3 h-3 text-purple-200" />
              <span>Ask AI</span>
            </button>
          )}
          {/* Export to note */}
          <button
            onClick={handleExportQuote}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[var(--accent)] hover:opacity-90 text-white text-xs font-medium"
            title="Copy as Obsidian Quote into Note"
          >
            <Plus className="w-3 h-3" />
            <span>Quote to Note</span>
          </button>
        </div>
      )}

      {/* Main Chapter Content Scroll Area */}
      <div 
        ref={contentRef}
        onMouseUp={handleMouseUp}
        className="flex-1 overflow-y-auto px-6 py-12 flex justify-center bg-[var(--surface-pane)]"
      >
        <div 
          className={`w-full ${getContainerMaxWidth()} select-text ${getFontFamilyClass()} transition-all`}
          style={{ fontSize: `${fontSize}px`, lineHeight }}
        >
          {currentChapter ? (
            <div>
              <h2 className="text-2xl font-bold mb-8 pb-3 border-b border-[var(--border-subtle)] text-[var(--text-normal)] font-sans">
                {currentChapter.title}
              </h2>
              <div 
                className="prose-reader text-[var(--text-normal)] space-y-4 leading-relaxed"
                dangerouslySetInnerHTML={{ __html: currentChapter.htmlContent }}
              />
            </div>
          ) : (
            <div className="py-20 text-center text-[var(--text-muted)] font-sans space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-950/60 border border-emerald-800/40 text-emerald-400 flex items-center justify-center mx-auto shadow-inner">
                <BookOpen className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-semibold text-[var(--text-normal)]">EPUB Content Not Cached</p>
                <p className="text-xs text-[var(--text-muted)]">Please re-attach your EPUB file to restore its chapters for offline reading.</p>
              </div>
              {onReuploadEpub && (
                <div className="pt-2">
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs cursor-pointer shadow-lg shadow-emerald-900/30 transition-all">
                    <Upload className="w-4 h-4" />
                    <span>Re-attach EPUB File</span>
                    <input
                      type="file"
                      accept=".epub,application/epub+zip"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const buffer = await file.arrayBuffer();
                          onReuploadEpub(file, buffer);
                        }
                      }}
                    />
                  </label>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Chapter Pagination Bar */}
      <div className="px-6 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between text-xs shrink-0">
        <button
          onClick={() => {
            if (currentChapterIndex > 0) {
              setCurrentChapterIndex(prev => prev - 1);
              contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
          disabled={currentChapterIndex === 0}
          className="flex items-center gap-1 px-3 py-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none hover:bg-[var(--bg-tertiary)] transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Previous Chapter</span>
        </button>

        <div className="w-48 bg-[var(--bg-primary)] h-1 rounded-full overflow-hidden hidden sm:block">
          <div 
            className="bg-[var(--accent)] h-full transition-all"
            style={{ width: `${((currentChapterIndex + 1) / Math.max(1, chapters.length)) * 100}%` }}
          />
        </div>

        <button
          onClick={() => {
            if (currentChapterIndex < chapters.length - 1) {
              setCurrentChapterIndex(prev => prev + 1);
              contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
          disabled={currentChapterIndex >= chapters.length - 1}
          className="flex items-center gap-1 px-3 py-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none hover:bg-[var(--bg-tertiary)] transition-colors"
        >
          <span>Next Chapter</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
