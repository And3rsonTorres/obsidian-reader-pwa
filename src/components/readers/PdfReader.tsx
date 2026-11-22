'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  Plus,
  FileText,
  ExternalLink,
  Download,
  Upload,
  Sparkles,
  Moon,
  Sun,
  AlignLeft,
  BookOpen,
  RotateCcw,
  Loader2,
  AlertCircle
} from 'lucide-react';
import { Book, BookHighlight } from '@/types/book';

interface PdfReaderProps {
  book: Book;
  pdfBlobUrl?: string | null;
  isLoadingPdf?: boolean;
  highlights: BookHighlight[];
  onAddHighlight: (highlight: Omit<BookHighlight, 'id' | 'createdAt'>) => void;
  onSaveQuoteToNote: (quote: string, pageNumber: number) => void;
  onUpdateProgress: (progress: number, currentPage: number) => void;
  isImmersiveMode?: boolean;
  onToggleImmersiveMode?: () => void;
  onReuploadPdf?: (file: File, buffer: ArrayBuffer) => void;
  onOpenAskAi?: (selectedText?: string) => void;
}

// iOS Safari blanks canvases exceeding ~16.7M pixels; cap cleanly at 12M pixels
const MAX_CANVAS_PIXELS = 12_000_000;

export const PdfReader: React.FC<PdfReaderProps> = ({
  book,
  pdfBlobUrl,
  isLoadingPdf = false,
  highlights,
  onAddHighlight,
  onSaveQuoteToNote,
  onUpdateProgress,
  isImmersiveMode = false,
  onToggleImmersiveMode,
  onReuploadPdf,
  onOpenAskAi
}) => {
  const [currentPage, setCurrentPage] = useState(Math.max(1, book.currentPage || 1));
  const [totalPages, setTotalPages] = useState(Math.max(1, book.totalPages || 1));
  const [pageInput, setPageInput] = useState(String(Math.max(1, book.currentPage || 1)));
  const [zoomLevel, setZoomLevel] = useState(1.0);
  const [viewMode, setViewMode] = useState<'canvas' | 'text'>('canvas');
  const [nightPaper, setNightPaper] = useState(false);

  const [isLoadingDoc, setIsLoadingDoc] = useState(false);
  const [isRenderingPage, setIsRenderingPage] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pageText, setPageText] = useState<string>('');
  const [docReadyVersion, setDocReadyVersion] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);

  const [selectedText, setSelectedText] = useState('');
  const [selectionPosition, setSelectionPosition] = useState<{ x: number; y: number } | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfDocRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const renderTaskRef = useRef<any>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const onUpdateProgressRef = useRef(onUpdateProgress);
  onUpdateProgressRef.current = onUpdateProgress;

  const hasRenderablePdf = Boolean(pdfBlobUrl) || book.id === 'demo-pdf-1';

  // Sync page state when switching books
  useEffect(() => {
    const startPage = Math.max(1, book.currentPage || 1);
    setCurrentPage(startPage);
    setPageInput(String(startPage));
    setTotalPages(Math.max(1, book.totalPages || (book.id === 'demo-pdf-1' ? 48 : 1)));
    setZoomLevel(1.0);
    setPdfError(null);
    setPageText('');
  }, [book.id]);

  // Keep editable page input synced with currentPage
  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  // Measure viewport width via ResizeObserver whenever the scrollable container mounts or phone rotates
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setContainerWidth(w);
    };
    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [hasRenderablePdf, isLoadingPdf, isLoadingDoc, pdfError]);

  // Load real PDF document via mobile-safe pdfjs-dist legacy build + self-hosted /pdf.worker.min.mjs
  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let loadedDoc: any = null;

    async function loadPdfDocument() {
      if (!pdfBlobUrl) {
        if (pdfDocRef.current) {
          try {
            await pdfDocRef.current.destroy();
          } catch {
            // Ignore cleanup errors
          }
          pdfDocRef.current = null;
        }
        return;
      }

      setIsLoadingDoc(true);
      setPdfError(null);

      try {
        // Dynamically import legacy build for 100% iOS Safari & Android Chrome compatibility
        const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
        if (cancelled) return;

        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

        // Read raw Uint8Array directly so iOS Safari workers never choke on blob: URLs
        const response = await fetch(pdfBlobUrl);
        if (!response.ok) {
          throw new Error(`Could not read cached PDF (${response.status})`);
        }
        const arrayBuffer = await response.arrayBuffer();
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(arrayBuffer),
          useSystemFonts: true
        });

        loadedDoc = await loadingTask.promise;
        if (cancelled) {
          await loadedDoc.destroy();
          return;
        }

        if (pdfDocRef.current && pdfDocRef.current !== loadedDoc) {
          try {
            await pdfDocRef.current.destroy();
          } catch {
            // Ignore cleanup errors
          }
        }

        pdfDocRef.current = loadedDoc;
        const numPages = Math.max(1, loadedDoc.numPages || 1);
        setTotalPages(numPages);
        setCurrentPage(prev => Math.min(Math.max(1, prev), numPages));
        setDocReadyVersion(v => v + 1);
      } catch (err: unknown) {
        if (!cancelled) {
          console.error('PDF.js mobile render load failed:', err);
          setPdfError(
            err instanceof Error
              ? err.message
              : 'Unable to open this PDF inline. Try downloading or opening in a new tab.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingDoc(false);
        }
      }
    }

    loadPdfDocument();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignore cancel error
        }
        renderTaskRef.current = null;
      }
      if (loadedDoc) {
        loadedDoc.destroy().catch(() => {});
        if (pdfDocRef.current === loadedDoc) {
          pdfDocRef.current = null;
        }
      }
    };
  }, [pdfBlobUrl, retryNonce]);

  // Persist real reading progress whenever page or totalPages changes
  useEffect(() => {
    if (totalPages > 0) {
      onUpdateProgressRef.current(Math.min(1, currentPage / totalPages), currentPage);
    }
  }, [currentPage, totalPages, book.id]);

  // Render active page on Canvas (PDF.js) + extract selectable text for Text View / Ask AI
  useEffect(() => {
    if (!pdfBlobUrl || !pdfDocRef.current || isLoadingPdf || isLoadingDoc) return;
    let cancelled = false;

    async function renderActivePage() {
      const pdfDoc = pdfDocRef.current;
      if (!pdfDoc) return;

      const safePageNum = Math.min(Math.max(1, currentPage), pdfDoc.numPages || 1);
      setIsRenderingPage(true);

      try {
        const page = await pdfDoc.getPage(safePageNum);
        if (cancelled) return;

        // Extract text content for Reflow Text mode and Gemini "Ask AI" page context
        try {
          const textContent = await page.getTextContent();
          if (!cancelled && Array.isArray(textContent?.items)) {
            let lastY: number | null = null;
            const chunks: string[] = [];
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            for (const item of textContent.items as any[]) {
              const str = typeof item?.str === 'string' ? item.str : '';
              const y = Array.isArray(item?.transform) ? item.transform[5] : null;
              if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
                chunks.push('\n');
              } else if (chunks.length > 0 && str && !str.startsWith(' ')) {
                chunks.push(' ');
              }
              chunks.push(str);
              if (y !== null) lastY = y;
            }
            const extracted = chunks
              .join('')
              .replace(/[ \t]+\n/g, '\n')
              .replace(/\n{3,}/g, '\n\n')
              .trim();
            setPageText(extracted);
          }
        } catch {
          if (!cancelled) setPageText('');
        }

        // Render vector canvas when in Page View
        if (viewMode === 'canvas') {
          const canvas = canvasRef.current;
          if (!canvas || cancelled) return;
          const ctx = canvas.getContext('2d', { alpha: false });
          if (!ctx) return;

          // Cancel any previous in-flight render on the same canvas
          if (renderTaskRef.current) {
            try {
              renderTaskRef.current.cancel();
            } catch {
              // Ignore
            }
            renderTaskRef.current = null;
          }

          const baseViewport = page.getViewport({ scale: 1 });
          const availWidth = Math.max(260, (containerWidth || window.innerWidth || 375) - (window.innerWidth < 640 ? 16 : 48));
          const maxReadableWidth = Math.min(availWidth, 920);
          const fitScale = maxReadableWidth / baseViewport.width;
          const cssScale = Math.max(0.35, fitScale * zoomLevel);
          const viewport = page.getViewport({ scale: cssScale });

          const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
          const pixelCapDpr = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, viewport.width * viewport.height));
          const outputScale = Math.max(1, Math.min(rawDpr, pixelCapDpr));

          canvas.width = Math.max(1, Math.floor(viewport.width * outputScale));
          canvas.height = Math.max(1, Math.floor(viewport.height * outputScale));
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;

          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;
          const renderTask = page.render({
            canvasContext: ctx,
            viewport,
            transform
          });
          renderTaskRef.current = renderTask;

          await renderTask.promise;
          if (renderTaskRef.current === renderTask) {
            renderTaskRef.current = null;
          }
        }
      } catch (err: unknown) {
        const errName = (err as { name?: string })?.name;
        if (!cancelled && errName !== 'RenderingCancelledException') {
          console.error('PDF page render error:', err);
        }
      } finally {
        if (!cancelled) {
          setIsRenderingPage(false);
        }
      }
    }

    renderActivePage();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignore
        }
        renderTaskRef.current = null;
      }
    };
  }, [pdfBlobUrl, docReadyVersion, currentPage, zoomLevel, containerWidth, viewMode, isLoadingPdf, isLoadingDoc]);

  // Demo PDF fallback canvas ONLY for demo-pdf-1 when no raw blob exists
  useEffect(() => {
    if (pdfBlobUrl || book.id !== 'demo-pdf-1') return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const baseWidth = Math.min(600, Math.max(300, (containerWidth || 600) - 32));
    const baseHeight = Math.round(baseWidth * 1.4);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(baseWidth * zoomLevel * dpr);
    canvas.height = Math.floor(baseHeight * zoomLevel * dpr);
    canvas.style.width = `${Math.floor(baseWidth * zoomLevel)}px`;
    canvas.style.height = `${Math.floor(baseHeight * zoomLevel)}px`;

    ctx.save();
    ctx.scale(dpr * zoomLevel, dpr * zoomLevel);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, baseWidth, baseHeight);

    ctx.fillStyle = '#64748b';
    ctx.font = '10px sans-serif';
    ctx.fillText(`${book.title.toUpperCase()} • PAGE ${currentPage}`, 24, 34);
    ctx.fillRect(24, 44, baseWidth - 48, 1);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px serif';
    ctx.fillText(`Chapter ${Math.ceil(currentPage / 5)}: Core System Axioms`, 24, 78);

    ctx.font = '13px serif';
    ctx.fillStyle = '#334155';
    const sampleParagraphs = [
      'A system is an interconnected set of elements coherently organized in a way that achieves something.',
      'Notice that the definition consists of three kinds of things: elements, interconnections, and purpose.',
      'Feedback loops can be either balancing (stabilizing) or reinforcing (amplifying, exponential).',
      'When leverage points are identified correctly, subtle changes produce profound systemic outcomes.'
    ];

    let yOffset = 114;
    for (const para of sampleParagraphs) {
      const words = para.split(' ');
      let line = '';
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > baseWidth - 48 && line) {
          ctx.fillText(line, 24, yOffset);
          yOffset += 20;
          line = word;
        } else {
          line = test;
        }
      }
      if (line) {
        ctx.fillText(line, 24, yOffset);
        yOffset += 30;
      }
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`- ${currentPage} -`, baseWidth / 2, baseHeight - 24);
    ctx.restore();
  }, [currentPage, zoomLevel, book.id, book.title, highlights, pdfBlobUrl, containerWidth]);

  const goToPrevPage = useCallback(() => {
    setCurrentPage(prev => {
      const next = Math.max(1, prev - 1);
      if (next !== prev) containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return next;
    });
  }, []);

  const goToNextPage = useCallback(() => {
    setCurrentPage(prev => {
      const next = Math.min(totalPages, prev + 1);
      if (next !== prev) containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return next;
    });
  }, [totalPages]);

  // Keyboard navigation (ArrowLeft / ArrowRight)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToNextPage();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToPrevPage();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goToNextPage, goToPrevPage]);

  // Touch swipe navigation on mobile (only when not horizontally zoomed in)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || zoomLevel > 1.05) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1 || zoomLevel > 1.05) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.time;
    if (dt < 550 && Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0) goToNextPage();
      else goToPrevPage();
    }
  };

  const handleSelectionChange = useCallback(() => {
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) {
      const container = containerRef.current;
      if (container && selection.anchorNode && !container.contains(selection.anchorNode)) {
        return;
      }
      const text = selection.toString().trim();
      try {
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        setSelectedText(text);
        setSelectionPosition({
          x: Math.min(Math.max(80, rect.left + rect.width / 2), window.innerWidth - 80),
          y: Math.max(60, rect.top - 10)
        });
      } catch {
        setSelectedText('');
        setSelectionPosition(null);
      }
    } else {
      setSelectedText('');
      setSelectionPosition(null);
    }
  }, []);

  // Support long-press text selection on iOS Safari & Android Chrome in Text View
  useEffect(() => {
    if (viewMode !== 'text') return;
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [viewMode, handleSelectionChange]);

  const handleExportQuote = (text: string) => {
    onAddHighlight({
      bookId: book.id,
      text,
      color: 'yellow',
      pageNumber: currentPage,
      tags: ['pdf']
    });
    onSaveQuoteToNote(text, currentPage);
    setSelectedText('');
    setSelectionPosition(null);
  };

  const handleCommitPageInput = () => {
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= totalPages) {
      setCurrentPage(parsed);
      containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setPageInput(String(currentPage));
    }
  };

  return (
    <div className="flex flex-col h-full bg-[var(--surface-pane)] text-[var(--text-normal)] relative overflow-hidden">
      {/* Compact Responsive PDF Controls Toolbar */}
      <div className="px-2.5 sm:px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between gap-2 text-xs shrink-0">
        {/* Left: Mode Switch (Page Canvas vs Mobile Reflow Text) + Night Paper */}
        <div className="flex items-center gap-1.5 min-w-0">
          {pdfBlobUrl && (
            <div className="flex items-center bg-[var(--bg-primary)] p-0.5 rounded-lg border border-[var(--border-subtle)] shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('canvas')}
                className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                  viewMode === 'canvas'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                }`}
                title="Page View (Vector Canvas)"
              >
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Page</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('text')}
                className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                  viewMode === 'text'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                }`}
                title="Mobile Text Reflow Mode (Select & Highlight easily)"
              >
                <AlignLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Text</span>
              </button>
            </div>
          )}

          {hasRenderablePdf && viewMode === 'canvas' && (
            <div className="flex items-center gap-0.5 bg-[var(--bg-primary)] px-1 py-0.5 rounded-lg border border-[var(--border-subtle)] shrink-0">
              <button
                type="button"
                onClick={() => setZoomLevel(prev => Math.max(0.75, +(prev - 0.25).toFixed(2)))}
                className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]"
                title="Zoom Out"
                aria-label="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel(1.0)}
                className="font-mono text-[11px] text-[var(--text-muted)] hover:text-[var(--text-normal)] px-1 min-w-[42px] text-center"
                title="Reset to Fit Width"
              >
                {Math.round(zoomLevel * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel(prev => Math.min(2.5, +(prev + 0.25).toFixed(2)))}
                className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]"
                title="Zoom In"
                aria-label="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {hasRenderablePdf && viewMode === 'canvas' && (
            <button
              type="button"
              onClick={() => setNightPaper(prev => !prev)}
              className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                nightPaper
                  ? 'bg-purple-950/60 border-purple-600/50 text-purple-300'
                  : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
              title={nightPaper ? 'Switch to Original White Paper' : 'Dark-Moon Invert Filter for Night Reading'}
              aria-label="Toggle night paper filter"
            >
              {nightPaper ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {/* Right: Ask AI + Download / Open + Zen */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenAskAi && (
            <button
              type="button"
              onClick={() => onOpenAskAi(selectedText || (pageText ? pageText.slice(0, 1800) : undefined))}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-950/60 border border-purple-700/50 text-purple-300 hover:text-white hover:bg-purple-900/60 text-xs font-medium transition-colors"
              title="Ask Gemini AI about this PDF page"
            >
              <Sparkles className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
              <span className="hidden sm:inline">Ask AI</span>
            </button>
          )}

          {pdfBlobUrl && (
            <>
              <a
                href={pdfBlobUrl}
                target="_blank"
                rel="noreferrer"
                className="p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)] transition-colors"
                title="Open PDF in browser tab"
                aria-label="Open PDF in new tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={pdfBlobUrl}
                download={`${book.title}.pdf`}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)] transition-colors"
                title="Download PDF"
                aria-label="Download PDF"
              >
                <Download className="w-3.5 h-3.5" />
              </a>
            </>
          )}

          {onToggleImmersiveMode && (
            <button
              type="button"
              onClick={onToggleImmersiveMode}
              className={`p-1.5 rounded-lg transition-colors ${
                isImmersiveMode
                  ? 'bg-rose-950/60 text-rose-300 border border-rose-500/50'
                  : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-rose-400'
              }`}
              title={isImmersiveMode ? 'Exit Zen Mode (Esc)' : 'Zen Fullscreen Mode'}
              aria-label="Toggle Zen Mode"
            >
              {isImmersiveMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Floating Selection Tooltip (Text View / Demo Canvas) */}
      {selectionPosition && selectedText && (
        <div
          className="fixed transform -translate-x-1/2 -translate-y-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-lg shadow-xl p-1.5 flex items-center gap-1.5 z-50 animate-in fade-in"
          style={{ left: `${selectionPosition.x}px`, top: `${selectionPosition.y}px` }}
        >
          {onOpenAskAi && (
            <button
              type="button"
              onClick={() => onOpenAskAi(selectedText)}
              className="flex items-center gap-1 px-2 py-1 rounded bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium"
            >
              <Sparkles className="w-3 h-3" />
              <span>Ask AI</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleExportQuote(selectedText)}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--accent)] text-white text-xs font-medium"
          >
            <Plus className="w-3 h-3" />
            <span>Quote (p.{currentPage})</span>
          </button>
        </div>
      )}

      {/* Main Scrollable PDF Viewport */}
      {isLoadingPdf || isLoadingDoc ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[var(--bg-primary)] text-center gap-3">
          <Loader2 className="w-8 h-8 text-[var(--accent)] animate-spin" />
          <div className="text-xs font-medium text-[var(--text-normal)]">
            Opening &ldquo;{book.title}&rdquo;...
          </div>
          <div className="text-[11px] text-[var(--text-faint)]">
            Rendering crisp vector pages for your screen
          </div>
        </div>
      ) : pdfError ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 bg-[var(--bg-primary)] text-center">
          <div className="max-w-md w-full bg-[var(--bg-secondary)] border border-rose-800/40 rounded-2xl p-6 space-y-4">
            <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[var(--text-normal)]">Could not render PDF inline</h3>
              <p className="text-xs text-[var(--text-muted)]">{pdfError}</p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRetryNonce(n => n + 1)}
                className="px-3 py-1.5 rounded-lg bg-[var(--bg-tertiary)] text-xs font-medium flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
              {pdfBlobUrl && (
                <a
                  href={pdfBlobUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Browser</span>
                </a>
              )}
            </div>
          </div>
        </div>
      ) : hasRenderablePdf ? (
        <div
          ref={containerRef}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onMouseUp={handleSelectionChange}
          className="flex-1 overflow-auto p-2 sm:p-6 bg-[var(--bg-primary)] relative overscroll-contain"
        >
          {viewMode === 'canvas' || !pdfBlobUrl ? (
            <div className="min-h-full flex flex-col items-center justify-start">
              <div className="relative shadow-2xl rounded-lg border border-[var(--border-subtle)] bg-white overflow-hidden">
                <canvas
                  ref={canvasRef}
                  className={`block transition-opacity duration-150 ${isRenderingPage ? 'opacity-60' : 'opacity-100'}`}
                  style={nightPaper ? { filter: 'invert(0.92) hue-rotate(180deg)' } : undefined}
                />
                {isRenderingPage && (
                  <div className="absolute top-3 right-3 px-2 py-1 rounded-full bg-black/70 text-white text-[10px] font-mono flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>p.{currentPage}</span>
                  </div>
                )}
              </div>
              <p className="text-[10px] text-[var(--text-faint)] mt-3 mb-2 text-center">
                Swipe left/right or use arrows to turn pages • Switch to <strong>Text</strong> view for easy mobile highlighting
              </p>
            </div>
          ) : (
            <article className="max-w-2xl mx-auto p-4 sm:p-6 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-4 select-text">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)] text-xs">
                <span className="font-mono text-[var(--text-faint)]">
                  Page {currentPage} of {totalPages} • Reflow Text
                </span>
                {pageText && (
                  <button
                    type="button"
                    onClick={() => handleExportQuote(pageText.slice(0, 500))}
                    className="px-2 py-1 rounded-md bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[11px] font-medium flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Save Page Excerpt</span>
                  </button>
                )}
              </div>

              {pageText ? (
                <div className="font-serif text-[15px] leading-7 text-[var(--text-normal)] whitespace-pre-line break-words">
                  {pageText}
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-[var(--text-muted)] space-y-2">
                  <p>This PDF page appears to be a scanned image with no embedded text layer.</p>
                  <button
                    type="button"
                    onClick={() => setViewMode('canvas')}
                    className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold"
                  >
                    Switch back to Page View
                  </button>
                </div>
              )}
            </article>
          )}
        </div>
      ) : (
        /* Missing PDF File Restore Panel */
        <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-8 bg-[var(--bg-primary)] text-center">
          <div className="max-w-md w-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
            <div className="w-16 h-16 rounded-2xl bg-rose-950/60 border border-rose-800/40 text-rose-400 flex items-center justify-center mx-auto shadow-inner">
              <FileText className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-bold text-[var(--text-normal)]">
                PDF Document Not Cached
              </h3>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                The original PDF file for <strong className="text-[var(--text-normal)]">&ldquo;{book.title}&rdquo;</strong> is not yet stored in this device&rsquo;s offline storage. Attach it once (or sync encrypted chunks via Turso) to read offline.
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

      {/* Touch-Friendly Bottom Page Navigation Bar (Always shown for real PDFs & demo PDF) */}
      {hasRenderablePdf && !pdfError && (
        <div className="px-2.5 sm:px-6 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between gap-2 text-xs shrink-0">
          <button
            type="button"
            onClick={goToPrevPage}
            disabled={currentPage <= 1}
            className="touch-target flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none hover:border-[var(--accent)] transition-colors"
            aria-label="Previous Page"
          >
            <ChevronLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Prev</span>
          </button>

          <div className="flex items-center gap-2 flex-1 max-w-sm justify-center">
            <input
              type="range"
              min={1}
              max={totalPages}
              value={currentPage}
              onChange={(e) => {
                const p = parseInt(e.target.value, 10);
                if (!Number.isNaN(p)) setCurrentPage(p);
              }}
              aria-label="Jump to PDF page"
              className="hidden sm:block flex-1 accent-[var(--accent)] cursor-pointer"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={totalPages}
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={handleCommitPageInput}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCommitPageInput();
                }}
                aria-label="Current page number"
                className="w-12 bg-[var(--bg-primary)] border border-[var(--border-subtle)] rounded-md px-1.5 py-1 text-center font-mono text-xs text-[var(--text-normal)] focus:outline-none focus:border-[var(--accent)]"
              />
              <span className="text-[var(--text-faint)] font-mono">/ {totalPages}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={goToNextPage}
            disabled={currentPage >= totalPages}
            className="touch-target flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none hover:border-[var(--accent)] transition-colors"
            aria-label="Next Page"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
