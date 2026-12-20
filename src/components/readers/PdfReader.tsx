'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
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
  AlertCircle,
  Search,
  Bookmark,
  List,
  Rows3,
  Square,
  Trash2,
  X,
  Volume2,
  Feather
} from 'lucide-react';
import { Book, BookHighlight, BookBookmark, BookQuoteSnippet } from '@/types/book';
import { yieldToMain } from '@/lib/storage/idb';
import { segmentTextForReadAloud, useReadAloud } from '@/lib/audio/readAloudEngine';
import { extractMemorableQuotes } from '@/lib/readers/quoteExtractor';
import { SolisReflectionPayload } from '@/lib/appLinks';
import { SolisLogo } from '@/components/common/BrandMark';
import { ReadAloudBar } from './ReadAloudBar';
import { HighlightPreviewPill, ReaderJumpTarget, getJumpTargetForBook } from './HighlightPreviewPill';
import {
  HIGHLIGHT_COLORS,
  HighlightColor,
  attachScrollEndListener,
  clampFloatingToolbarPosition,
  applySemanticHighlightsToContainer,
  applySearchHighlightToContainer,
  clearSearchHighlights
} from '@/lib/readers/readerUtils';

interface PdfReaderProps {
  book: Book;
  pdfBlobUrl?: string | null;
  isLoadingPdf?: boolean;
  highlights: BookHighlight[];
  bookmarks?: BookBookmark[];
  onAddHighlight: (highlight: Omit<BookHighlight, 'id' | 'createdAt'>) => void;
  onUpdateHighlight?: (highlight: BookHighlight) => void;
  onDeleteHighlight?: (highlightId: string) => void;
  onToggleBookmark?: (bookmark: Omit<BookBookmark, 'id' | 'createdAt'>) => void;
  onDeleteBookmark?: (bookmarkId: string) => void;
  onSaveQuoteToNote: (quote: string, pageNumber: number) => void;
  onUpdateProgress: (progress: number, currentPage: number, totalPages?: number) => void;
  onCacheRecentQuotes?: (bookId: string, quotes: BookQuoteSnippet[]) => void;
  isImmersiveMode?: boolean;
  onToggleImmersiveMode?: () => void;
  onBackToLibrary?: () => void;
  onReuploadPdf?: (file: File, buffer: ArrayBuffer) => void;
  onOpenAskAi?: (selectedText?: string) => void;
  onReflectInSolis?: (payload: SolisReflectionPayload) => void;
  /** Non-destructive highlight preview: open at this page without saving progress */
  jumpTarget?: ReaderJumpTarget | null;
}

interface PdfOutlineItem {
  id: string;
  title: string;
  pageNumber: number | null;
  depth: number;
}

interface PdfSearchHit {
  pageNumber: number;
  snippet: string;
  matchCount: number;
}

// iOS Safari blanks canvases exceeding ~16.7M pixels; cap cleanly for single vs multi-page continuous scroll
const MAX_SINGLE_CANVAS_PIXELS = 12_000_000;
const MAX_CONTINUOUS_PAGE_PIXELS = 3_600_000;
const PDF_LAYOUT_STORAGE_KEY = 'lunaris_pdf_layout_v1';

// Safe render-task cancellation (guards against races during rapid touch Home/Back unmount)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function cancelRenderTaskSafely(task: any): void {
  if (!task || typeof task.cancel !== 'function') return;
  try {
    task.cancel();
  } catch {
    // Ignore cancel errors when worker is already tearing down
  }
}

// Cancel an active render task AND wait for PDF.js to release its internal canvas lock before re-rendering
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function cancelAndAwaitRenderTaskSafely(task: any): Promise<void> {
  if (!task) return;
  cancelRenderTaskSafely(task);
  if (task.promise && typeof task.promise.then === 'function') {
    try {
      await task.promise;
    } catch {
      // Expected RenderingCancelledException / teardown rejection
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function isPdfDocDestroyed(doc: any): boolean {
  return !doc || Boolean(doc.loadingTask?.destroyed) || Boolean(doc._transport?.destroyed);
}

// pdfjs-dist v6 moved destroy() from PDFDocumentProxy to PDFDocumentLoadingTask (doc.loadingTask.destroy()).
// Guard all shapes so unmount or switching books can never throw synchronously or reject unhandled.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function destroyPdfSafely(loadingTask: any, doc?: any): Promise<void> {
  const target =
    loadingTask && typeof loadingTask.destroy === 'function'
      ? loadingTask
      : doc?.loadingTask && typeof doc.loadingTask.destroy === 'function'
      ? doc.loadingTask
      : doc && typeof doc.destroy === 'function'
      ? doc
      : null;

  if (!target || target.destroyed) {
    return Promise.resolve();
  }
  try {
    return Promise.resolve(target.destroy()).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

function isExpectedPdfTeardownError(err: unknown): boolean {
  const name = (err as { name?: string })?.name || '';
  const msg = (err as { message?: string })?.message || '';
  return (
    name === 'RenderingCancelledException' ||
    name === 'AbortError' ||
    name === 'AbortException' ||
    /worker was (destroyed|terminated)|transport destroyed|rendering cancelled|loading aborted|cannot use the same canvas/i.test(
      msg
    )
  );
}

// Extract structured readable text from a PDF.js page
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function extractPagePlainText(page: any): Promise<string> {
  const textContent = await page.getTextContent();
  if (!Array.isArray(textContent?.items)) return '';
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
  return chunks
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Lazy virtualized page slot used in Continuous Vertical Scroll mode (zero CLS + iOS memory safe)
interface PdfContinuousPageSlotProps {
  pageNumber: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdfDoc: any;
  targetWidth: number;
  defaultAspectRatio: number;
  nightPaper: boolean;
  isNearViewport: boolean;
  registerSlotEl: (pageNumber: number, el: HTMLDivElement | null) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  activeRenderTasksRef: React.MutableRefObject<Set<any>>;
}

const PdfContinuousPageSlot: React.FC<PdfContinuousPageSlotProps> = React.memo(
  ({
    pageNumber,
    pdfDoc,
    targetWidth,
    defaultAspectRatio,
    nightPaper,
    isNearViewport,
    registerSlotEl,
    activeRenderTasksRef
  }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const renderTaskRef = useRef<any>(null);
    const [measuredAspectRatio, setMeasuredAspectRatio] = useState<number | null>(null);
    const [isRendered, setIsRendered] = useState(false);
    const aspectRatio = measuredAspectRatio ?? defaultAspectRatio;

    useEffect(() => {
      const canvas = canvasRef.current;
      const activeTasks = activeRenderTasksRef.current;
      if (isPdfDocDestroyed(pdfDoc) || !canvas) return;

      // Release off-screen canvas backing store to stay well below iOS Safari's GPU canvas memory ceiling
      if (!isNearViewport) {
        if (renderTaskRef.current) {
          cancelRenderTaskSafely(renderTaskRef.current);
          activeTasks.delete(renderTaskRef.current);
          renderTaskRef.current = null;
        }
        if (canvas.width > 0) {
          canvas.width = 0;
          canvas.height = 0;
        }
        return;
      }

      let cancelled = false;

      async function renderSlot() {
        try {
          if (isPdfDocDestroyed(pdfDoc)) return;
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled || isPdfDocDestroyed(pdfDoc)) return;

          const baseVp = page.getViewport({ scale: 1 });
          const ratio = baseVp.height / Math.max(1, baseVp.width);
          setMeasuredAspectRatio(ratio);

          const cssScale = Math.max(0.35, targetWidth / Math.max(1, baseVp.width));
          const viewport = page.getViewport({ scale: cssScale });

          if (renderTaskRef.current) {
            const prevTask = renderTaskRef.current;
            renderTaskRef.current = null;
            activeTasks.delete(prevTask);
            await cancelAndAwaitRenderTaskSafely(prevTask);
            if (cancelled || isPdfDocDestroyed(pdfDoc)) return;
          }

          const targetCanvas = canvasRef.current;
          if (!targetCanvas || cancelled) return;
          const ctx = targetCanvas.getContext('2d', { alpha: false });
          if (!ctx) return;

          const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
          const pixelCapDpr = Math.sqrt(
            MAX_CONTINUOUS_PAGE_PIXELS / Math.max(1, viewport.width * viewport.height)
          );
          const outputScale = Math.max(1, Math.min(rawDpr, pixelCapDpr));

          targetCanvas.width = Math.max(1, Math.floor(viewport.width * outputScale));
          targetCanvas.height = Math.max(1, Math.floor(viewport.height * outputScale));
          targetCanvas.style.width = `${Math.floor(viewport.width)}px`;
          targetCanvas.style.height = `${Math.floor(viewport.height)}px`;

          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);

          const transform =
            outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;
          const task = page.render({ canvas: targetCanvas, canvasContext: ctx, viewport, transform });
          renderTaskRef.current = task;
          activeTasks.add(task);
          try {
            await task.promise;
          } finally {
            activeTasks.delete(task);
            if (renderTaskRef.current === task) renderTaskRef.current = null;
          }

          if (!cancelled) {
            setIsRendered(true);
          }
        } catch (err: unknown) {
          if (!cancelled && !isPdfDocDestroyed(pdfDoc) && !isExpectedPdfTeardownError(err)) {
            console.error(`PDF continuous page ${pageNumber} render error:`, err);
          }
        }
      }

      renderSlot();

      return () => {
        cancelled = true;
        if (renderTaskRef.current) {
          const prevTask = renderTaskRef.current;
          renderTaskRef.current = null;
          activeTasks.delete(prevTask);
          cancelRenderTaskSafely(prevTask);
        }
      };
    }, [pdfDoc, pageNumber, targetWidth, isNearViewport, activeRenderTasksRef]);

    // Release canvas backing memory cleanly when slot unmounts (prevents touch GPU pressure on Home/Back)
    useEffect(() => {
      const canvas = canvasRef.current;
      return () => {
        if (canvas && canvas.width > 0) {
          canvas.width = 0;
          canvas.height = 0;
        }
      };
    }, []);

    const estHeight = Math.max(200, Math.round(targetWidth * aspectRatio));
    const showCanvas = isNearViewport && isRendered;

    return (
      <div
        ref={el => registerSlotEl(pageNumber, el)}
        data-pdf-page={pageNumber}
        className="relative shadow-xl rounded-lg border border-[var(--border-subtle)] bg-white overflow-hidden shrink-0"
        style={{ width: `${Math.floor(targetWidth)}px`, minHeight: `${estHeight}px` }}
      >
        <canvas
          ref={canvasRef}
          className={`block transition-opacity duration-150 ${
            showCanvas ? 'opacity-100' : 'opacity-0'
          }`}
          style={nightPaper ? { filter: 'invert(0.92) hue-rotate(180deg)' } : undefined}
        />
        {!showCanvas && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[var(--bg-secondary)]/85 text-[var(--text-faint)] text-[11px] font-mono gap-1.5">
            {isNearViewport && <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />}
            <span>Page {pageNumber}</span>
          </div>
        )}
        <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/55 text-white/90 text-[10px] font-mono pointer-events-none">
          {pageNumber}
        </div>
      </div>
    );
  }
);
PdfContinuousPageSlot.displayName = 'PdfContinuousPageSlot';

export const PdfReader: React.FC<PdfReaderProps> = ({
  book,
  pdfBlobUrl,
  isLoadingPdf = false,
  highlights,
  bookmarks = [],
  onAddHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
  onToggleBookmark,
  onDeleteBookmark,
  onSaveQuoteToNote,
  onUpdateProgress,
  onCacheRecentQuotes,
  isImmersiveMode = false,
  onToggleImmersiveMode,
  onBackToLibrary,
  onReuploadPdf,
  onOpenAskAi,
  onReflectInSolis,
  jumpTarget
}) => {
  const onCacheRecentQuotesRef = useRef(onCacheRecentQuotes);
  const [dismissedFinishReflect, setDismissedFinishReflect] = useState(false);
  const savedPage = Math.max(1, book.currentPage || 1);
  // Captured once on mount (reader is keyed by book id): a highlight jump previews a page
  // without overwriting the saved reading position.
  const [initialJumpPage] = useState<number | null>(() => {
    const t = getJumpTargetForBook(jumpTarget, book.id);
    return t?.page && t.page > 0 ? Math.floor(t.page) : null;
  });
  const [previewReturnPage, setPreviewReturnPage] = useState<number | null>(() =>
    initialJumpPage !== null && initialJumpPage !== savedPage ? savedPage : null
  );
  const [currentPage, setCurrentPage] = useState(initialJumpPage ?? savedPage);
  const [totalPages, setTotalPages] = useState(
    Math.max(1, book.totalPages || (book.id === 'demo-pdf-1' ? 48 : 1))
  );
  const [pageInputDraft, setPageInputDraft] = useState<string | null>(null);
  const pageInput = pageInputDraft ?? String(currentPage);
  const [zoomLevel, setZoomLevel] = useState(1.0);
  const [viewMode, setViewMode] = useState<'canvas' | 'text'>('canvas');
  const [layoutMode, setLayoutMode] = useState<'scroll' | 'single'>(() => {
    if (typeof window === 'undefined') return 'scroll';
    try {
      const saved = window.localStorage.getItem(PDF_LAYOUT_STORAGE_KEY);
      if (saved === 'scroll' || saved === 'single') return saved;
    } catch {
      // Ignore storage restrictions
    }
    return window.innerWidth < 768 ? 'scroll' : 'single';
  });
  const [nightPaper, setNightPaper] = useState(false);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState(false);
  const [isRenderingPage, setIsRenderingPage] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pageText, setPageText] = useState<string>('');
  const [docReadyVersion, setDocReadyVersion] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const [defaultAspectRatio, setDefaultAspectRatio] = useState(1.294); // Standard US Letter fallback

  // Continuous Scroll visibility set
  const [visiblePages, setVisiblePages] = useState<Set<number>>(() => new Set([1, 2, 3]));

  // Outline (TOC) & Bookmarks drawer
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'outline'>('none');
  const [drawerTab, setDrawerTab] = useState<'outline' | 'bookmarks'>('outline');
  const [outlineItems, setOutlineItems] = useState<PdfOutlineItem[]>([]);

  // In-PDF Search
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<PdfSearchHit[]>([]);
  const [isSearchingPdf, setIsSearchingPdf] = useState(false);
  const [activeSearchTerm, setActiveSearchTerm] = useState('');

  // Focus Mode tap-to-reveal HUD
  const [focusHudOpen, setFocusHudOpen] = useState(false);
  const focusHudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusHudVisible =
    isImmersiveMode && (focusHudOpen || activeDrawer !== 'none' || showSearchBar);

  // Selection & Interactive Highlight Toolbars (Text Reflow view)
  const [selectedText, setSelectedText] = useState('');
  const [selectionPos, setSelectionPos] = useState<{
    x: number;
    y: number;
    placement: 'above' | 'below';
  } | null>(null);
  const [activeHighlight, setActiveHighlight] = useState<BookHighlight | null>(null);
  const [activeHighlightPos, setActiveHighlightPos] = useState<{
    x: number;
    y: number;
    placement: 'above' | 'below';
  } | null>(null);

  const [containerWidth, setContainerWidth] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const setSingleCanvasRef = useCallback((el: HTMLCanvasElement | null) => {
    const prev = canvasRef.current;
    if (!el && prev && prev.width > 0) {
      prev.width = 0;
      prev.height = 0;
    }
    canvasRef.current = el;
  }, []);
  const containerRef = useRef<HTMLDivElement>(null);
  const textArticleRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfDocRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const loadingTaskRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const renderTaskRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const activeContinuousTasksRef = useRef<Set<any>>(new Set());
  const pageTextCacheRef = useRef<Map<number, string>>(new Map());
  const slotElsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const pinchStartRef = useRef<{ distance: number; startZoom: number } | null>(null);
  const pointerTapRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const initialScrollPendingRef = useRef<boolean>(true);
  const currentPageRef = useRef(currentPage);

  const onUpdateProgressRef = useRef(onUpdateProgress);
  useEffect(() => {
    onUpdateProgressRef.current = onUpdateProgress;
    onCacheRecentQuotesRef.current = onCacheRecentQuotes;
    currentPageRef.current = currentPage;
  });

  const hasRenderablePdf = Boolean(pdfBlobUrl) || book.id === 'demo-pdf-1';

  const handleSetLayoutMode = (mode: 'scroll' | 'single') => {
    setLayoutMode(mode);
    try {
      window.localStorage.setItem(PDF_LAYOUT_STORAGE_KEY, mode);
    } catch {
      // Ignore
    }
    if (mode === 'scroll') {
      initialScrollPendingRef.current = true;
    }
  };

  // Measure viewport width via ResizeObserver whenever container mounts or phone rotates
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

  // Focus Mode HUD auto-hide
  const revealFocusHud = useCallback(
    (sticky = false) => {
      if (!isImmersiveMode) return;
      setFocusHudOpen(true);
      if (focusHudTimerRef.current) clearTimeout(focusHudTimerRef.current);
      if (!sticky) {
        focusHudTimerRef.current = setTimeout(() => {
          setFocusHudOpen(false);
        }, 4200);
      }
    },
    [isImmersiveMode]
  );

  useEffect(() => {
    if (!isImmersiveMode) {
      if (focusHudTimerRef.current) clearTimeout(focusHudTimerRef.current);
      return;
    }
    const showTimer = setTimeout(() => revealFocusHud(false), 0);
    return () => {
      clearTimeout(showTimer);
      if (focusHudTimerRef.current) clearTimeout(focusHudTimerRef.current);
    };
  }, [isImmersiveMode, revealFocusHud]);

  // Load PDF via mobile-safe pdfjs-dist legacy build + self-hosted /pdf.worker.min.mjs
  useEffect(() => {
    let cancelled = false;
    const fetchAbort = new AbortController();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let loadedDoc: any = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let activeLoadingTask: any = null;

    const cancelAllActiveRenders = () => {
      if (renderTaskRef.current) {
        cancelRenderTaskSafely(renderTaskRef.current);
        renderTaskRef.current = null;
      }
      if (activeContinuousTasksRef.current.size > 0) {
        for (const task of activeContinuousTasksRef.current) {
          cancelRenderTaskSafely(task);
        }
        activeContinuousTasksRef.current.clear();
      }
    };

    async function loadPdfDocument() {
      if (!pdfBlobUrl) {
        cancelAllActiveRenders();
        const prevDoc = pdfDocRef.current;
        const prevTask = loadingTaskRef.current;
        pdfDocRef.current = null;
        loadingTaskRef.current = null;
        setPdfDoc(null);
        if (prevTask || prevDoc) {
          await destroyPdfSafely(prevTask, prevDoc);
        }
        return;
      }

      setIsLoadingDoc(true);
      setPdfError(null);

      try {
        const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
        if (cancelled) return;

        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

        // Read raw Uint8Array directly so iOS Safari workers never choke on blob: URLs
        const response = await fetch(pdfBlobUrl, { signal: fetchAbort.signal });
        if (!response.ok) {
          throw new Error(`Could not read cached PDF (${response.status})`);
        }
        const arrayBuffer = await response.arrayBuffer();
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(arrayBuffer),
          useSystemFonts: true
        });
        activeLoadingTask = loadingTask;

        loadedDoc = await loadingTask.promise;
        if (cancelled) {
          await destroyPdfSafely(loadingTask, loadedDoc);
          return;
        }

        if (pdfDocRef.current && pdfDocRef.current !== loadedDoc) {
          cancelAllActiveRenders();
          await destroyPdfSafely(loadingTaskRef.current, pdfDocRef.current);
        }

        pdfDocRef.current = loadedDoc;
        loadingTaskRef.current = loadingTask;
        setPdfDoc(loadedDoc);
        pageTextCacheRef.current.clear();

        const numPages = Math.max(1, loadedDoc.numPages || 1);
        setTotalPages(numPages);
        setCurrentPage(prev => Math.min(Math.max(1, prev), numPages));

        // Measure page 1 aspect ratio so Continuous Scroll placeholders have zero layout shift
        try {
          const p1 = await loadedDoc.getPage(1);
          const vp1 = p1.getViewport({ scale: 1 });
          if (!cancelled && vp1.width > 0) {
            setDefaultAspectRatio(vp1.height / vp1.width);
          }
        } catch {
          // Keep default US Letter ratio
        }

        // Resolve embedded PDF Table of Contents / Outline asynchronously
        try {
          const rawOutline = await loadedDoc.getOutline();
          if (!cancelled && Array.isArray(rawOutline) && rawOutline.length > 0) {
            const flattened: PdfOutlineItem[] = [];
            let seq = 0;

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const resolveDestPage = async (dest: any): Promise<number | null> => {
              try {
                let explicit = dest;
                if (typeof dest === 'string') {
                  explicit = await loadedDoc.getDestination(dest);
                }
                if (Array.isArray(explicit) && explicit[0]) {
                  if (typeof explicit[0] === 'number') {
                    return explicit[0] + 1;
                  }
                  const idx = await loadedDoc.getPageIndex(explicit[0]);
                  return idx + 1;
                }
              } catch {
                // Ignore unresolvable outline destination
              }
              return null;
            };

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const walkOutline = async (items: any[], depth: number) => {
              for (const item of items) {
                if (cancelled || flattened.length >= 250) return;
                const pageNum = item?.dest ? await resolveDestPage(item.dest) : null;
                flattened.push({
                  id: `ol-${seq++}`,
                  title: String(item?.title || 'Untitled Section').trim(),
                  pageNumber: pageNum,
                  depth
                });
                if (Array.isArray(item?.items) && item.items.length > 0 && depth < 3) {
                  await walkOutline(item.items, depth + 1);
                }
              }
            };

            await walkOutline(rawOutline, 0);
            if (!cancelled) setOutlineItems(flattened);
          }
        } catch {
          // PDF has no outline — graceful empty state
        }

        initialScrollPendingRef.current = true;
        setDocReadyVersion(v => v + 1);
      } catch (err: unknown) {
        if (!cancelled && !isExpectedPdfTeardownError(err)) {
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
      fetchAbort.abort();
      cancelAllActiveRenders();
      if (pdfDocRef.current === loadedDoc) {
        pdfDocRef.current = null;
      }
      if (loadingTaskRef.current === activeLoadingTask) {
        loadingTaskRef.current = null;
      }
      if (activeLoadingTask || loadedDoc) {
        void destroyPdfSafely(activeLoadingTask, loadedDoc);
      }
    };
  }, [pdfBlobUrl, retryNonce]);

  // Persist reading progress + true totalPages only once the PDF document has resolved its real page count.
  // Skipped while previewing a highlight jump so the saved position is never clobbered.
  useEffect(() => {
    if (previewReturnPage !== null) return;
    const canPersist =
      book.id === 'demo-pdf-1' ? totalPages > 0 : docReadyVersion > 0 && totalPages > 0;
    if (canPersist) {
      onUpdateProgressRef.current(
        Math.min(1, currentPage / totalPages),
        currentPage,
        totalPages
      );
    }
  }, [currentPage, totalPages, docReadyVersion, book.id, previewReturnPage]);

  // Capture up to 3 spoiler-free quotes from the last 2–3 pages read (<= currentPage)
  useEffect(() => {
    if (!pdfBlobUrl || !pdfDoc || isLoadingPdf || isLoadingDoc) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const activeDoc = pdfDocRef.current;
      if (isPdfDocDestroyed(activeDoc) || cancelled || !onCacheRecentQuotesRef.current) return;
      const endPage = Math.min(Math.max(1, currentPage), activeDoc.numPages || 1);
      const startPage = Math.max(1, endPage - 2);
      const sources: Array<{ text: string; locationLabel: string }> = [];
      for (let p = startPage; p <= endPage; p += 1) {
        if (cancelled || isPdfDocDestroyed(activeDoc)) return;
        try {
          const page = await activeDoc.getPage(p);
          if (cancelled || isPdfDocDestroyed(activeDoc)) return;
          const text = await extractPagePlainText(page);
          if (text) sources.push({ text, locationLabel: `Page ${p}` });
        } catch {
          // Ignore expected teardown errors when navigating Home rapidly
        }
      }
      if (cancelled || !sources.length) return;
      const quotes = extractMemorableQuotes(sources, 3);
      if (quotes.length) onCacheRecentQuotesRef.current?.(book.id, quotes);
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pdfBlobUrl, pdfDoc, docReadyVersion, currentPage, isLoadingPdf, isLoadingDoc, book.id]);

  // Compute target CSS width for canvas rendering (shared between single & continuous scroll modes)
  const targetCanvasWidth = useMemo(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 375;
    const horizPad = vw < 640 ? 16 : 48;
    const availWidth = Math.max(260, (containerWidth || vw) - horizPad);
    const maxReadableWidth = Math.min(availWidth, 920);
    return Math.max(240, maxReadableWidth * zoomLevel);
  }, [containerWidth, zoomLevel]);

  // Extract current page text (for Text Reflow View & Gemini Ask AI)
  useEffect(() => {
    if (!pdfBlobUrl || !pdfDoc || isLoadingPdf || isLoadingDoc) return;
    let cancelled = false;

    async function loadActivePageText() {
      const activeDoc = pdfDocRef.current;
      if (isPdfDocDestroyed(activeDoc)) return;
      const safePage = Math.min(Math.max(1, currentPage), activeDoc.numPages || 1);

      const cached = pageTextCacheRef.current.get(safePage);
      if (cached !== undefined) {
        setPageText(cached);
        return;
      }

      try {
        const page = await activeDoc.getPage(safePage);
        if (cancelled || isPdfDocDestroyed(activeDoc)) return;
        const extracted = await extractPagePlainText(page);
        if (!cancelled) {
          pageTextCacheRef.current.set(safePage, extracted);
          setPageText(extracted);
        }
      } catch {
        if (!cancelled) setPageText('');
      }
    }

    loadActivePageText();
    return () => {
      cancelled = true;
    };
  }, [pdfBlobUrl, pdfDoc, docReadyVersion, currentPage, isLoadingPdf, isLoadingDoc]);

  // Single-page Canvas renderer (active when viewMode === 'canvas' && layoutMode === 'single')
  useEffect(() => {
    if (
      !pdfBlobUrl ||
      isPdfDocDestroyed(pdfDoc) ||
      isLoadingPdf ||
      isLoadingDoc ||
      viewMode !== 'canvas' ||
      layoutMode !== 'single'
    ) {
      return;
    }
    let cancelled = false;

    async function renderSinglePage() {
      const activeDoc = pdfDocRef.current;
      const canvas = canvasRef.current;
      if (isPdfDocDestroyed(activeDoc) || !canvas) return;

      const safePageNum = Math.min(Math.max(1, currentPage), activeDoc.numPages || 1);
      setIsRenderingPage(true);

      try {
        const page = await activeDoc.getPage(safePageNum);
        if (cancelled || isPdfDocDestroyed(activeDoc)) return;

        if (renderTaskRef.current) {
          const prevTask = renderTaskRef.current;
          renderTaskRef.current = null;
          await cancelAndAwaitRenderTaskSafely(prevTask);
          if (cancelled || isPdfDocDestroyed(activeDoc)) return;
        }

        const targetCanvas = canvasRef.current;
        if (!targetCanvas || cancelled) return;
        const ctx = targetCanvas.getContext('2d', { alpha: false });
        if (!ctx) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const cssScale = Math.max(0.35, targetCanvasWidth / Math.max(1, baseViewport.width));
        const viewport = page.getViewport({ scale: cssScale });

        const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
        const pixelCapDpr = Math.sqrt(
          MAX_SINGLE_CANVAS_PIXELS / Math.max(1, viewport.width * viewport.height)
        );
        const outputScale = Math.max(1, Math.min(rawDpr, pixelCapDpr));

        targetCanvas.width = Math.max(1, Math.floor(viewport.width * outputScale));
        targetCanvas.height = Math.max(1, Math.floor(viewport.height * outputScale));
        targetCanvas.style.width = `${Math.floor(viewport.width)}px`;
        targetCanvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);

        const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;
        const renderTask = page.render({ canvas: targetCanvas, canvasContext: ctx, viewport, transform });
        renderTaskRef.current = renderTask;

        try {
          await renderTask.promise;
        } finally {
          if (renderTaskRef.current === renderTask) {
            renderTaskRef.current = null;
          }
        }
      } catch (err: unknown) {
        if (!cancelled && !isPdfDocDestroyed(activeDoc) && !isExpectedPdfTeardownError(err)) {
          console.error('PDF page render error:', err);
        }
      } finally {
        if (!cancelled) {
          setIsRenderingPage(false);
        }
      }
    }

    renderSinglePage();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        const prevTask = renderTaskRef.current;
        renderTaskRef.current = null;
        cancelRenderTaskSafely(prevTask);
      }
    };
  }, [
    pdfBlobUrl,
    pdfDoc,
    docReadyVersion,
    currentPage,
    targetCanvasWidth,
    viewMode,
    layoutMode,
    isLoadingPdf,
    isLoadingDoc
  ]);

  // Continuous Vertical Scroll: IntersectionObserver for lazy page rendering + scrollend active-page tracking
  const registerSlotEl = useCallback((pageNumber: number, el: HTMLDivElement | null) => {
    if (el) slotElsRef.current.set(pageNumber, el);
    else slotElsRef.current.delete(pageNumber);
  }, []);

  useEffect(() => {
    if (
      !pdfBlobUrl ||
      isPdfDocDestroyed(pdfDoc) ||
      viewMode !== 'canvas' ||
      layoutMode !== 'scroll' ||
      isLoadingPdf ||
      isLoadingDoc
    ) {
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    const startPage = currentPageRef.current;
    // Jump once to saved resume page when opening or switching into Continuous Scroll
    let jumpRafId: number | null = null;
    if (initialScrollPendingRef.current && startPage > 1) {
      initialScrollPendingRef.current = false;
      jumpRafId = requestAnimationFrame(() => {
        const el = slotElsRef.current.get(startPage);
        el?.scrollIntoView({ behavior: 'auto', block: 'start' });
      });
    } else {
      initialScrollPendingRef.current = false;
    }

    // Track which pages are near the scroll viewport (render only nearby canvases, unload distant ones)
    const activeSet = new Set<number>([
      Math.max(1, startPage - 1),
      startPage,
      Math.min(totalPages, startPage + 1)
    ]);

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        entries => {
          let changed = false;
          for (const entry of entries) {
            const p = Number((entry.target as HTMLElement).dataset.pdfPage);
            if (!p) continue;
            if (entry.isIntersecting) {
              if (!activeSet.has(p)) {
                activeSet.add(p);
                changed = true;
              }
            } else {
              if (activeSet.has(p)) {
                activeSet.delete(p);
                changed = true;
              }
            }
          }
          if (changed) {
            setVisiblePages(new Set(activeSet));
          }
        },
        { root: container, rootMargin: '550px 0px' }
      );

      for (const el of slotElsRef.current.values()) {
        io.observe(el);
      }
    }

    // Defer active-page persistence until scrolling settles via scrollend (+ debounced fallback)
    const updateActivePageFromScroll = () => {
      const containerRect = container.getBoundingClientRect();
      const midY = containerRect.top + containerRect.height * 0.42;
      let bestPage = currentPageRef.current;
      let bestDist = Infinity;

      for (const [pageNum, el] of slotElsRef.current.entries()) {
        const r = el.getBoundingClientRect();
        const pageMid = r.top + r.height / 2;
        const dist = Math.abs(pageMid - midY);
        if (dist < bestDist) {
          bestDist = dist;
          bestPage = pageNum;
        }
      }
      if (bestPage >= 1 && bestPage <= totalPages) {
        setCurrentPage(bestPage);
      }
    };

    const detachScrollEnd = attachScrollEndListener(container, updateActivePageFromScroll, 150);

    return () => {
      if (jumpRafId !== null) cancelAnimationFrame(jumpRafId);
      io?.disconnect();
      detachScrollEnd();
    };
  }, [pdfBlobUrl, pdfDoc, docReadyVersion, viewMode, layoutMode, totalPages, isLoadingPdf, isLoadingDoc]);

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

  // Page highlights & inline highlighting in Text Reflow Mode
  const currentPageHighlights = useMemo(
    () =>
      highlights.filter(
        h => h.bookId === book.id && (h.pageNumber === undefined || h.pageNumber === currentPage)
      ),
    [highlights, book.id, currentPage]
  );

  useEffect(() => {
    const el = textArticleRef.current;
    if (viewMode !== 'text' || !el || !pageText) return;

    applySemanticHighlightsToContainer(el, currentPageHighlights);

    if (activeSearchTerm.trim().length >= 2) {
      const { scrollToFirst } = applySearchHighlightToContainer(el, activeSearchTerm);
      const t = setTimeout(scrollToFirst, 50);
      return () => {
        clearTimeout(t);
        clearSearchHighlights(el);
      };
    }

    clearSearchHighlights(el);
    return () => {
      clearSearchHighlights(el);
    };
  }, [viewMode, pageText, currentPage, currentPageHighlights, activeSearchTerm]);

  // Async non-blocking In-PDF Search (caches page text and yields to main thread)
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!showSearchBar || q.length < 2 || isPdfDocDestroyed(pdfDoc)) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      const activeDoc = pdfDocRef.current;
      if (isPdfDocDestroyed(activeDoc)) return;

      setIsSearchingPdf(true);
      const found: PdfSearchHit[] = [];
      const pagesCount = Math.min(activeDoc.numPages || 0, 400);

      for (let p = 1; p <= pagesCount; p++) {
        if (cancelled || isPdfDocDestroyed(activeDoc)) return;
        let text = pageTextCacheRef.current.get(p);
        if (text === undefined) {
          try {
            const page = await activeDoc.getPage(p);
            if (cancelled || isPdfDocDestroyed(activeDoc)) return;
            text = await extractPagePlainText(page);
            pageTextCacheRef.current.set(p, text);
          } catch {
            text = '';
          }
          // Yield to keep mobile UI & input silky responsive on long PDFs
          if (p % 4 === 0) await yieldToMain();
        }

        const lower = text.toLowerCase();
        const firstIdx = lower.indexOf(q);
        if (firstIdx !== -1) {
          let count = 0;
          let cur = firstIdx;
          while (cur !== -1 && count < 99) {
            count++;
            cur = lower.indexOf(q, cur + q.length);
          }
          const start = Math.max(0, firstIdx - 38);
          const end = Math.min(text.length, firstIdx + q.length + 64);
          const snippet = `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\n/g, ' ')}${
            end < text.length ? '…' : ''
          }`;
          found.push({ pageNumber: p, snippet, matchCount: count });
        }
      }

      if (!cancelled) {
        setSearchHits(found);
        setIsSearchingPdf(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, showSearchBar, pdfDoc, docReadyVersion]);

  // Unified page navigation helper (works identically in Scroll, Single, and Text views)
  const goToPage = useCallback(
    (targetPage: number) => {
      const clamped = Math.min(Math.max(1, targetPage), Math.max(1, totalPages));
      setCurrentPage(clamped);
      setActiveHighlight(null);
      setActiveHighlightPos(null);

      if (viewMode === 'canvas' && layoutMode === 'scroll' && pdfBlobUrl) {
        const slotEl = slotElsRef.current.get(clamped);
        if (slotEl) {
          slotEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } else {
        containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [totalPages, viewMode, layoutMode, pdfBlobUrl]
  );

  const goToPrevPage = useCallback(() => {
    if (currentPage > 1) goToPage(currentPage - 1);
  }, [currentPage, goToPage]);

  const goToNextPage = useCallback(() => {
    if (currentPage < totalPages) goToPage(currentPage + 1);
  }, [currentPage, totalPages, goToPage]);

  // Bookmark toggle for current page
  const currentPageBookmark = useMemo(
    () => bookmarks.find(b => Number(b.location) === currentPage),
    [bookmarks, currentPage]
  );

  const handleToggleCurrentBookmark = () => {
    if (currentPageBookmark && onDeleteBookmark) {
      onDeleteBookmark(currentPageBookmark.id);
      return;
    }
    if (onToggleBookmark) {
      const excerpt = pageText
        ? pageText.split('\n')[0].trim().slice(0, 42)
        : '';
      onToggleBookmark({
        bookId: book.id,
        title: excerpt ? `Page ${currentPage} — ${excerpt}` : `Page ${currentPage}`,
        location: currentPage
      });
    }
  };

  // Keyboard navigation + Ctrl+F in-PDF search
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
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowSearchBar(true);
        setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goToNextPage, goToPrevPage]);

  // Touch swipe (Single-Page mode) + 2-finger pinch-to-zoom (Canvas modes)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && viewMode === 'canvas') {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartRef.current = { distance: Math.hypot(dx, dy), startZoom: zoomLevel };
      touchStartRef.current = null;
      return;
    }
    if (e.touches.length !== 1 || zoomLevel > 1.05 || layoutMode === 'scroll') return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (pinchStartRef.current && e.touches.length < 2) {
      if (e.changedTouches.length >= 1 && e.touches.length === 1) {
        const dx = e.changedTouches[0].clientX - e.touches[0].clientX;
        const dy = e.changedTouches[0].clientY - e.touches[0].clientY;
        const endDist = Math.hypot(dx, dy);
        const ratio = endDist / Math.max(10, pinchStartRef.current.distance);
        if (Math.abs(ratio - 1) > 0.12) {
          const nextZoom = Math.min(
            2.5,
            Math.max(0.75, Math.round(pinchStartRef.current.startZoom * ratio * 4) / 4)
          );
          setZoomLevel(nextZoom);
        }
      }
      pinchStartRef.current = null;
      return;
    }

    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1 || zoomLevel > 1.05 || layoutMode === 'scroll') {
      return;
    }
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.time;
    if (dt < 550 && Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0) goToNextPage();
      else goToPrevPage();
    }
  };

  // Selection handler (Text Reflow View — desktop mouseUp + mobile long-press selectionchange)
  const handleSelectionChange = useCallback(() => {
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.toString().trim().length > 0) {
      const container = containerRef.current;
      if (container && selection.anchorNode && !container.contains(selection.anchorNode)) {
        return;
      }
      const text = selection.toString().trim();
      try {
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        setActiveHighlight(null);
        setActiveHighlightPos(null);
        setSelectedText(text);
        setSelectionPos(clampFloatingToolbarPosition(rect));
      } catch {
        setSelectedText('');
        setSelectionPos(null);
      }
    } else {
      setSelectedText('');
      setSelectionPos(null);
    }
  }, []);

  useEffect(() => {
    if (viewMode !== 'text') return;
    let rafId: number | null = null;
    const onSel = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(handleSelectionChange);
    };
    document.addEventListener('selectionchange', onSel);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      document.removeEventListener('selectionchange', onSel);
    };
  }, [viewMode, handleSelectionChange]);

  const handleCreateHighlight = (color: HighlightColor) => {
    if (!selectedText) return;
    onAddHighlight({
      bookId: book.id,
      text: selectedText,
      color,
      pageNumber: currentPage,
      tags: ['pdf']
    });
    setSelectedText('');
    setSelectionPos(null);
    window.getSelection()?.removeAllRanges();
  };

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
    setSelectionPos(null);
    setActiveHighlight(null);
    setActiveHighlightPos(null);
    window.getSelection()?.removeAllRanges();
  };

  const handleCommitPageInput = () => {
    const parsed = parseInt(pageInput, 10);
    setPageInputDraft(null);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= totalPages) {
      goToPage(parsed);
    }
  };

  // Interactive tap on inline highlight <mark> OR center-tap to toggle Focus Mode HUD
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerTapRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
  };

  const handleViewportClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // 1. Tapped an existing saved highlight inside Text Reflow View
    const markEl = target.closest('mark[data-highlight-id]') as HTMLElement | null;
    if (markEl) {
      const hlId = markEl.dataset.highlightId;
      const found = currentPageHighlights.find(h => h.id === hlId);
      if (found) {
        e.stopPropagation();
        setSelectedText('');
        setSelectionPos(null);
        setActiveHighlight(found);
        setActiveHighlightPos(clampFloatingToolbarPosition(markEl.getBoundingClientRect()));
        return;
      }
    }

    if (activeHighlight) {
      setActiveHighlight(null);
      setActiveHighlightPos(null);
    }

    if (activeDrawer !== 'none') {
      setActiveDrawer('none');
      return;
    }

    // 2. Center tap in Focus Mode toggles translucent HUD
    if (isImmersiveMode) {
      if (target.closest('button, a, input, select, textarea, label')) return;
      const sel = window.getSelection();
      if (sel && sel.toString().trim().length > 0) return;

      const start = pointerTapRef.current;
      if (start) {
        const dx = Math.abs(e.clientX - start.x);
        const dy = Math.abs(e.clientY - start.y);
        const dt = Date.now() - start.time;
        if (dx > 12 || dy > 12 || dt > 320) return;
      }

      if (focusHudVisible) {
        setFocusHudOpen(false);
        if (focusHudTimerRef.current) clearTimeout(focusHudTimerRef.current);
      } else {
        revealFocusHud(false);
      }
    }
  };

  const pageNumbers = useMemo(
    () => Array.from({ length: totalPages }, (_, i) => i + 1),
    [totalPages]
  );

  const pdfReadableText = useMemo(() => {
    if (pageText.trim()) return pageText;
    if (!pdfBlobUrl && book.id === 'demo-pdf-1') {
      return 'A system is an interconnected set of elements coherently organized in a way that achieves something. Notice that the definition consists of three kinds of things: elements, interconnections, and purpose. Feedback loops can be either balancing or reinforcing. When leverage points are identified correctly, subtle changes produce profound systemic outcomes.';
    }
    return '';
  }, [pageText, pdfBlobUrl, book.id]);

  const pdfSegments = useMemo(
    () => segmentTextForReadAloud(pdfReadableText),
    [pdfReadableText]
  );

  const readAloud = useReadAloud({
    bookTitle: book.title,
    bookAuthor: book.author,
    bookCoverUrl: book.coverUrl,
    sectionLabel: `Page ${currentPage} of ${totalPages}`,
    segments: pdfSegments,
    highlightContainerRef: textArticleRef,
    canAdvanceSection: currentPage < totalPages,
    onAdvanceSection: () => {
      if (currentPage < totalPages) goToPage(currentPage + 1);
    },
  });

  // Reusable toolbar controls (rendered inline normally, or inside translucent Focus Mode HUD)
  const renderToolbarControls = (inHud: boolean) => (
    <div className="flex items-center justify-between gap-1.5 w-full min-w-0">
      {/* Left: Canvas/Text + Scroll/Page + Zoom + Night */}
      <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
        {inHud && onBackToLibrary && (
          <button
            type="button"
            onClick={onBackToLibrary}
            className="touch-target sm:min-w-0 sm:min-h-0 flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] hover:border-[var(--accent)] text-[11px] font-medium shrink-0 transition-colors"
            aria-label="Back to Library"
            title="Back to Library"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>Home</span>
          </button>
        )}

        {inHud && (
          <span className="hidden md:inline text-xs font-semibold truncate max-w-[160px] mr-1">
            {book.title}
          </span>
        )}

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

        {/* Continuous Scroll vs Single-Page Toggle (Canvas mode) */}
        {pdfBlobUrl && viewMode === 'canvas' && (
          <button
            type="button"
            onClick={() => handleSetLayoutMode(layoutMode === 'scroll' ? 'single' : 'scroll')}
            className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition-colors shrink-0 ${
              layoutMode === 'scroll'
                ? 'bg-purple-950/50 border-purple-700/50 text-purple-200'
                : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
            title={
              layoutMode === 'scroll'
                ? 'Continuous Vertical Scroll (Click for Single-Page Swipe)'
                : 'Single-Page Swipe (Click for Continuous Scroll)'
            }
            aria-label="Toggle Scroll or Single Page Mode"
          >
            {layoutMode === 'scroll' ? (
              <>
                <Rows3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline">Scroll</span>
              </>
            ) : (
              <>
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline">Single</span>
              </>
            )}
          </button>
        )}

        {/* Zoom Controls */}
        {hasRenderablePdf && viewMode === 'canvas' && (
          <div className="flex items-center gap-0.5 bg-[var(--bg-primary)] px-0.5 py-0.5 rounded-lg border border-[var(--border-subtle)] shrink-0">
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
              className="font-mono text-[10px] sm:text-[11px] text-[var(--text-muted)] hover:text-[var(--text-normal)] px-1 min-w-[36px] text-center"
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

        {/* Night Paper Invert Filter */}
        {hasRenderablePdf && viewMode === 'canvas' && (
          <button
            type="button"
            onClick={() => setNightPaper(prev => !prev)}
            className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
              nightPaper
                ? 'bg-purple-950/60 border-purple-600/50 text-purple-300'
                : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
            title={
              nightPaper
                ? 'Switch to Original White Paper'
                : 'Dark-Moon Invert Filter for Night Reading'
            }
            aria-label="Toggle night paper filter"
          >
            {nightPaper ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {/* Right: Read Aloud + Search + Bookmark + Outline/Bookmarks + Ask AI + Download + Focus */}
      <div className="flex items-center gap-1 shrink-0">
        {hasRenderablePdf && pdfSegments.length > 0 && (
          <button
            type="button"
            aria-pressed={readAloud.isOpen}
            onClick={() => {
              if (readAloud.isOpen) readAloud.togglePlayPause();
              else readAloud.openAndPlay();
            }}
            className={`p-1.5 rounded-lg transition-colors flex items-center gap-1 ${
              readAloud.isOpen
                ? 'bg-purple-600 text-white shadow-xs'
                : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-purple-300'
            }`}
            title={readAloud.isPlaying ? 'Pause Read-Aloud TTS' : 'Listen to PDF Page (AI Read-Aloud TTS)'}
            aria-label="Read Aloud TTS"
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden lg:inline text-[11px] font-medium">
              {readAloud.isPlaying ? 'Listening' : 'Listen'}
            </span>
          </button>
        )}

        {pdfBlobUrl && (
          <button
            type="button"
            onClick={() => {
              setShowSearchBar(prev => {
                const next = !prev;
                if (next) setTimeout(() => searchInputRef.current?.focus(), 40);
                else setActiveSearchTerm('');
                return next;
              });
              setActiveDrawer('none');
            }}
            className={`p-1.5 rounded-lg transition-colors ${
              showSearchBar
                ? 'bg-[var(--accent)] text-white'
                : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
            title="Search inside PDF (Ctrl+F)"
            aria-label="Search inside PDF"
          >
            <Search className="w-3.5 h-3.5" />
          </button>
        )}

        {onToggleBookmark && hasRenderablePdf && (
          <button
            type="button"
            onClick={handleToggleCurrentBookmark}
            className={`p-1.5 rounded-lg transition-colors ${
              currentPageBookmark
                ? 'text-amber-400 bg-amber-950/50'
                : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
            title={currentPageBookmark ? 'Remove Page Bookmark' : `Bookmark Page ${currentPage}`}
            aria-label={currentPageBookmark ? 'Remove Page Bookmark' : 'Bookmark Current Page'}
          >
            <Bookmark
              className="w-3.5 h-3.5"
              fill={currentPageBookmark ? 'currentColor' : 'none'}
            />
          </button>
        )}

        {hasRenderablePdf && (
          <button
            type="button"
            onClick={() => {
              setActiveDrawer(prev => (prev === 'outline' ? 'none' : 'outline'));
            }}
            className={`p-1.5 rounded-lg transition-colors ${
              activeDrawer === 'outline'
                ? 'bg-[var(--accent)] text-white'
                : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
            title="Outline & Bookmarks"
            aria-label="Outline and Bookmarks"
          >
            <List className="w-3.5 h-3.5" />
          </button>
        )}

        {onOpenAskAi && (
          <button
            type="button"
            onClick={() =>
              onOpenAskAi(selectedText || (pageText ? pageText.slice(0, 1800) : undefined))
            }
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-purple-950/60 border border-purple-700/50 text-purple-300 hover:text-white hover:bg-purple-900/60 text-xs font-medium transition-colors"
            title="Ask Gemini AI about this PDF page"
          >
            <Sparkles className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
            <span className="hidden sm:inline">Ask AI</span>
          </button>
        )}

        {pdfBlobUrl && !inHud && (
          <>
            <a
              href={pdfBlobUrl}
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)] transition-colors"
              title="Open PDF in browser tab"
              aria-label="Open PDF in new tab"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href={pdfBlobUrl}
              download={`${book.title}.pdf`}
              className="hidden sm:inline-flex p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)] transition-colors"
              title="Download PDF"
              aria-label="Download PDF"
            >
              <Download className="w-3.5 h-3.5" />
            </a>
          </>
        )}

        {/* Single Unified Focus Mode Toggle */}
        {onToggleImmersiveMode && (
          <button
            type="button"
            onClick={onToggleImmersiveMode}
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors ${
              isImmersiveMode
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
                : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-emerald-400'
            }`}
            title={isImmersiveMode ? 'Exit Focus Mode (Esc)' : 'Enter Full-Bleed Focus Mode'}
            aria-label={isImmersiveMode ? 'Exit Focus Mode' : 'Enter Focus Mode'}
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
      </div>
    </div>
  );

  return (
    <div className="flex flex-col h-full bg-[var(--surface-pane)] text-[var(--text-normal)] relative overflow-hidden">
      {previewReturnPage !== null && (
        <HighlightPreviewPill
          viewingLabel={`Viewing highlight · Page ${currentPage}`}
          returnLabel={`Return to Page ${previewReturnPage}`}
          onReturn={() => {
            const back = previewReturnPage;
            setPreviewReturnPage(null);
            goToPage(back);
          }}
          onStay={() => setPreviewReturnPage(null)}
        />
      )}
      {/* Compact Normal PDF Toolbar (completely hidden in Focus Mode) */}
      {!isImmersiveMode && (
        <div className="px-2 sm:px-4 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center text-xs shrink-0 z-20">
          {renderToolbarControls(false)}
        </div>
      )}

      {/* Focus Mode Floating Top HUD (Tap center of page to toggle) */}
      {isImmersiveMode && focusHudVisible && (
        <div className="absolute top-0 inset-x-0 safe-top px-2.5 sm:px-4 py-2 bg-[var(--bg-secondary)]/92 backdrop-blur-md border-b border-[var(--border-subtle)] shadow-xl z-30 animate-in fade-in slide-in-from-top-2 duration-150">
          {renderToolbarControls(true)}
        </div>
      )}

      {/* In-PDF Search Bar */}
      {showSearchBar && (!isImmersiveMode || focusHudVisible) && (
        <div
          className={`px-3 py-2 bg-[var(--bg-secondary)]/95 backdrop-blur-md border-b border-[var(--border-subtle)] text-xs z-30 space-y-2 ${
            isImmersiveMode ? 'absolute top-12 inset-x-0 shadow-xl' : 'shrink-0'
          }`}
        >
          <div className="flex items-center gap-2 max-w-2xl mx-auto">
            <Search className="w-3.5 h-3.5 text-[var(--text-faint)] shrink-0" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={e => {
                const nextVal = e.target.value;
                setSearchQuery(nextVal);
                setActiveSearchTerm(nextVal);
                if (nextVal.trim().length < 2) {
                  setSearchHits([]);
                  setIsSearchingPdf(false);
                }
              }}
              placeholder="Search text across PDF pages..."
              className="flex-1 bg-[var(--bg-primary)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1 text-base sm:text-xs text-[var(--text-normal)] focus:outline-none focus:border-[var(--accent)]"
            />
            {isSearchingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)] shrink-0" />
            ) : (
              searchQuery.trim().length >= 2 && (
                <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0">
                  {searchHits.reduce((acc, h) => acc + h.matchCount, 0)} hits
                </span>
              )
            )}
            <button
              type="button"
              onClick={() => {
                setShowSearchBar(false);
                setSearchQuery('');
                setActiveSearchTerm('');
                setSearchHits([]);
              }}
              className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)]"
              aria-label="Close PDF search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {searchQuery.trim().length >= 2 && !isSearchingPdf && (
            <div className="max-w-2xl mx-auto max-h-44 overflow-y-auto space-y-1">
              {searchHits.length > 0 ? (
                searchHits.slice(0, 25).map(hit => (
                  <button
                    key={hit.pageNumber}
                    type="button"
                    onClick={() => {
                      setActiveSearchTerm(searchQuery.trim());
                      goToPage(hit.pageNumber);
                      if (isImmersiveMode) revealFocusHud(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg border transition-colors ${
                      hit.pageNumber === currentPage
                        ? 'bg-purple-950/40 border-purple-700/50'
                        : 'bg-[var(--bg-primary)]/70 border-[var(--border-subtle)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span>Page {hit.pageNumber}</span>
                      <span className="font-mono text-[10px] text-amber-400 shrink-0">
                        {hit.matchCount}×
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">
                      {hit.snippet}
                    </p>
                  </button>
                ))
              ) : (
                <p className="text-center text-[11px] text-[var(--text-faint)] py-2">
                  No embedded text matches found in this PDF.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2-Tab Responsive Outline (TOC) & Bookmarks Drawer */}
      {activeDrawer === 'outline' && (
        <div className="absolute top-12 inset-x-3 sm:inset-x-auto sm:right-4 sm:w-80 max-h-[70dvh] bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] rounded-xl shadow-2xl p-3 z-40 space-y-2.5 text-xs flex flex-col animate-in fade-in zoom-in-95">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <div className="flex items-center bg-[var(--bg-primary)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setDrawerTab('outline')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  drawerTab === 'outline'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                }`}
              >
                Outline ({outlineItems.length})
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('bookmarks')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  drawerTab === 'bookmarks'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                }`}
              >
                Bookmarks ({bookmarks.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setActiveDrawer('none')}
              className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)]"
              aria-label="Close drawer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {drawerTab === 'outline' ? (
            <div className="overflow-y-auto space-y-1 flex-1 pr-1">
              {outlineItems.length > 0 ? (
                outlineItems.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!item.pageNumber}
                    onClick={() => {
                      if (item.pageNumber) {
                        goToPage(item.pageNumber);
                        setActiveDrawer('none');
                      }
                    }}
                    style={{ paddingLeft: `${10 + item.depth * 14}px` }}
                    className={`w-full text-left pr-2.5 py-2 rounded-lg text-xs transition-colors flex items-center justify-between gap-2 ${
                      item.pageNumber === currentPage
                        ? 'bg-[var(--accent)] text-white font-semibold'
                        : 'text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] disabled:opacity-50'
                    }`}
                  >
                    <span className="truncate">{item.title}</span>
                    {item.pageNumber && (
                      <span className="text-[10px] opacity-75 font-mono shrink-0">
                        p.{item.pageNumber}
                      </span>
                    )}
                  </button>
                ))
              ) : (
                <div className="py-6 text-center space-y-1.5 text-[var(--text-muted)]">
                  <p className="text-xs font-medium">No embedded outline in this PDF</p>
                  <p className="text-[11px] text-[var(--text-faint)]">
                    Use Bookmarks or Search to jump straight to key pages.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-y-auto space-y-1.5 flex-1 pr-1">
              {bookmarks.length > 0 ? (
                bookmarks.map(bm => (
                  <div
                    key={bm.id}
                    className="flex items-center gap-1.5 rounded-lg bg-[var(--bg-primary)]/70 border border-[var(--border-subtle)] px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const p = Number(bm.location);
                        if (!Number.isNaN(p) && p >= 1) {
                          goToPage(p);
                          setActiveDrawer('none');
                        }
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="font-medium text-xs truncate text-[var(--text-normal)]">
                        {bm.title}
                      </div>
                      <div className="text-[10px] text-[var(--text-faint)]">
                        {new Date(bm.createdAt).toLocaleDateString()}
                      </div>
                    </button>
                    {onDeleteBookmark && (
                      <button
                        type="button"
                        onClick={() => onDeleteBookmark(bm.id)}
                        className="p-1 rounded text-[var(--text-faint)] hover:text-rose-400 hover:bg-rose-950/40"
                        aria-label="Delete bookmark"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <div className="py-6 text-center space-y-2">
                  <p className="text-xs text-[var(--text-muted)]">No bookmarks yet.</p>
                  {onToggleBookmark && (
                    <button
                      type="button"
                      onClick={handleToggleCurrentBookmark}
                      className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-medium"
                    >
                      Bookmark Page {currentPage}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Floating Selection Tooltip (Text View — viewport-clamped for mobile & desktop) */}
      {selectionPos && selectedText && (
        <div
          className={`fixed -translate-x-1/2 ${
            selectionPos.placement === 'above' ? '-translate-y-full' : ''
          } bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-xl shadow-2xl p-1.5 flex items-center gap-1.5 z-50 animate-in fade-in zoom-in-95`}
          style={{ left: `${selectionPos.x}px`, top: `${selectionPos.y}px` }}
        >
          {HIGHLIGHT_COLORS.map(c => (
            <button
              key={c.id}
              type="button"
              onClick={() => handleCreateHighlight(c.id)}
              title={`Highlight ${c.label}`}
              aria-label={`Highlight ${c.label}`}
              className={`w-5 h-5 rounded-full ${c.swatchClass} hover:scale-110 transition-transform`}
            />
          ))}
          <div className="w-px h-4 bg-[var(--border-subtle)] mx-0.5" />
          {onOpenAskAi && (
            <button
              type="button"
              onClick={() => onOpenAskAi(selectedText)}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium"
            >
              <Sparkles className="w-3 h-3" />
              <span>AI</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleExportQuote(selectedText)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--accent)] text-white text-xs font-medium"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            <span>Quote</span>
          </button>
          {onReflectInSolis && (
            <button
              type="button"
              onClick={() => {
                const text = selectedText.trim();
                setSelectedText('');
                setSelectionPos(null);
                window.getSelection()?.removeAllRanges();
                onReflectInSolis({
                  bookId: book.id,
                  bookTitle: book.title,
                  bookAuthor: book.author,
                  resumeSpot: `Page ${currentPage} of ${totalPages}`,
                  progressPct: Math.round((currentPage / Math.max(1, totalPages)) * 100),
                  quoteText: text,
                  quoteLocation: `Page ${currentPage}`,
                  source: 'selection',
                });
              }}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold"
              title="Write your thoughts about this passage in Solis"
            >
              <Feather className="w-3 h-3" aria-hidden="true" />
              <span>Solis</span>
            </button>
          )}
        </div>
      )}

      {/* Interactive Highlight Pill when tapping a saved inline highlight in Text Reflow View */}
      {activeHighlight && activeHighlightPos && (
        <div
          className={`fixed -translate-x-1/2 ${
            activeHighlightPos.placement === 'above' ? '-translate-y-full' : ''
          } bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-xl shadow-2xl p-1.5 flex items-center gap-1.5 z-50 animate-in fade-in zoom-in-95`}
          style={{ left: `${activeHighlightPos.x}px`, top: `${activeHighlightPos.y}px` }}
        >
          {onUpdateHighlight &&
            HIGHLIGHT_COLORS.map(c => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  const updated = { ...activeHighlight, color: c.id };
                  onUpdateHighlight(updated);
                  setActiveHighlight(updated);
                }}
                title={`Change highlight to ${c.label}`}
                aria-label={`Change highlight to ${c.label}`}
                className={`w-5 h-5 rounded-full ${c.swatchClass} transition-transform ${
                  activeHighlight.color === c.id
                    ? 'ring-2 ring-white scale-110'
                    : 'opacity-80 hover:scale-110'
                }`}
              />
            ))}
          <div className="w-px h-4 bg-[var(--border-subtle)] mx-0.5" />
          {onOpenAskAi && (
            <button
              type="button"
              onClick={() => {
                onOpenAskAi(activeHighlight.text);
                setActiveHighlight(null);
              }}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium"
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span>AI</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleExportQuote(activeHighlight.text)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--accent)] text-white text-xs font-medium"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            <span>Quote</span>
          </button>
          {onReflectInSolis && (
            <button
              type="button"
              onClick={() => {
                const quote = activeHighlight.text;
                const pg = activeHighlight.pageNumber || currentPage;
                setActiveHighlight(null);
                setActiveHighlightPos(null);
                onReflectInSolis({
                  bookId: book.id,
                  bookTitle: book.title,
                  bookAuthor: book.author,
                  resumeSpot: `Page ${pg} of ${totalPages}`,
                  progressPct: Math.round((currentPage / Math.max(1, totalPages)) * 100),
                  quoteText: quote,
                  quoteLocation: `Page ${pg}`,
                  source: 'selection',
                });
              }}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold"
              title="Reflect on this highlight in Solis"
            >
              <Feather className="w-3 h-3" aria-hidden="true" />
              <span>Solis</span>
            </button>
          )}
          {onDeleteHighlight && (
            <button
              type="button"
              onClick={() => {
                onDeleteHighlight(activeHighlight.id);
                setActiveHighlight(null);
                setActiveHighlightPos(null);
              }}
              className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-950/50 transition-colors"
              title="Delete Highlight"
              aria-label="Delete Highlight"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Main Scrollable PDF Viewport (100% full-bleed in Focus Mode) */}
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
              <h3 className="text-sm font-bold text-[var(--text-normal)]">
                Could not render PDF inline
              </h3>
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
          onPointerDown={handleViewportPointerDown}
          onClick={handleViewportClick}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onMouseUp={handleSelectionChange}
          className={`flex-1 overflow-auto bg-[var(--bg-primary)] relative overscroll-contain ${
            isImmersiveMode ? 'p-1.5 sm:p-5' : 'p-2 sm:p-5'
          } ${readAloud.isOpen ? 'lunaris-read-aloud-scrollpad' : ''}`}
        >
          {viewMode === 'canvas' || !pdfBlobUrl ? (
            layoutMode === 'scroll' && pdfBlobUrl && !isPdfDocDestroyed(pdfDoc) ? (
              /* Continuous Vertical Scroll Stack (Lazy-rendered per visible viewport window) */
              <div className="min-h-full flex flex-col items-center gap-3 sm:gap-5 pb-12">
                {pageNumbers.map(pageNum => (
                  <PdfContinuousPageSlot
                    key={`${book.id}-${docReadyVersion}-${pageNum}`}
                    pageNumber={pageNum}
                    pdfDoc={pdfDoc}
                    targetWidth={targetCanvasWidth}
                    defaultAspectRatio={defaultAspectRatio}
                    nightPaper={nightPaper}
                    isNearViewport={
                      visiblePages.has(pageNum) || Math.abs(pageNum - currentPage) <= 1
                    }
                    registerSlotEl={registerSlotEl}
                    activeRenderTasksRef={activeContinuousTasksRef}
                  />
                ))}
              </div>
            ) : (
              /* Single-Page Swipe Canvas View (or Demo PDF fallback) */
              <div className="min-h-full flex flex-col items-center justify-start">
                <div className="relative shadow-2xl rounded-lg border border-[var(--border-subtle)] bg-white overflow-hidden">
                  <canvas
                    ref={setSingleCanvasRef}
                    className={`block transition-opacity duration-150 ${
                      isRenderingPage ? 'opacity-60' : 'opacity-100'
                    }`}
                    style={nightPaper ? { filter: 'invert(0.92) hue-rotate(180deg)' } : undefined}
                  />
                  {isRenderingPage && (
                    <div className="absolute top-3 right-3 px-2 py-1 rounded-full bg-black/70 text-white text-[10px] font-mono flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>p.{currentPage}</span>
                    </div>
                  )}
                </div>
                {!isImmersiveMode && (
                  <p className="text-[10px] text-[var(--text-faint)] mt-3 mb-2 text-center">
                    Swipe left/right to turn pages • Switch to <strong>Scroll</strong> for continuous
                    reading or <strong>Text</strong> to highlight
                  </p>
                )}
              </div>
            )
          ) : (
            /* Mobile Reflow Text View with Interactive Inline Highlights */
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
                <div
                  ref={textArticleRef}
                  className="font-serif text-[15px] leading-7 text-[var(--text-normal)] whitespace-pre-line break-words"
                >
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
                The original PDF file for{' '}
                <strong className="text-[var(--text-normal)]">&ldquo;{book.title}&rdquo;</strong> is
                not yet stored in this device&rsquo;s offline storage. Attach it once (or sync
                encrypted chunks via Turso) to read offline.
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
                  onChange={async e => {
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
              Stored locally in IndexedDB — your highlights, reading position, and notes are
              preserved.
            </p>
          </div>
        </div>
      )}

      {/* Dockable Hybrid Read-Aloud TTS Studio Mini-Player */}
      <ReadAloudBar
        controller={readAloud}
        sectionLabel={`Page ${currentPage} of ${totalPages}`}
        isImmersiveMode={isImmersiveMode}
      />

      {/* Warm End-of-PDF Reflection Bar when reaching the last page */}
      {onReflectInSolis && !dismissedFinishReflect && docReadyVersion > 0 && totalPages > 1 && currentPage >= totalPages && (
        <div className="px-3 sm:px-5 py-2 border-t border-amber-600/40 bg-amber-950/35 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-20">
          <div className="flex items-center gap-2 min-w-0">
            <Feather className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
            <span className="text-[var(--text-normal)] truncate">
              Finished <strong>{book.title}</strong>? Want to write your thoughts in Solis?
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                onReflectInSolis({
                  bookId: book.id,
                  bookTitle: book.title,
                  bookAuthor: book.author,
                  resumeSpot: `Finished · ${totalPages} pages`,
                  progressPct: 100,
                  isFinished: true,
                  quoteText: book.recentQuotes?.[0]?.text,
                  quoteLocation: book.recentQuotes?.[0]?.locationLabel,
                  source: 'finish',
                })
              }
              className="touch-target sm:min-w-0 sm:min-h-0 px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 active:scale-[0.97] text-white font-semibold flex items-center gap-1.5 transition-all"
            >
              <SolisLogo className="w-3.5 h-3.5 shrink-0" />
              <span>Write in Solis</span>
            </button>
            <button
              type="button"
              onClick={() => setDismissedFinishReflect(true)}
              aria-label="Dismiss finished PDF reflection prompt"
              className="touch-target sm:min-w-0 sm:min-h-0 p-1 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Bottom Page Navigation Bar (Inline in Normal Mode, OR translucent HUD in Focus Mode) */}
      {hasRenderablePdf && !pdfError && (!isImmersiveMode || focusHudVisible) && (
        <div
          className={`px-2.5 sm:px-6 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)]/95 backdrop-blur-md flex items-center justify-between gap-2 text-xs ${
            isImmersiveMode
              ? 'absolute bottom-0 inset-x-0 safe-bottom z-30 shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-150'
              : 'shrink-0 safe-bottom'
          }`}
        >
          <button
            type="button"
            onClick={goToPrevPage}
            disabled={currentPage <= 1}
            className="touch-target sm:min-w-0 sm:min-h-0 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none hover:border-[var(--accent)] transition-colors"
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
              onChange={e => {
                const p = parseInt(e.target.value, 10);
                if (!Number.isNaN(p)) goToPage(p);
              }}
              aria-label="Jump to PDF page"
              className="flex-1 accent-[var(--accent)] cursor-pointer"
            />
            <div className="flex items-center gap-1 shrink-0">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={totalPages}
                value={pageInput}
                onChange={e => setPageInputDraft(e.target.value)}
                onBlur={handleCommitPageInput}
                onKeyDown={e => {
                  if (e.key === 'Enter') handleCommitPageInput();
                }}
                aria-label="Current page number"
                className="w-11 bg-[var(--bg-primary)] border border-[var(--border-subtle)] rounded-md px-1 py-1 text-center font-mono text-xs text-[var(--text-normal)] focus:outline-none focus:border-[var(--accent)]"
              />
              <span className="text-[var(--text-faint)] font-mono">/ {totalPages}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={goToNextPage}
            disabled={currentPage >= totalPages}
            className="touch-target sm:min-w-0 sm:min-h-0 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none hover:border-[var(--accent)] transition-colors"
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
