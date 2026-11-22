'use client';

import React, { useState, useEffect } from 'react';
import { 
  ChevronLeft, 
  ChevronRight, 
  Maximize, 
  Maximize2,
  Minimize2,
  Columns, 
  Square, 
  ZoomIn, 
  ZoomOut,
  ImageIcon
} from 'lucide-react';
import { Book } from '@/types/book';
import { ComicBook } from '@/lib/parsers/comicParser';

interface ComicReaderProps {
  book: Book;
  comicData: ComicBook | null;
  onUpdateProgress: (progress: number, page: number) => void;
  isImmersiveMode?: boolean;
  onToggleImmersiveMode?: () => void;
}

export const ComicReader: React.FC<ComicReaderProps> = ({
  book,
  comicData,
  onUpdateProgress,
  isImmersiveMode = false,
  onToggleImmersiveMode
}) => {
  const [currentPage, setCurrentPage] = useState(book.currentPage || 1);
  const [totalPages, setTotalPages] = useState(comicData?.totalPages || book.totalPages || 24);
  const [isDoublePage, setIsDoublePage] = useState(false);
  const [zoom] = useState(1.0);
  const [focusHudVisible, setFocusHudVisible] = useState(false);

  useEffect(() => {
    if (!isImmersiveMode) {
      setFocusHudVisible(false);
    } else {
      setFocusHudVisible(true);
      const t = setTimeout(() => setFocusHudVisible(false), 3500);
      return () => clearTimeout(t);
    }
  }, [isImmersiveMode]);

  useEffect(() => {
    onUpdateProgress(currentPage / totalPages, currentPage);
  }, [currentPage, totalPages, onUpdateProgress]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        const step = isDoublePage ? 2 : 1;
        setCurrentPage(p => Math.min(totalPages, p + step));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        const step = isDoublePage ? 2 : 1;
        setCurrentPage(p => Math.max(1, p - step));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDoublePage, totalPages]);

  const currentPageData = comicData?.pages.find(p => p.pageNumber === currentPage);
  const nextPageData = isDoublePage ? comicData?.pages.find(p => p.pageNumber === currentPage + 1) : null;

  return (
    <div className="flex flex-col h-full bg-[#0a0a0f] text-[var(--text-normal)] select-none relative overflow-hidden">
      {/* Top Header (inline normally, translucent HUD when tapped in Focus Mode) */}
      {(!isImmersiveMode || focusHudVisible) && (
        <div
          className={`px-4 sm:px-6 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/95 backdrop-blur-md flex items-center justify-between text-xs ${
            isImmersiveMode ? 'absolute top-0 inset-x-0 safe-top z-30 shadow-xl' : 'shrink-0'
          }`}
        >
          <div className="flex items-center gap-2 truncate">
            <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-cyan-950/60 text-cyan-400 border border-cyan-800/40">
              COMIC / CBZ
            </span>
            <span className="font-semibold text-[var(--text-normal)] truncate">{book.title}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsDoublePage(!isDoublePage)}
              className={`p-1.5 rounded transition-colors ${
                isDoublePage ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]'
              }`}
              title={isDoublePage ? 'Switch to Single Page' : 'Switch to Double Page Spread'}
            >
              {isDoublePage ? <Columns className="w-4 h-4" /> : <Square className="w-4 h-4" />}
            </button>

            {onToggleImmersiveMode && (
              <button
                type="button"
                onClick={onToggleImmersiveMode}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg transition-colors ${
                  isImmersiveMode
                    ? 'bg-emerald-600 text-white'
                    : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-cyan-400'
                }`}
                title={isImmersiveMode ? 'Exit Focus Mode (Esc)' : 'Enter Full-Bleed Focus Mode'}
              >
                {isImmersiveMode ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Exit</span>
                  </>
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            )}

            <span className="font-mono text-[11px] text-[var(--text-faint)]">
              {currentPage}
              {isDoublePage && currentPage + 1 <= totalPages ? `-${currentPage + 1}` : ''} / {totalPages}
            </span>
          </div>
        </div>
      )}

      {/* Main Comic Page Viewer */}
      <div
        onClick={() => {
          if (isImmersiveMode) setFocusHudVisible(v => !v);
        }}
        className="flex-1 overflow-auto flex items-center justify-center p-4"
      >
        {currentPageData ? (
          <div className="flex items-center justify-center gap-2 max-h-full">
            <img
              src={currentPageData.blobUrl}
              alt={`Page ${currentPage}`}
              className="max-h-[85vh] object-contain shadow-2xl rounded border border-purple-950/40"
              style={{ transform: `scale(${zoom})` }}
            />
            {nextPageData && (
              <img
                src={nextPageData.blobUrl}
                alt={`Page ${currentPage + 1}`}
                className="max-h-[85vh] object-contain shadow-2xl rounded border border-purple-950/40"
                style={{ transform: `scale(${zoom})` }}
              />
            )}
          </div>
        ) : (
          /* High-Definition Stylized Manga Placeholder Canvas */
          <div className="w-full max-w-xl aspect-[2/3] rounded-xl bg-gradient-to-b from-slate-900 to-indigo-950/70 border border-cyan-500/30 flex flex-col items-center justify-center p-8 text-center shadow-2xl relative overflow-hidden">
            <div className="text-4xl text-cyan-400 mb-4 animate-pulse">⚡</div>
            <div className="text-xl font-bold text-white tracking-widest uppercase mb-1">
              {book.title}
            </div>
            <div className="text-xs text-cyan-300 font-mono mb-4">
              PAGE #{currentPage.toString().padStart(2, '0')}
            </div>
            <p className="text-xs text-slate-300 max-w-md leading-relaxed italic">
              &ldquo;The optic cable flashed with azure data packets. In the shadows of Neo-Kyoto, the memory runner knew there was no turning back.&rdquo;
            </p>
            <div className="mt-8 text-[10px] text-slate-500 font-mono">
              Press [ → ] to flip to next page spread
            </div>
          </div>
        )}
      </div>

      {/* Bottom Navigation */}
      {(!isImmersiveMode || focusHudVisible) && (
        <div
          className={`px-4 sm:px-6 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)]/95 backdrop-blur-md flex items-center justify-between text-xs ${
            isImmersiveMode ? 'absolute bottom-0 inset-x-0 safe-bottom z-30 shadow-2xl' : 'shrink-0 safe-bottom'
          }`}
        >
          <button
            type="button"
            onClick={() => setCurrentPage(p => Math.max(1, p - (isDoublePage ? 2 : 1)))}
            disabled={currentPage <= 1}
            className="flex items-center gap-1 px-3 py-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none hover:bg-[var(--bg-tertiary)]"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous</span>
          </button>

          <div className="w-48 bg-[var(--bg-primary)] h-1 rounded-full overflow-hidden">
            <div
              className="bg-cyan-500 h-full transition-all"
              style={{ width: `${(currentPage / totalPages) * 100}%` }}
            />
          </div>

          <button
            type="button"
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + (isDoublePage ? 2 : 1)))}
            disabled={currentPage >= totalPages}
            className="flex items-center gap-1 px-3 py-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none hover:bg-[var(--bg-tertiary)]"
          >
            <span>Next</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
