'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  ChevronLeft, 
  ChevronRight, 
  ZoomIn, 
  ZoomOut, 
  Maximize2, 
  Minimize2, 
  Plus, 
  Highlighter, 
  Check, 
  FileText, 
  ExternalLink, 
  Download,
  Upload,
  Sparkles
} from 'lucide-react';
import { Book, BookHighlight } from '@/types/book';

interface PdfReaderProps {
  book: Book;
  pdfBlobUrl?: string | null;
  highlights: BookHighlight[];
  onAddHighlight: (highlight: Omit<BookHighlight, 'id' | 'createdAt'>) => void;
  onSaveQuoteToNote: (quote: string, pageNumber: number) => void;
  onUpdateProgress: (progress: number, currentPage: number) => void;
  isImmersiveMode?: boolean;
  onToggleImmersiveMode?: () => void;
  onReuploadPdf?: (file: File, buffer: ArrayBuffer) => void;
  onOpenAskAi?: (selectedText?: string) => void;
}

export const PdfReader: React.FC<PdfReaderProps> = ({
  book,
  pdfBlobUrl,
  highlights,
  onAddHighlight,
  onSaveQuoteToNote,
  onUpdateProgress,
  isImmersiveMode = false,
  onToggleImmersiveMode,
  onReuploadPdf,
  onOpenAskAi
}) => {
  const [currentPage, setCurrentPage] = useState(book.currentPage || 1);
  const [totalPages, setTotalPages] = useState(book.totalPages || 48);
  const [zoomLevel, setZoomLevel] = useState(1.0);
  const [selectedText, setSelectedText] = useState('');
  const [selectionPosition, setSelectionPosition] = useState<{ x: number; y: number } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const onUpdateProgressRef = useRef(onUpdateProgress);
  onUpdateProgressRef.current = onUpdateProgress;

  useEffect(() => {
    setCurrentPage(book.currentPage || 1);
    setTotalPages(book.totalPages || 48);
  }, [book.id, book.currentPage, book.totalPages]);

  useEffect(() => {
    onUpdateProgressRef.current(currentPage / Math.max(1, totalPages), currentPage);
  }, [currentPage, totalPages, book.id]);

  // Render PDF page on canvas ONLY for demo books when no raw blob is available
  useEffect(() => {
    if (pdfBlobUrl) return; // Native PDF viewer handles rendering when blobUrl is present
    if (book.id !== 'demo-pdf-1') return; // Do NOT render fake axioms for user-uploaded books

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const baseWidth = 600;
    const baseHeight = 840;
    canvas.width = baseWidth * zoomLevel * window.devicePixelRatio;
    canvas.height = baseHeight * zoomLevel * window.devicePixelRatio;

    ctx.save();
    ctx.scale(window.devicePixelRatio * zoomLevel, window.devicePixelRatio * zoomLevel);

    // Page background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, baseWidth, baseHeight);

    // Document header
    ctx.fillStyle = '#64748b';
    ctx.font = '10px sans-serif';
    ctx.fillText(`${book.title.toUpperCase()} • PAGE ${currentPage}`, 40, 40);
    ctx.fillRect(40, 50, baseWidth - 80, 1);

    // Document typography
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px serif';
    ctx.fillText(`Chapter ${Math.ceil(currentPage / 5)}: Core System Axioms`, 40, 90);

    ctx.font = '13px serif';
    ctx.fillStyle = '#334155';
    
    // Sample page text
    const sampleParagraphs = [
      "A system is an interconnected set of elements coherently organized in a way that achieves something.",
      "Notice that the definition consists of three kinds of things: elements, interconnections, and a function or purpose.",
      "The elements of a system are often the easiest parts to notice, because many of them are visible, tangible things.",
      "The system’s function or purpose is often the most crucial determinant of the system’s behavior.",
      "Feedback loops can be either balancing (goal-seeking or stabilizing) or reinforcing (amplifying, self-multiplying, exponential).",
      "When leverage points are identified correctly, subtle changes produce profound systemic outcomes across the entire architecture."
    ];

    let yOffset = 130;
    for (let i = 0; i < sampleParagraphs.length; i++) {
      ctx.fillText(sampleParagraphs[i], 40, yOffset);
      yOffset += 45;
    }

    // Render highlights for this page
    const pageHighlights = highlights.filter(h => h.pageNumber === currentPage);
    for (const h of pageHighlights) {
      ctx.fillStyle = h.color === 'yellow' ? 'rgba(234, 179, 8, 0.35)' : 'rgba(168, 85, 247, 0.35)';
      ctx.fillRect(38, 115, baseWidth - 76, 22);
    }

    // Footer
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`- ${currentPage} -`, baseWidth / 2, baseHeight - 30);

    ctx.restore();
  }, [currentPage, zoomLevel, book.id, book.title, highlights, pdfBlobUrl]);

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

  const handleExportQuote = (text: string) => {
    onSaveQuoteToNote(text, currentPage);
    setSelectedText('');
    setSelectionPosition(null);
  };

  return (
    <div className="flex flex-col h-full bg-[var(--surface-pane)] text-[var(--text-normal)] select-none relative">
      {/* Top Header */}
      <div className="px-6 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between text-xs shrink-0">
        <div className="flex items-center gap-2 truncate">
          <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-rose-950/60 text-rose-400 border border-rose-800/40">
            PDF
          </span>
          <span className="font-semibold text-[var(--text-normal)] truncate">{book.title}</span>
          {pdfBlobUrl && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/60 text-emerald-300 border border-emerald-800/40 font-semibold hidden sm:inline">
              NATIVE VIEWER
            </span>
          )}
        </div>

        {/* Zoom & Page Controls */}
        <div className="flex items-center gap-2">
          {pdfBlobUrl ? (
            <>
              <a
                href={pdfBlobUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-[var(--text-muted)] hover:text-white transition-colors"
                title="Open PDF in new browser tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Open New Tab</span>
              </a>
              <a
                href={pdfBlobUrl}
                download={`${book.title}.pdf`}
                className="p-1.5 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-white transition-colors"
                title="Download original PDF"
              >
                <Download className="w-3.5 h-3.5" />
              </a>
            </>
          ) : book.id === 'demo-pdf-1' ? (
            <>
              <button
                onClick={() => setZoomLevel(prev => Math.max(0.6, prev - 0.15))}
                className="p-1.5 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="font-mono text-[11px] text-[var(--text-faint)] w-12 text-center">
                {Math.round(zoomLevel * 100)}%
              </span>
              <button
                onClick={() => setZoomLevel(prev => Math.min(2.0, prev + 0.15))}
                className="p-1.5 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </>
          ) : null}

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

          {/* Zen Read-Only Mode Toggle */}
          {onToggleImmersiveMode && (
            <button
              onClick={onToggleImmersiveMode}
              className={`p-1.5 rounded transition-colors ${
                isImmersiveMode 
                  ? 'bg-rose-950/60 text-rose-300 border border-rose-500/50' 
                  : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-rose-400'
              }`}
              title={isImmersiveMode ? "Exit Zen Read-Only Mode (Esc)" : "Enter Zen Read-Only Mode"}
            >
              {isImmersiveMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Floating Selection Tooltip for Canvas mode */}
      {!pdfBlobUrl && book.id === 'demo-pdf-1' && selectionPosition && selectedText && (
        <div 
          className="fixed transform -translate-x-1/2 -translate-y-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-lg shadow-xl p-1.5 flex items-center gap-1.5 z-50 animate-in fade-in"
          style={{ left: `${selectionPosition.x}px`, top: `${selectionPosition.y}px` }}
        >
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
          <button
            onClick={() => handleExportQuote(selectedText)}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--accent)] text-white text-xs font-medium"
          >
            <Plus className="w-3 h-3" />
            <span>Quote to Note (p.{currentPage})</span>
          </button>
        </div>
      )}

      {/* PDF Viewport Area */}
      {pdfBlobUrl ? (
        <div className="flex-1 w-full h-full bg-zinc-950 overflow-hidden relative">
          <object
            data={`${pdfBlobUrl}#view=FitH`}
            type="application/pdf"
            className="w-full h-full border-0 block"
            title={book.title}
          >
            <iframe
              src={`${pdfBlobUrl}#toolbar=1`}
              className="w-full h-full border-0 block"
              title={book.title}
            >
              <div className="p-8 text-center text-xs text-[var(--text-muted)] space-y-3">
                <FileText className="w-10 h-10 text-rose-400 mx-auto opacity-70" />
                <p className="font-semibold text-white">Native PDF viewer is ready</p>
                <a
                  href={pdfBlobUrl}
                  download={`${book.title}.pdf`}
                  className="inline-block px-4 py-2 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white font-medium shadow-md transition-opacity"
                >
                  Download {book.title}.pdf
                </a>
              </div>
            </iframe>
          </object>
        </div>
      ) : book.id === 'demo-pdf-1' ? (
        <div 
          ref={containerRef}
          onMouseUp={handleMouseUp}
          className="flex-1 overflow-auto p-8 flex justify-center items-start bg-[var(--bg-primary)]"
        >
          <div className="shadow-2xl rounded border border-slate-700/50 bg-white overflow-hidden transition-all">
            <canvas ref={canvasRef} style={{ width: `${600 * zoomLevel}px`, height: `${840 * zoomLevel}px` }} />
          </div>
        </div>
      ) : (
        /* Missing PDF File Restore Panel */
        <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[var(--bg-primary)] text-center">
          <div className="max-w-md w-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-2xl p-8 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
            <div className="w-16 h-16 rounded-2xl bg-rose-950/60 border border-rose-800/40 text-rose-400 flex items-center justify-center mx-auto shadow-inner">
              <FileText className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-bold text-[var(--text-normal)]">
                PDF Document Not Cached
              </h3>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                The original PDF file for <strong className="text-[var(--text-normal)]">"{book.title}"</strong> is not yet stored in your browser's offline storage. Select the file once to cache it permanently and read in full native quality.
              </p>
            </div>

            <div className="pt-2">
              <label className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white text-xs font-semibold cursor-pointer shadow-lg shadow-rose-900/30 transition-all">
                <Upload className="w-4 h-4" />
                <span>Re-attach PDF File</span>
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const buffer = await file.arrayBuffer();
                      if (onReuploadPdf) {
                        onReuploadPdf(file, buffer);
                      }
                    }
                  }}
                />
              </label>
            </div>

            <p className="text-[11px] text-[var(--text-faint)]">
              Stored locally in IndexedDB — your highlights, reading position, and notes are preserved.
            </p>
          </div>
        </div>
      )}

      {/* Bottom Page Navigation Bar (Rendered for demo canvas) */}
      {!pdfBlobUrl && book.id === 'demo-pdf-1' && (
        <div className="px-6 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between text-xs shrink-0">
          <button
            onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
            disabled={currentPage <= 1}
            className="flex items-center gap-1 px-3 py-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none hover:bg-[var(--bg-tertiary)]"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous Page</span>
          </button>

          <div className="flex items-center gap-2">
            <input
              type="number"
              min="1"
              max={totalPages}
              value={currentPage}
              onChange={(e) => {
                const p = parseInt(e.target.value);
                if (p >= 1 && p <= totalPages) setCurrentPage(p);
              }}
              className="w-12 bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] rounded px-1.5 py-0.5 text-center font-mono text-xs focus:outline-none focus:border-[var(--accent)]"
            />
            <span className="text-[var(--text-faint)] font-mono">/ {totalPages}</span>
          </div>

          <button
            onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
            disabled={currentPage >= totalPages}
            className="flex items-center gap-1 px-3 py-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none hover:bg-[var(--bg-tertiary)]"
          >
            <span>Next Page</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
