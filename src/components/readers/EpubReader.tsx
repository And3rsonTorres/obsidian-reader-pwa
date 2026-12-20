'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Type,
  Plus,
  Bookmark,
  List,
  Search,
  Sparkles,
  Headphones,
  Maximize2,
  Minimize2,
  BookOpen,
  Upload,
  Trash2,
  X,
  Volume2,
  Feather
} from 'lucide-react';
import { Book, BookHighlight, BookBookmark, BookQuoteSnippet } from '@/types/book';
import { ParsedEpub, EpubChapter } from '@/lib/parsers/epubParser';
import { getDemoEpubKafka } from '@/lib/demoData';
import { extractMemorableQuotes } from '@/lib/readers/quoteExtractor';
import { SolisReflectionPayload } from '@/lib/appLinks';
import { SolisLogo } from '@/components/common/BrandMark';
import { safeSetHTML } from '@/lib/security/htmlSanitizer';
import {
  extractTextFromHtml,
  segmentTextForReadAloud,
  useReadAloud
} from '@/lib/audio/readAloudEngine';
import { ReadAloudBar } from './ReadAloudBar';
import { HighlightPreviewPill, ReaderJumpTarget, getJumpTargetForBook } from './HighlightPreviewPill';
import {
  EPUB_READER_THEMES,
  HIGHLIGHT_COLORS,
  DEFAULT_EPUB_PREFS,
  PersistedEpubPrefs,
  HighlightColor,
  loadEpubPrefs,
  saveEpubPrefs,
  parseEpubResumePosition,
  formatEpubResumeCfi,
  attachScrollEndListener,
  clampFloatingToolbarPosition,
  applySemanticHighlightsToContainer,
  applySearchHighlightToContainer,
  clearSearchHighlights
} from '@/lib/readers/readerUtils';

interface EpubReaderProps {
  book: Book;
  parsedEpub: ParsedEpub | null;
  highlights: BookHighlight[];
  bookmarks?: BookBookmark[];
  onAddHighlight: (highlight: Omit<BookHighlight, 'id' | 'createdAt'>) => void;
  onUpdateHighlight?: (highlight: BookHighlight) => void;
  onDeleteHighlight?: (highlightId: string) => void;
  onToggleBookmark?: (bookmark: Omit<BookBookmark, 'id' | 'createdAt'>) => void;
  onDeleteBookmark?: (bookmarkId: string) => void;
  onSaveQuoteToNote: (quote: string, chapterTitle: string) => void;
  onUpdateProgress: (
    progress: number,
    pageOrTime?: number,
    totalDuration?: number,
    forcePersist?: boolean,
    cfi?: string
  ) => void;
  onCacheRecentQuotes?: (bookId: string, quotes: BookQuoteSnippet[]) => void;
  isWhispersyncActive?: boolean;
  onToggleWhispersync?: () => void;
  whispersyncTime?: number;
  isImmersiveMode?: boolean;
  onToggleImmersiveMode?: () => void;
  onBackToLibrary?: () => void;
  onReuploadEpub?: (file: File, buffer: ArrayBuffer) => void;
  onOpenAskAi?: (selectedText?: string) => void;
  onReflectInSolis?: (payload: SolisReflectionPayload) => void;
  /** Non-destructive highlight preview: open at this chapter without saving progress */
  jumpTarget?: ReaderJumpTarget | null;
}

interface EpubSearchHit {
  chapterIndex: number;
  chapterTitle: string;
  snippet: string;
  matchCount: number;
}

function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export const EpubReader: React.FC<EpubReaderProps> = ({
  book,
  parsedEpub,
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
  isWhispersyncActive,
  onToggleWhispersync,
  isImmersiveMode = false,
  onToggleImmersiveMode,
  onBackToLibrary,
  onReuploadEpub,
  onOpenAskAi,
  onReflectInSolis,
  jumpTarget
}) => {
  // Fallback to Kafka demo chapters if demo-epub-1 without custom parsedEpub
  const effectiveEpub: ParsedEpub | null =
    parsedEpub || (book.id === 'demo-epub-1' ? getDemoEpubKafka() : null);
  const chapters = useMemo(() => effectiveEpub?.chapters || [], [effectiveEpub]);

  const [currentChapterIndex, setCurrentChapterIndex] = useState(0);
  const [chapterScrollPct, setChapterScrollPct] = useState(0);

  // Persisted typography & reading theme preferences (hydrated in useEffect for clean SSR)
  const [prefs, setPrefs] = useState<PersistedEpubPrefs>(DEFAULT_EPUB_PREFS);
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  // Drawers & overlays
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'toc' | 'typography'>('none');
  const [tocTab, setTocTab] = useState<'chapters' | 'bookmarks'>('chapters');
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSearchHighlight, setActiveSearchHighlight] = useState('');

  // Focus Mode tap-to-reveal HUD
  const [focusHudVisible, setFocusHudVisible] = useState(false);
  const focusHudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Selection toolbar (for creating new highlights)
  const [selectedText, setSelectedText] = useState('');
  const [selectionPos, setSelectionPos] = useState<{
    x: number;
    y: number;
    placement: 'above' | 'below';
  } | null>(null);

  // Interactive toolbar when tapping an existing inline highlight
  const [activeHighlight, setActiveHighlight] = useState<BookHighlight | null>(null);
  const [activeHighlightPos, setActiveHighlightPos] = useState<{
    x: number;
    y: number;
    placement: 'above' | 'below';
  } | null>(null);

  const contentRef = useRef<HTMLDivElement>(null);
  const chapterBodyRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pendingScrollRatioRef = useRef<number | null>(null);
  const restoredBookKeyRef = useRef<string>('');
  const pointerTapRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const touchSwipeRef = useRef<{ x: number; y: number; time: number } | null>(null);

  // Non-destructive highlight jump (captured once; reader is keyed by book id)
  const initialJumpRef = useRef<ReaderJumpTarget | null>(getJumpTargetForBook(jumpTarget, book.id));
  const pendingHighlightIdRef = useRef<string | null>(null);
  const previewActiveRef = useRef(false);
  const [previewReturn, setPreviewReturn] = useState<{ chapterIndex: number; scrollRatio: number } | null>(null);

  const onUpdateProgressRef = useRef(onUpdateProgress);
  onUpdateProgressRef.current = onUpdateProgress;

  const currentChapter: EpubChapter | undefined = chapters[currentChapterIndex];
  const activeTheme = useMemo(
    () => EPUB_READER_THEMES.find(t => t.id === prefs.readerTheme) || EPUB_READER_THEMES[0],
    [prefs.readerTheme]
  );

  // Hydrate persisted EPUB typography & paper theme from localStorage
  useEffect(() => {
    setPrefs(loadEpubPrefs());
    setPrefsLoaded(true);
  }, []);

  useEffect(() => {
    if (!prefsLoaded) return;
    saveEpubPrefs(prefs);
  }, [prefs, prefsLoaded]);

  // Restore exact chapter + scroll ratio when opening a book or finishing EPUB parse
  useEffect(() => {
    if (chapters.length === 0) return;
    const key = `${book.id}:${chapters.length}`;
    if (restoredBookKeyRef.current === key) return;
    restoredBookKeyRef.current = key;

    const restored = parseEpubResumePosition(
      book.currentCfi,
      book.currentPage,
      book.progress,
      chapters.length
    );
    const jump = initialJumpRef.current;
    initialJumpRef.current = null;
    if (jump && typeof jump.chapterIndex === 'number') {
      const jumpIdx = Math.min(Math.max(0, Math.floor(jump.chapterIndex)), chapters.length - 1);
      // Non-destructive preview: show the highlight's chapter but keep the saved position.
      previewActiveRef.current = true;
      setPreviewReturn({ chapterIndex: restored.chapterIndex, scrollRatio: restored.scrollRatio });
      setCurrentChapterIndex(jumpIdx);
      setChapterScrollPct(0);
      pendingScrollRatioRef.current = 0;
      pendingHighlightIdRef.current = jump.highlightId || null;
      return;
    }
    setCurrentChapterIndex(restored.chapterIndex);
    setChapterScrollPct(Math.round(restored.scrollRatio * 100));
    pendingScrollRatioRef.current = restored.scrollRatio;
  }, [book.id, book.currentCfi, book.currentPage, book.progress, chapters.length]);

  // Reset restoration tracking when switching books
  useEffect(() => {
    setActiveHighlight(null);
    setActiveHighlightPos(null);
    setSelectedText('');
    setSelectionPos(null);
    setActiveSearchHighlight('');
    setSearchQuery('');
    setShowSearchBar(false);
    setActiveDrawer('none');
  }, [book.id]);

  // Restore scroll offset after chapter HTML renders (or scroll to a jumped-to highlight mark)
  useEffect(() => {
    const ratio = pendingScrollRatioRef.current;
    const scroller = contentRef.current;
    if (ratio === null || !scroller || !currentChapter) return;
    pendingScrollRatioRef.current = null;
    const highlightId = pendingHighlightIdRef.current;
    pendingHighlightIdRef.current = null;

    let markTimer: ReturnType<typeof setTimeout> | null = null;
    const raf = requestAnimationFrame(() => {
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      if (maxScroll > 0 && ratio > 0) {
        scroller.scrollTo({ top: Math.round(maxScroll * ratio), behavior: 'auto' });
      }
      if (highlightId) {
        // Highlights are painted into the chapter DOM by a separate effect; give it a beat.
        markTimer = setTimeout(() => {
          const mark = Array.from(
            scroller.querySelectorAll<HTMLElement>('mark[data-highlight-id]')
          ).find((m) => m.dataset.highlightId === highlightId);
          mark?.scrollIntoView({ block: 'center', behavior: 'auto' });
        }, 180);
      }
    });
    return () => {
      cancelAnimationFrame(raf);
      if (markTimer) clearTimeout(markTimer);
    };
  }, [currentChapter, currentChapterIndex]);

  // Persist reading progress cleanly when chapter changes or scrolling rests (scrollend + fallback)
  const persistCurrentPosition = useCallback(
    (chapIdx: number, scrollRatio: number) => {
      if (chapters.length === 0) return;
      if (previewActiveRef.current) return;
      const overallProgress = Math.min(
        1,
        Math.max(0, (chapIdx + Math.max(0.05, scrollRatio)) / chapters.length)
      );
      onUpdateProgressRef.current(
        overallProgress,
        chapIdx + 1,
        undefined,
        undefined,
        formatEpubResumeCfi(chapIdx, scrollRatio)
      );
    },
    [chapters.length]
  );

  useEffect(() => {
    if (chapters.length === 0) return;
    const scroller = contentRef.current;
    if (!scroller) return;

    const handleScrollRest = () => {
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / maxScroll)) : 0;
      setChapterScrollPct(Math.round(ratio * 100));
      persistCurrentPosition(currentChapterIndex, ratio);
    };

    const detach = attachScrollEndListener(scroller, handleScrollRest, 150);
    return detach;
  }, [currentChapterIndex, chapters.length, persistCurrentPosition]);

  // Capture spoiler-free quotes from current chapter up to scroll position (+ previous chapter tail if near top)
  const onCacheQuotesRef = useRef(onCacheRecentQuotes);
  onCacheQuotesRef.current = onCacheRecentQuotes;
  useEffect(() => {
    const ch = chapters[currentChapterIndex];
    if (!ch || !onCacheQuotesRef.current) return;
    const timer = setTimeout(() => {
      const ratio = Math.min(1, Math.max(0.25, chapterScrollPct / 100));
      const fullText = stripHtmlToPlainText(ch.htmlContent || '');
      const readSlice = fullText.slice(0, Math.max(600, Math.round(fullText.length * ratio)));
      const sources = [{ text: readSlice, locationLabel: ch.title || `Chapter ${currentChapterIndex + 1}` }];
      if (chapterScrollPct < 25 && currentChapterIndex > 0) {
        const prev = chapters[currentChapterIndex - 1];
        const prevTxt = stripHtmlToPlainText(prev.htmlContent || '');
        if (prevTxt) sources.unshift({ text: prevTxt.slice(-1800), locationLabel: prev.title || `Chapter ${currentChapterIndex}` });
      }
      const quotes = extractMemorableQuotes(sources, 3);
      if (quotes.length) onCacheQuotesRef.current?.(book.id, quotes);
    }, 550);
    return () => clearTimeout(timer);
  }, [book.id, chapters, currentChapterIndex, chapterScrollPct]);

  // Focus Mode HUD auto-hide management
  const revealFocusHud = useCallback(
    (sticky = false) => {
      if (!isImmersiveMode) return;
      setFocusHudVisible(true);
      if (focusHudTimerRef.current) clearTimeout(focusHudTimerRef.current);
      if (!sticky) {
        focusHudTimerRef.current = setTimeout(() => {
          setFocusHudVisible(false);
        }, 4200);
      }
    },
    [isImmersiveMode]
  );

  useEffect(() => {
    if (!isImmersiveMode) {
      setFocusHudVisible(false);
      if (focusHudTimerRef.current) clearTimeout(focusHudTimerRef.current);
      return;
    }
    // Briefly show HUD on entering Focus Mode so the user immediately sees tap-to-toggle + Exit
    revealFocusHud(false);
    return () => {
      if (focusHudTimerRef.current) clearTimeout(focusHudTimerRef.current);
    };
  }, [isImmersiveMode, revealFocusHud]);

  // Keep HUD visible while a drawer or search bar is open in Focus Mode
  useEffect(() => {
    if (!isImmersiveMode) return;
    if (activeDrawer !== 'none' || showSearchBar) {
      revealFocusHud(true);
    }
  }, [activeDrawer, showSearchBar, isImmersiveMode, revealFocusHud]);

  // Highlights belonging to this book & current chapter
  const chapterHighlights = useMemo(
    () =>
      highlights.filter(
        h =>
          h.bookId === book.id &&
          (h.chapterIndex === undefined || h.chapterIndex === currentChapterIndex)
      ),
    [highlights, book.id, currentChapterIndex]
  );

  // Sanitize & render EPUB chapter HTML via native Sanitizer API (setHTML) + lazy DOMPurify fallback,
  // then inject semantic <mark> highlights + CSS Custom Highlight API search matches
  useEffect(() => {
    const bodyEl = chapterBodyRef.current;
    if (!bodyEl || !currentChapter) return;

    let cancelled = false;
    let scrollTimer: ReturnType<typeof setTimeout> | null = null;
    const chapterKey = `${book.id}:${currentChapterIndex}:${currentChapter.id}:${(currentChapter.htmlContent || '').length}`;

    (async () => {
      if (bodyEl.getAttribute('data-chapter-key') !== chapterKey) {
        await safeSetHTML(bodyEl, currentChapter.htmlContent || '', 'epub');
        if (cancelled) return;
        bodyEl.setAttribute('data-chapter-key', chapterKey);
      }

      applySemanticHighlightsToContainer(bodyEl, chapterHighlights);

      if (activeSearchHighlight.trim().length >= 2) {
        const { scrollToFirst } = applySearchHighlightToContainer(bodyEl, activeSearchHighlight);
        scrollTimer = setTimeout(scrollToFirst, 60);
      } else {
        clearSearchHighlights(bodyEl);
      }
    })().catch(() => {});

    return () => {
      cancelled = true;
      if (scrollTimer) clearTimeout(scrollTimer);
      clearSearchHighlights(bodyEl);
    };
  }, [book.id, currentChapter, currentChapterIndex, chapterHighlights, activeSearchHighlight]);

  // Cached plain text per chapter for fast in-book search across all chapters
  const chapterPlainText = useMemo(
    () => chapters.map(ch => stripHtmlToPlainText(ch.htmlContent || '')),
    [chapters]
  );

  const searchHits = useMemo<EpubSearchHit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: EpubSearchHit[] = [];

    for (let idx = 0; idx < chapterPlainText.length; idx++) {
      const text = chapterPlainText[idx];
      const lower = text.toLowerCase();
      const firstPos = lower.indexOf(q);
      if (firstPos === -1) continue;

      let count = 0;
      let cursor = firstPos;
      while (cursor !== -1 && count < 99) {
        count++;
        cursor = lower.indexOf(q, cursor + q.length);
      }

      const start = Math.max(0, firstPos - 42);
      const end = Math.min(text.length, firstPos + q.length + 68);
      const snippet = `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
      results.push({
        chapterIndex: idx,
        chapterTitle: chapters[idx]?.title || `Chapter ${idx + 1}`,
        snippet,
        matchCount: count
      });
    }
    return results;
  }, [searchQuery, chapterPlainText, chapters]);

  // Chapter navigation helper
  const goToChapter = useCallback(
    (idx: number, scrollRatio = 0) => {
      const clamped = Math.min(Math.max(0, idx), Math.max(0, chapters.length - 1));
      setCurrentChapterIndex(clamped);
      setChapterScrollPct(Math.round(scrollRatio * 100));
      setActiveHighlight(null);
      setActiveHighlightPos(null);
      setSelectedText('');
      setSelectionPos(null);
      pendingScrollRatioRef.current = scrollRatio;
      if (scrollRatio === 0) {
        contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
      persistCurrentPosition(clamped, scrollRatio);
    },
    [chapters.length, persistCurrentPosition]
  );

  // Bookmark status for current chapter
  const currentChapterBookmark = useMemo(
    () =>
      bookmarks.find(b => {
        if (typeof b.location === 'number') return b.location === currentChapterIndex;
        const m = /^ch:(\d+)/.exec(String(b.location));
        return m ? parseInt(m[1], 10) === currentChapterIndex : false;
      }),
    [bookmarks, currentChapterIndex]
  );

  const handleToggleCurrentBookmark = () => {
    if (currentChapterBookmark && onDeleteBookmark) {
      onDeleteBookmark(currentChapterBookmark.id);
      return;
    }
    if (onToggleBookmark) {
      const scroller = contentRef.current;
      const maxScroll = scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : 0;
      const ratio = scroller && maxScroll > 0 ? scroller.scrollTop / maxScroll : 0;
      const pct = Math.round(ratio * 100);
      const title = `${currentChapter?.title || `Chapter ${currentChapterIndex + 1}`}${
        pct > 3 ? ` (${pct}%)` : ''
      }`;
      onToggleBookmark({
        bookId: book.id,
        title,
        location: formatEpubResumeCfi(currentChapterIndex, ratio)
      });
    }
  };

  // Handle text selection for both desktop mouseUp and mobile long-press (selectionchange)
  const syncTextSelection = useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.toString().trim().length === 0) {
      setSelectedText('');
      setSelectionPos(null);
      return;
    }
    const container = chapterBodyRef.current;
    if (container && selection.anchorNode && !container.contains(selection.anchorNode)) {
      return;
    }
    const text = selection.toString().trim();
    if (!text) return;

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
  }, []);

  useEffect(() => {
    let rafId: number | null = null;
    const onSelectionChange = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncTextSelection);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, [syncTextSelection]);

  // Create new highlight from current selection
  const createHighlight = (color: HighlightColor) => {
    if (!selectedText) return;
    onAddHighlight({
      bookId: book.id,
      chapterIndex: currentChapterIndex,
      text: selectedText,
      color,
      tags: [book.title.replace(/\s+/g, '-').toLowerCase()]
    });
    setSelectedText('');
    setSelectionPos(null);
    window.getSelection()?.removeAllRanges();
  };

  const handleExportQuote = (textToQuote?: string) => {
    const quote = (textToQuote || selectedText).trim();
    if (!quote) return;
    onSaveQuoteToNote(quote, currentChapter?.title || `Chapter ${currentChapterIndex + 1}`);
    setSelectedText('');
    setSelectionPos(null);
    setActiveHighlight(null);
    setActiveHighlightPos(null);
    window.getSelection()?.removeAllRanges();
  };

  // Interactive click on rendered highlight <mark> OR center-tap to reveal Focus Mode HUD
  const handleContentPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerTapRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
  };

  const handleContentClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // 1. Tapped an existing inline highlight <mark>
    const markEl = target.closest('mark[data-highlight-id]') as HTMLElement | null;
    if (markEl) {
      const hlId = markEl.dataset.highlightId;
      const found = chapterHighlights.find(h => h.id === hlId);
      if (found) {
        e.stopPropagation();
        setSelectedText('');
        setSelectionPos(null);
        setActiveHighlight(found);
        setActiveHighlightPos(clampFloatingToolbarPosition(markEl.getBoundingClientRect()));
        return;
      }
    }

    // Dismiss active highlight toolbar when tapping outside
    if (activeHighlight) {
      setActiveHighlight(null);
      setActiveHighlightPos(null);
    }

    // Close open drawers on content tap
    if (activeDrawer !== 'none') {
      setActiveDrawer('none');
      return;
    }

    // 2. Center tap in Focus Mode toggles translucent HUD (only on clean short tap, never during text selection)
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
        setFocusHudVisible(false);
        if (focusHudTimerRef.current) clearTimeout(focusHudTimerRef.current);
      } else {
        revealFocusHud(false);
      }
    }
  };

  // Touch swipe left/right to turn chapters cleanly on mobile
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchSwipeRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchSwipeRef.current;
    touchSwipeRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const sel = window.getSelection();
    if (sel && sel.toString().trim().length > 0) return;

    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.time;
    if (dt < 520 && Math.abs(dx) > 72 && Math.abs(dx) > Math.abs(dy) * 1.75) {
      if (dx < 0 && currentChapterIndex < chapters.length - 1) {
        goToChapter(currentChapterIndex + 1, 0);
      } else if (dx > 0 && currentChapterIndex > 0) {
        goToChapter(currentChapterIndex - 1, 0);
      }
    }
  };

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        if (currentChapterIndex < chapters.length - 1) {
          goToChapter(currentChapterIndex + 1, 0);
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (currentChapterIndex > 0) {
          goToChapter(currentChapterIndex - 1, 0);
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowSearchBar(true);
        setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentChapterIndex, chapters.length, goToChapter]);

  const getContainerMaxWidth = () => {
    switch (prefs.marginWidth) {
      case 'narrow':
        return 'max-w-xl';
      case 'medium':
        return 'max-w-2xl';
      case 'wide':
        return 'max-w-4xl';
    }
  };

  const getFontFamilyClass = () => {
    switch (prefs.fontFamily) {
      case 'serif':
        return 'font-serif';
      case 'sans':
        return 'font-sans';
      case 'mono':
        return 'font-mono';
    }
  };

  const chapterSegments = useMemo(
    () => segmentTextForReadAloud(extractTextFromHtml(currentChapter?.htmlContent || '')),
    [currentChapter?.htmlContent]
  );

  const readAloud = useReadAloud({
    bookTitle: book.title,
    bookAuthor: book.author,
    bookCoverUrl: book.coverUrl,
    sectionLabel: currentChapter?.title || `Chapter ${currentChapterIndex + 1}`,
    segments: chapterSegments,
    highlightContainerRef: chapterBodyRef,
    canAdvanceSection: currentChapterIndex < chapters.length - 1,
    onAdvanceSection: () => {
      if (currentChapterIndex < chapters.length - 1) {
        goToChapter(currentChapterIndex + 1, 0);
      }
    },
  });

  // Reusable toolbar controls (rendered inline normally, or inside translucent Focus HUD)
  const renderToolbarControls = (inHud: boolean) => (
    <div className="flex items-center justify-between gap-1.5 w-full min-w-0">
      <div className="flex items-center gap-1.5 min-w-0">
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
        {inHud ? (
          <span className="text-xs font-semibold truncate max-w-[160px] sm:max-w-[260px] text-[var(--text-normal)]">
            {book.title}
          </span>
        ) : (
          <span className="text-[11px] font-medium text-[var(--text-muted)] truncate max-w-[130px] sm:max-w-[240px]">
            {currentChapter?.title || `Chapter ${currentChapterIndex + 1}`}
          </span>
        )}
        <span className="font-mono text-[10px] text-[var(--text-faint)] shrink-0">
          {currentChapterIndex + 1}/{Math.max(1, chapters.length)}
        </span>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {/* Hybrid Read-Aloud TTS Toggle (Gemini 3.8 AI Neural + Device Offline Fallback) */}
        {currentChapter && (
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
            title={readAloud.isPlaying ? 'Pause Read-Aloud TTS' : 'Listen to Chapter (AI Read-Aloud TTS)'}
            aria-label="Read Aloud TTS"
          >
            <Volume2 className="w-4 h-4" aria-hidden="true" />
            <span className="hidden lg:inline text-[11px] font-medium">
              {readAloud.isPlaying ? 'Listening' : 'Listen'}
            </span>
          </button>
        )}

        {/* In-Book Search */}
        <button
          type="button"
          onClick={() => {
            setShowSearchBar(prev => {
              const next = !prev;
              if (next) setTimeout(() => searchInputRef.current?.focus(), 40);
              else setActiveSearchHighlight('');
              return next;
            });
            setActiveDrawer('none');
          }}
          className={`p-1.5 rounded-lg transition-colors ${
            showSearchBar
              ? 'bg-[var(--accent)] text-white'
              : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
          }`}
          title="Search in Book (Ctrl+F)"
          aria-label="Search in Book"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Bookmark Current Chapter */}
        {onToggleBookmark && (
          <button
            type="button"
            onClick={handleToggleCurrentBookmark}
            className={`p-1.5 rounded-lg transition-colors ${
              currentChapterBookmark
                ? 'text-amber-400 bg-amber-950/50'
                : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
            title={currentChapterBookmark ? 'Remove Bookmark' : 'Bookmark Current Position'}
            aria-label={currentChapterBookmark ? 'Remove Bookmark' : 'Bookmark Current Position'}
          >
            <Bookmark
              className="w-4 h-4"
              fill={currentChapterBookmark ? 'currentColor' : 'none'}
            />
          </button>
        )}

        {/* TOC & Bookmarks Drawer */}
        <button
          type="button"
          onClick={() => {
            setActiveDrawer(prev => (prev === 'toc' ? 'none' : 'toc'));
          }}
          className={`p-1.5 rounded-lg transition-colors ${
            activeDrawer === 'toc'
              ? 'bg-[var(--accent)] text-white'
              : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
          }`}
          title="Contents & Bookmarks"
          aria-label="Contents and Bookmarks"
        >
          <List className="w-4 h-4" />
        </button>

        {/* Typography & Reading Themes */}
        <button
          type="button"
          onClick={() => {
            setActiveDrawer(prev => (prev === 'typography' ? 'none' : 'typography'));
          }}
          className={`p-1.5 rounded-lg transition-colors ${
            activeDrawer === 'typography'
              ? 'bg-[var(--accent)] text-white'
              : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
          }`}
          title="Typography & Paper Theme"
          aria-label="Typography and Paper Theme"
        >
          <Type className="w-4 h-4" />
        </button>

        {/* Whispersync Dual-Track Toggle */}
        {onToggleWhispersync && (
          <button
            type="button"
            onClick={onToggleWhispersync}
            className={`p-1.5 rounded-lg border transition-colors ${
              isWhispersyncActive
                ? 'bg-purple-950/60 text-purple-300 border-purple-500/50'
                : 'border-transparent hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
            title="Whispersync Audio Narration"
            aria-label="Toggle Whispersync"
          >
            <Headphones className="w-4 h-4 text-amber-400" />
          </button>
        )}

        {/* Ask AI Companion */}
        {onOpenAskAi && (
          <button
            type="button"
            onClick={() => onOpenAskAi(selectedText || undefined)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-purple-950/60 border border-purple-700/50 text-purple-300 hover:text-white hover:bg-purple-900/60 text-xs font-medium transition-colors"
            title="Ask Gemini AI about this book"
          >
            <Sparkles className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
            <span className="hidden sm:inline">Ask AI</span>
          </button>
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
    <div
      className="flex flex-col h-full select-none relative overflow-hidden"
      style={{ backgroundColor: activeTheme.bg, color: activeTheme.text }}
    >
      {previewReturn !== null && (
        <HighlightPreviewPill
          viewingLabel={`Viewing highlight · Chapter ${currentChapterIndex + 1}`}
          returnLabel={`Return to Chapter ${previewReturn.chapterIndex + 1}`}
          onReturn={() => {
            const back = previewReturn;
            previewActiveRef.current = false;
            setPreviewReturn(null);
            goToChapter(back.chapterIndex, back.scrollRatio);
          }}
          onStay={() => {
            previewActiveRef.current = false;
            setPreviewReturn(null);
            const scroller = contentRef.current;
            const maxScroll = scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : 0;
            const ratio = scroller && maxScroll > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / maxScroll)) : 0;
            persistCurrentPosition(currentChapterIndex, ratio);
          }}
        />
      )}
      {/* Slim Normal Top Reader Toolbar (completely hidden in Focus Mode) */}
      {!isImmersiveMode && (
        <div className="px-2.5 sm:px-4 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-normal)] flex items-center text-xs shrink-0 z-20">
          {renderToolbarControls(false)}
        </div>
      )}

      {/* Focus Mode Floating Top HUD (Tap center of page to toggle) */}
      {isImmersiveMode && focusHudVisible && (
        <div className="absolute top-0 inset-x-0 safe-top px-3 sm:px-5 py-2 bg-[var(--bg-secondary)]/92 backdrop-blur-md border-b border-[var(--border-subtle)] text-[var(--text-normal)] shadow-xl z-30 animate-in fade-in slide-in-from-top-2 duration-150">
          {renderToolbarControls(true)}
        </div>
      )}

      {/* In-Book Search Bar (works across all chapters) */}
      {showSearchBar && (!isImmersiveMode || focusHudVisible) && (
        <div
          className={`px-3 py-2 bg-[var(--bg-secondary)]/95 backdrop-blur-md border-b border-[var(--border-subtle)] text-[var(--text-normal)] text-xs z-30 space-y-2 ${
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
                setSearchQuery(e.target.value);
                setActiveSearchHighlight(e.target.value);
              }}
              placeholder="Search across all chapters..."
              className="flex-1 bg-[var(--bg-primary)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1 text-base sm:text-xs text-[var(--text-normal)] focus:outline-none focus:border-[var(--accent)]"
            />
            {searchQuery.trim().length >= 2 && (
              <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0">
                {searchHits.reduce((acc, h) => acc + h.matchCount, 0)} hits
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setShowSearchBar(false);
                setSearchQuery('');
                setActiveSearchHighlight('');
              }}
              className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)]"
              aria-label="Close search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {searchQuery.trim().length >= 2 && (
            <div className="max-w-2xl mx-auto max-h-44 overflow-y-auto space-y-1">
              {searchHits.length > 0 ? (
                searchHits.slice(0, 20).map(hit => (
                  <button
                    key={hit.chapterIndex}
                    type="button"
                    onClick={() => {
                      setActiveSearchHighlight(searchQuery.trim());
                      goToChapter(hit.chapterIndex, 0);
                      if (isImmersiveMode) revealFocusHud(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg border transition-colors ${
                      hit.chapterIndex === currentChapterIndex
                        ? 'bg-purple-950/40 border-purple-700/50'
                        : 'bg-[var(--bg-primary)]/70 border-[var(--border-subtle)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span className="truncate">{hit.chapterTitle}</span>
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
                  No matches found in this book.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2-Tab Responsive TOC & Bookmarks Drawer */}
      {activeDrawer === 'toc' && (
        <div className="absolute top-12 inset-x-3 sm:inset-x-auto sm:right-4 sm:w-80 max-h-[70dvh] bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] rounded-xl shadow-2xl p-3 z-40 space-y-2.5 text-xs flex flex-col animate-in fade-in zoom-in-95">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <div className="flex items-center bg-[var(--bg-primary)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setTocTab('chapters')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  tocTab === 'chapters'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                }`}
              >
                Chapters ({chapters.length})
              </button>
              <button
                type="button"
                onClick={() => setTocTab('bookmarks')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  tocTab === 'bookmarks'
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

          {tocTab === 'chapters' ? (
            <div className="overflow-y-auto space-y-1 flex-1 pr-1">
              {chapters.length > 0 ? (
                chapters.map((ch, idx) => (
                  <button
                    key={ch.id || idx}
                    type="button"
                    onClick={() => {
                      goToChapter(idx, 0);
                      setActiveDrawer('none');
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors flex items-center justify-between ${
                      idx === currentChapterIndex
                        ? 'bg-[var(--accent)] text-white font-semibold'
                        : 'text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
                    }`}
                  >
                    <span className="truncate pr-2">{ch.title || `Chapter ${idx + 1}`}</span>
                    <span className="text-[10px] opacity-70 font-mono shrink-0">#{idx + 1}</span>
                  </button>
                ))
              ) : (
                <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                  No chapters indexed.
                </p>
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
                        const parsed =
                          typeof bm.location === 'number'
                            ? { chapterIndex: bm.location, scrollRatio: 0 }
                            : parseEpubResumePosition(
                                String(bm.location),
                                undefined,
                                undefined,
                                chapters.length
                              );
                        goToChapter(parsed.chapterIndex, parsed.scrollRatio);
                        setActiveDrawer('none');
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
                      Bookmark Current Chapter
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Responsive Typography & Reading Theme Drawer */}
      {activeDrawer === 'typography' && (
        <div className="absolute top-12 inset-x-3 sm:inset-x-auto sm:right-4 sm:w-80 bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] rounded-xl shadow-2xl p-4 z-40 space-y-3.5 text-xs animate-in fade-in zoom-in-95">
          <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border-subtle)]">
            <span className="font-semibold text-[var(--text-normal)]">Reading Appearance</span>
            <button
              type="button"
              onClick={() => setActiveDrawer('none')}
              className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)]"
              aria-label="Close typography settings"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Paper Themes */}
          <div className="space-y-1.5">
            <span className="text-[var(--text-muted)] text-[11px] font-medium">Paper Theme</span>
            <div className="grid grid-cols-4 gap-1.5">
              {EPUB_READER_THEMES.map(theme => {
                const isSelected = prefs.readerTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => setPrefs(prev => ({ ...prev, readerTheme: theme.id }))}
                    className={`flex flex-col items-center gap-1 p-1.5 rounded-lg border transition-all ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--bg-primary)]'
                        : 'border-[var(--border-subtle)] hover:border-[var(--text-faint)]'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-full border border-white/20 shadow-inner"
                      style={{ backgroundColor: theme.swatchBg }}
                    />
                    <span className="text-[10px] leading-tight text-center truncate w-full">
                      {theme.label.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Font Size */}
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Font Size</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setPrefs(prev => ({ ...prev, fontSize: Math.max(13, prev.fontSize - 1) }))
                }
                className="w-7 h-7 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] flex items-center justify-center text-xs font-mono"
                aria-label="Decrease font size"
              >
                A-
              </button>
              <span className="font-mono text-xs w-8 text-center">{prefs.fontSize}px</span>
              <button
                type="button"
                onClick={() =>
                  setPrefs(prev => ({ ...prev, fontSize: Math.min(28, prev.fontSize + 1) }))
                }
                className="w-7 h-7 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] flex items-center justify-center text-xs font-mono"
                aria-label="Increase font size"
              >
                A+
              </button>
            </div>
          </div>

          {/* Line Spacing */}
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Line Spacing</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setPrefs(prev => ({
                    ...prev,
                    lineHeight: Math.max(1.4, +(prev.lineHeight - 0.1).toFixed(1))
                  }))
                }
                className="w-7 h-7 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] flex items-center justify-center text-xs font-mono"
                aria-label="Decrease line spacing"
              >
                −
              </button>
              <span className="font-mono text-xs w-8 text-center">
                {prefs.lineHeight.toFixed(1)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setPrefs(prev => ({
                    ...prev,
                    lineHeight: Math.min(2.2, +(prev.lineHeight + 0.1).toFixed(1))
                  }))
                }
                className="w-7 h-7 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] flex items-center justify-center text-xs font-mono"
                aria-label="Increase line spacing"
              >
                +
              </button>
            </div>
          </div>

          {/* Font Family */}
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Typeface</span>
            <div className="flex rounded-lg bg-[var(--bg-tertiary)] p-0.5">
              {(['serif', 'sans', 'mono'] as const).map(f => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setPrefs(prev => ({ ...prev, fontFamily: f }))}
                  className={`px-2.5 py-1 rounded-md capitalize ${
                    prefs.fontFamily === f
                      ? 'bg-[var(--accent)] text-white font-medium'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {/* Margins */}
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Width</span>
            <div className="flex rounded-lg bg-[var(--bg-tertiary)] p-0.5">
              {(['narrow', 'medium', 'wide'] as const).map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPrefs(prev => ({ ...prev, marginWidth: m }))}
                  className={`px-2.5 py-1 rounded-md capitalize ${
                    prefs.marginWidth === m
                      ? 'bg-[var(--accent)] text-white font-medium'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Floating Selection Tooltip (Viewport-clamped for mobile & desktop) */}
      {selectionPos && selectedText && (
        <div
          className={`fixed -translate-x-1/2 ${
            selectionPos.placement === 'above' ? '-translate-y-full' : ''
          } bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] rounded-xl shadow-2xl p-1.5 flex items-center gap-1.5 z-50 animate-in fade-in zoom-in-95`}
          style={{ left: `${selectionPos.x}px`, top: `${selectionPos.y}px` }}
        >
          {HIGHLIGHT_COLORS.map(c => (
            <button
              key={c.id}
              type="button"
              onClick={() => createHighlight(c.id)}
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
              <Sparkles className="w-3 h-3 text-purple-100" />
              <span>AI</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleExportQuote(selectedText)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white text-xs font-medium"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            <span>Quote</span>
          </button>
          {onReflectInSolis && (
            <button
              type="button"
              onClick={() => {
                const text = selectedText.trim();
                const chLabel = currentChapter?.title || `Chapter ${currentChapterIndex + 1}`;
                setSelectedText('');
                setSelectionPos(null);
                window.getSelection()?.removeAllRanges();
                onReflectInSolis({
                  bookId: book.id,
                  bookTitle: book.title,
                  bookAuthor: book.author,
                  resumeSpot: `Chapter ${currentChapterIndex + 1}`,
                  progressPct: Math.round(((currentChapterIndex + 1) / Math.max(1, chapters.length)) * 100),
                  quoteText: text,
                  quoteLocation: chLabel,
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

      {/* Interactive Highlight Action Pill (when tapping a saved inline highlight) */}
      {activeHighlight && activeHighlightPos && (
        <div
          className={`fixed -translate-x-1/2 ${
            activeHighlightPos.placement === 'above' ? '-translate-y-full' : ''
          } bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] rounded-xl shadow-2xl p-1.5 flex items-center gap-1.5 z-50 animate-in fade-in zoom-in-95`}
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
                const chLabel = currentChapter?.title || `Chapter ${currentChapterIndex + 1}`;
                setActiveHighlight(null);
                setActiveHighlightPos(null);
                onReflectInSolis({
                  bookId: book.id,
                  bookTitle: book.title,
                  bookAuthor: book.author,
                  resumeSpot: `Chapter ${currentChapterIndex + 1}`,
                  progressPct: Math.round(((currentChapterIndex + 1) / Math.max(1, chapters.length)) * 100),
                  quoteText: quote,
                  quoteLocation: chLabel,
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

      {/* Main Chapter Content Scroll Area (Full-bleed 100% viewport in Focus Mode) */}
      <div
        ref={contentRef}
        onPointerDown={handleContentPointerDown}
        onClick={handleContentClick}
        onMouseUp={syncTextSelection}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`flex-1 overflow-y-auto overscroll-contain flex justify-center ${
          isImmersiveMode ? 'px-5 sm:px-8 py-10 sm:py-14' : 'px-4 sm:px-6 py-6 sm:py-10'
        } ${readAloud.isOpen ? 'lunaris-read-aloud-scrollpad' : ''}`}
        style={{ backgroundColor: activeTheme.bg, color: activeTheme.text }}
      >
        <div
          className={`w-full ${getContainerMaxWidth()} select-text ${getFontFamilyClass()} transition-all`}
          style={{ fontSize: `${prefs.fontSize}px`, lineHeight: prefs.lineHeight }}
        >
          {currentChapter ? (
            <div>
              <h2
                className="text-xl sm:text-2xl font-bold mb-6 sm:mb-8 pb-3 font-sans"
                style={{
                  color: activeTheme.text,
                  borderBottom: `1px solid ${activeTheme.border}`
                }}
              >
                {currentChapter.title}
              </h2>
              <div
                ref={chapterBodyRef}
                className="prose-reader space-y-4"
                style={{ color: activeTheme.text }}
              />

              {/* End-of-book warm reflection nudge on final chapter */}
              {onReflectInSolis && chapters.length > 0 && currentChapterIndex === chapters.length - 1 && (
                <div className="mt-12 pt-6 border-t border-[var(--border-subtle)] font-sans">
                  <div className="rounded-2xl bg-[var(--bg-secondary)] border border-amber-500/40 p-5 space-y-3 text-left shadow-lg">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-950/60 border border-amber-700/40 text-amber-300 text-[11px] font-semibold">
                      <Feather className="w-3 h-3" aria-hidden="true" />
                      <span>Finished Reading</span>
                    </div>
                    <h3 className="text-base font-bold text-[var(--text-normal)] leading-snug">
                      Hey, you finished &ldquo;{book.title}&rdquo; — want to write your thoughts about it in Solis?
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      Capture what stayed with you while it&rsquo;s fresh. Solis will open a linked reflection draft automatically.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        onReflectInSolis({
                          bookId: book.id,
                          bookTitle: book.title,
                          bookAuthor: book.author,
                          resumeSpot: `Finished · ${chapters.length} chapters`,
                          progressPct: 100,
                          isFinished: true,
                          quoteText: book.recentQuotes?.[0]?.text,
                          quoteLocation: book.recentQuotes?.[0]?.locationLabel,
                          source: 'finish',
                        })
                      }
                      className="touch-target sm:min-h-0 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 active:scale-[0.97] text-white text-xs font-semibold inline-flex items-center gap-2 shadow-sm transition-all"
                    >
                      <SolisLogo className="w-4 h-4 shrink-0" />
                      <span>Write Thoughts in Solis</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="py-20 text-center font-sans space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-950/60 border border-emerald-800/40 text-emerald-400 flex items-center justify-center mx-auto shadow-inner">
                <BookOpen className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-semibold">EPUB Content Not Cached</p>
                <p className="text-xs opacity-75">
                  Re-attach your EPUB file to restore chapters for offline reading.
                </p>
              </div>
              {onReuploadEpub && (
                <div className="pt-2">
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs cursor-pointer shadow-lg transition-all">
                    <Upload className="w-4 h-4" />
                    <span>Re-attach EPUB File</span>
                    <input
                      type="file"
                      accept=".epub,application/epub+zip"
                      className="hidden"
                      onChange={async e => {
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

      {/* Dockable Hybrid Read-Aloud TTS Studio Mini-Player */}
      <ReadAloudBar
        controller={readAloud}
        sectionLabel={currentChapter?.title || `Chapter ${currentChapterIndex + 1}`}
        isImmersiveMode={isImmersiveMode}
      />

      {/* Bottom Chapter Pagination Bar (Normal mode inline, OR translucent HUD in Focus Mode) */}
      {(!isImmersiveMode || focusHudVisible) && (
        <div
          className={`px-3 sm:px-6 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)]/95 backdrop-blur-md text-[var(--text-normal)] flex items-center justify-between gap-2 text-xs ${
            isImmersiveMode
              ? 'absolute bottom-0 inset-x-0 safe-bottom z-30 shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-150'
              : 'shrink-0 safe-bottom'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (currentChapterIndex > 0) goToChapter(currentChapterIndex - 1, 0);
            }}
            disabled={currentChapterIndex === 0}
            className="touch-target sm:min-w-0 sm:min-h-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none hover:border-[var(--accent)] transition-colors"
            aria-label="Previous Chapter"
          >
            <ChevronLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Previous</span>
          </button>

          <div className="flex flex-col items-center gap-1 flex-1 max-w-xs">
            <div className="w-full bg-[var(--bg-primary)] h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-[var(--accent)] h-full transition-all"
                style={{
                  width: `${
                    ((currentChapterIndex + Math.max(0.08, chapterScrollPct / 100)) /
                      Math.max(1, chapters.length)) *
                    100
                  }%`
                }}
              />
            </div>
            <span className="font-mono text-[10px] text-[var(--text-faint)]">
              Ch {currentChapterIndex + 1}/{Math.max(1, chapters.length)} • {chapterScrollPct}%
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              if (currentChapterIndex < chapters.length - 1) goToChapter(currentChapterIndex + 1, 0);
            }}
            disabled={currentChapterIndex >= chapters.length - 1}
            className="touch-target sm:min-w-0 sm:min-h-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none hover:border-[var(--accent)] transition-colors"
            aria-label="Next Chapter"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
