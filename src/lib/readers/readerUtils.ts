'use client';

import { BookHighlight } from '@/types/book';

export type HighlightColor = BookHighlight['color'];

export const HIGHLIGHT_COLORS: {
  id: HighlightColor;
  label: string;
  swatchClass: string;
}[] = [
  { id: 'purple', label: 'Purple', swatchClass: 'bg-purple-500' },
  { id: 'yellow', label: 'Yellow', swatchClass: 'bg-amber-400' },
  { id: 'green', label: 'Green', swatchClass: 'bg-emerald-500' },
  { id: 'blue', label: 'Blue', swatchClass: 'bg-sky-500' },
  { id: 'red', label: 'Rose', swatchClass: 'bg-rose-500' }
];

export type EpubReaderThemeId = 'dark-moon' | 'midnight' | 'sepia' | 'ivory';

export interface EpubReaderTheme {
  id: EpubReaderThemeId;
  label: string;
  bg: string;
  text: string;
  muted: string;
  border: string;
  swatchBg: string;
  swatchRing: string;
}

export const EPUB_READER_THEMES: EpubReaderTheme[] = [
  {
    id: 'dark-moon',
    label: 'Dark Moon',
    bg: 'var(--surface-pane)',
    text: 'var(--text-normal)',
    muted: 'var(--text-muted)',
    border: 'var(--border-subtle)',
    swatchBg: '#161421',
    swatchRing: '#a855f7'
  },
  {
    id: 'midnight',
    label: 'OLED Black',
    bg: '#000000',
    text: '#e2e8f0',
    muted: '#94a3b8',
    border: '#1e293b',
    swatchBg: '#000000',
    swatchRing: '#cbd5e1'
  },
  {
    id: 'sepia',
    label: 'Warm Sepia',
    bg: '#f4ecd8',
    text: '#3b2f22',
    muted: '#6e5a44',
    border: '#dfd2b5',
    swatchBg: '#f4ecd8',
    swatchRing: '#b45309'
  },
  {
    id: 'ivory',
    label: 'Paper Ivory',
    bg: '#faf8f5',
    text: '#1c1917',
    muted: '#57534e',
    border: '#e7e5e4',
    swatchBg: '#faf8f5',
    swatchRing: '#6d28d9'
  }
];

export interface PersistedEpubPrefs {
  fontSize: number;
  fontFamily: 'serif' | 'sans' | 'mono';
  lineHeight: number;
  marginWidth: 'narrow' | 'medium' | 'wide';
  readerTheme: EpubReaderThemeId;
}

const EPUB_PREFS_STORAGE_KEY = 'lunaris_epub_prefs_v1';

export const DEFAULT_EPUB_PREFS: PersistedEpubPrefs = {
  fontSize: 18,
  fontFamily: 'serif',
  lineHeight: 1.8,
  marginWidth: 'medium',
  readerTheme: 'dark-moon'
};

export function loadEpubPrefs(): PersistedEpubPrefs {
  if (typeof window === 'undefined') return DEFAULT_EPUB_PREFS;
  try {
    const raw = window.localStorage.getItem(EPUB_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_EPUB_PREFS;
    const parsed = JSON.parse(raw) as Partial<PersistedEpubPrefs>;
    return {
      fontSize:
        typeof parsed.fontSize === 'number' && parsed.fontSize >= 12 && parsed.fontSize <= 28
          ? parsed.fontSize
          : DEFAULT_EPUB_PREFS.fontSize,
      fontFamily:
        parsed.fontFamily === 'serif' || parsed.fontFamily === 'sans' || parsed.fontFamily === 'mono'
          ? parsed.fontFamily
          : DEFAULT_EPUB_PREFS.fontFamily,
      lineHeight:
        typeof parsed.lineHeight === 'number' && parsed.lineHeight >= 1.3 && parsed.lineHeight <= 2.4
          ? parsed.lineHeight
          : DEFAULT_EPUB_PREFS.lineHeight,
      marginWidth:
        parsed.marginWidth === 'narrow' || parsed.marginWidth === 'medium' || parsed.marginWidth === 'wide'
          ? parsed.marginWidth
          : DEFAULT_EPUB_PREFS.marginWidth,
      readerTheme: EPUB_READER_THEMES.some(t => t.id === parsed.readerTheme)
        ? (parsed.readerTheme as EpubReaderThemeId)
        : DEFAULT_EPUB_PREFS.readerTheme
    };
  } catch {
    return DEFAULT_EPUB_PREFS;
  }
}

export function saveEpubPrefs(prefs: PersistedEpubPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EPUB_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota or private mode storage restrictions
  }
}

/**
 * Parse EPUB resume token stored in book.currentCfi ("ch:<idx>:scroll:<0..1>")
 * with fallback to book.currentPage or book.progress.
 */
export function parseEpubResumePosition(
  currentCfi: string | undefined,
  currentPage: number | undefined,
  progress: number | undefined,
  chapterCount: number
): { chapterIndex: number; scrollRatio: number } {
  const maxIdx = Math.max(0, chapterCount - 1);
  if (currentCfi) {
    const match = /^ch:(\d+):scroll:([0-9.]+)$/.exec(currentCfi);
    if (match) {
      const idx = Math.min(maxIdx, Math.max(0, parseInt(match[1], 10)));
      const ratio = Math.min(1, Math.max(0, parseFloat(match[2]) || 0));
      return { chapterIndex: idx, scrollRatio: ratio };
    }
  }
  if (typeof currentPage === 'number' && currentPage >= 1 && chapterCount > 0) {
    return {
      chapterIndex: Math.min(maxIdx, Math.max(0, currentPage - 1)),
      scrollRatio: 0
    };
  }
  if (typeof progress === 'number' && progress > 0 && chapterCount > 1) {
    const approx = Math.min(maxIdx, Math.max(0, Math.floor(progress * chapterCount - 0.01)));
    return { chapterIndex: approx, scrollRatio: 0 };
  }
  return { chapterIndex: 0, scrollRatio: 0 };
}

export function formatEpubResumeCfi(chapterIndex: number, scrollRatio: number): string {
  const clampedRatio = Math.min(1, Math.max(0, Number.isFinite(scrollRatio) ? scrollRatio : 0));
  return `ch:${Math.max(0, Math.floor(chapterIndex))}:scroll:${clampedRatio.toFixed(4)}`;
}

/**
 * Defer persistence / layout work until scrolling actually rests via the native `scrollend` event,
 * falling back to a debounced `scroll` listener on browsers without `onscrollend` (per modern-web-guidance).
 */
export function attachScrollEndListener(
  el: HTMLElement,
  onScrollEnd: () => void,
  fallbackDelayMs = 140
): () => void {
  if (typeof window !== 'undefined' && 'onscrollend' in window) {
    el.addEventListener('scrollend', onScrollEnd, { passive: true });
    return () => {
      el.removeEventListener('scrollend', onScrollEnd);
    };
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  const handleScroll = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onScrollEnd();
    }, fallbackDelayMs);
  };
  el.addEventListener('scroll', handleScroll, { passive: true });
  return () => {
    if (timer) clearTimeout(timer);
    el.removeEventListener('scroll', handleScroll);
  };
}

/**
 * Keep floating selection / highlight action pills inside mobile & desktop viewport bounds,
 * automatically flipping beneath the anchor rect when near the top of the screen.
 */
export function clampFloatingToolbarPosition(rect: DOMRect): {
  x: number;
  y: number;
  placement: 'above' | 'below';
} {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 375;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 812;
  const halfWidthMargin = Math.min(155, Math.max(96, vw * 0.42));
  const rawX = rect.left + rect.width / 2;
  const x = Math.min(Math.max(halfWidthMargin, rawX), vw - halfWidthMargin);

  if (rect.top < 78) {
    return {
      x,
      y: Math.min(vh - 20, rect.bottom + 10),
      placement: 'below'
    };
  }
  return {
    x,
    y: Math.max(60, rect.top - 10),
    placement: 'above'
  };
}

/**
 * Unwrap previously injected semantic highlight <mark> nodes before re-applying highlights.
 */
export function clearSemanticHighlightMarks(container: HTMLElement): void {
  const marks = container.querySelectorAll('mark[data-highlight-id]');
  marks.forEach(mark => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  });
}

/**
 * Wrap semantic user highlights inside a text container using TreeWalker + textContent (no innerHTML mutation).
 * Matches single-node and multi-node passages safely so saved highlights appear inline and stay interactive.
 */
export function applySemanticHighlightsToContainer(
  container: HTMLElement,
  highlights: BookHighlight[]
): void {
  clearSemanticHighlightMarks(container);
  if (!highlights.length) return;

  // Apply longest snippets first to minimize partial overlaps
  const ordered = [...highlights].sort((a, b) => (b.text?.length || 0) - (a.text?.length || 0));

  for (const hl of ordered) {
    const needleRaw = (hl.text || '').trim();
    if (needleRaw.length < 2) continue;

    // Collect eligible text nodes (skip script/style/existing highlight marks)
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        const tag = parent.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || parent.closest('mark[data-highlight-id]')) {
          return NodeFilter.FILTER_REJECT;
        }
        return node.textContent && node.textContent.trim().length > 0
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP;
      }
    });

    const nodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      nodes.push(current as Text);
      current = walker.nextNode();
    }
    if (nodes.length === 0) continue;

    // Build flat lowercase string + mapping to (node, offset) for robust cross-node matching
    const lowerNeedle = needleRaw.toLowerCase().replace(/\s+/g, ' ');
    let flatText = '';
    const charMap: { node: Text; offset: number }[] = [];
    let prevWasSpace = false;

    for (const node of nodes) {
      const content = node.textContent || '';
      for (let i = 0; i < content.length; i++) {
        const ch = content[i];
        const isSpace = /\s/.test(ch);
        if (isSpace) {
          if (!prevWasSpace && flatText.length > 0) {
            flatText += ' ';
            charMap.push({ node, offset: i });
          }
          prevWasSpace = true;
        } else {
          flatText += ch.toLowerCase();
          charMap.push({ node, offset: i });
          prevWasSpace = false;
        }
      }
    }

    const matchIdx = flatText.indexOf(lowerNeedle);
    if (matchIdx === -1) continue;

    const matchEndIdx = matchIdx + lowerNeedle.length - 1;
    const startPos = charMap[matchIdx];
    const endPos = charMap[matchEndIdx];
    if (!startPos || !endPos) continue;

    // Group contiguous character spans by Text node so DOM wrapping never crosses element boundaries
    const spansByNode = new Map<Text, { start: number; end: number }>();
    for (let k = matchIdx; k <= matchEndIdx; k++) {
      const entry = charMap[k];
      const existing = spansByNode.get(entry.node);
      if (!existing) {
        spansByNode.set(entry.node, { start: entry.offset, end: entry.offset + 1 });
      } else {
        existing.end = Math.max(existing.end, entry.offset + 1);
      }
    }

    const colorClass = `reader-highlight-${hl.color || 'yellow'}`;
    for (const [textNode, span] of spansByNode.entries()) {
      const raw = textNode.textContent || '';
      if (span.start < 0 || span.end > raw.length || span.start >= span.end) continue;

      const frag = document.createDocumentFragment();
      if (span.start > 0) {
        frag.append(raw.slice(0, span.start));
      }
      const mark = document.createElement('mark');
      mark.className = colorClass;
      mark.dataset.highlightId = hl.id;
      mark.setAttribute('tabindex', '0');
      mark.setAttribute('role', 'button');
      mark.setAttribute('aria-label', `Highlight: ${needleRaw.slice(0, 80)}`);
      mark.textContent = raw.slice(span.start, span.end);
      frag.append(mark);
      if (span.end < raw.length) {
        frag.append(raw.slice(span.end));
      }
      textNode.replaceWith(frag);
    }
  }
}

const SEARCH_HIGHLIGHT_NAME = 'lunaris-search-match';

function clearFallbackSearchMarks(container: HTMLElement): void {
  const marks = container.querySelectorAll('mark.lunaris-search-fallback');
  marks.forEach(mark => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  });
}

export function clearSearchHighlights(container?: HTMLElement | null): void {
  if (typeof CSS !== 'undefined' && 'highlights' in CSS && CSS.highlights) {
    CSS.highlights.delete(SEARCH_HIGHLIGHT_NAME);
  }
  if (container) {
    clearFallbackSearchMarks(container);
  }
}

/**
 * Highlight transient in-book search matches using the CSS Custom Highlight API (TreeWalker + Range),
 * with an automatic `<mark class="lunaris-search-fallback">` fallback when `CSS.highlights` is unavailable.
 * Returns the first match bounding rect/element to support scrolling straight to the search hit.
 */
export function applySearchHighlightToContainer(
  container: HTMLElement,
  query: string
): { matchCount: number; scrollToFirst: () => void } {
  clearSearchHighlights(container);
  const trimmed = query.trim().toLowerCase();
  if (trimmed.length < 2) {
    return { matchCount: 0, scrollToFirst: () => {} };
  }

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const tag = node.parentElement?.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') return NodeFilter.FILTER_REJECT;
      return node.textContent ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }
  });

  const nodes: Text[] = [];
  let n = walker.nextNode();
  while (n) {
    nodes.push(n as Text);
    n = walker.nextNode();
  }

  const supportsCustomHighlights =
    typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';

  if (supportsCustomHighlights) {
    const ranges: Range[] = [];
    for (const textNode of nodes) {
      const lower = (textNode.textContent || '').toLowerCase();
      let idx = lower.indexOf(trimmed);
      while (idx !== -1) {
        const range = new Range();
        range.setStart(textNode, idx);
        range.setEnd(textNode, idx + trimmed.length);
        ranges.push(range);
        idx = lower.indexOf(trimmed, idx + trimmed.length);
      }
    }

    if (ranges.length > 0) {
      // Clear stale search ranges before registering fresh matches
      CSS.highlights.delete(SEARCH_HIGHLIGHT_NAME);
      const hl = new Highlight(...ranges);
      hl.priority = 2;
      CSS.highlights.set(SEARCH_HIGHLIGHT_NAME, hl);
    }

    return {
      matchCount: ranges.length,
      scrollToFirst: () => {
        const first = ranges[0];
        if (!first) return;
        const targetEl = first.startContainer.parentElement;
        targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };
  }

  // Fallback for browsers without CSS Custom Highlight API: safe TreeWalker + textContent <mark>
  let matchCount = 0;
  let firstMark: HTMLElement | null = null;
  for (const textNode of nodes) {
    const raw = textNode.textContent || '';
    const lower = raw.toLowerCase();
    let idx = lower.indexOf(trimmed);
    if (idx === -1) continue;

    const frag = document.createDocumentFragment();
    let last = 0;
    while (idx !== -1) {
      if (idx > last) frag.append(raw.slice(last, idx));
      const mark = document.createElement('mark');
      mark.className = 'lunaris-search-fallback';
      mark.textContent = raw.slice(idx, idx + trimmed.length);
      if (!firstMark) firstMark = mark;
      frag.append(mark);
      matchCount++;
      last = idx + trimmed.length;
      idx = lower.indexOf(trimmed, last);
    }
    if (last < raw.length) frag.append(raw.slice(last));
    textNode.replaceWith(frag);
  }

  return {
    matchCount,
    scrollToFirst: () => {
      firstMark?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };
}
