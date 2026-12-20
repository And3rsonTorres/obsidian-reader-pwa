'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  Bookmark,
  Search,
  Download,
  Trash2,
  RotateCcw,
  Copy,
  Check,
  Edit3,
  Tag,
  Brain,
  Feather,
  BookOpen,
  X,
  Filter,
  Headphones,
} from 'lucide-react';
import { Book, BookHighlight } from '@/types/book';
import { Flashcard } from '@/types/flashcard';
import { SolisReflectionPayload } from '@/lib/appLinks';
import {
  buildCommonplaceMarkdown,
  formatHighlightLocation,
} from '@/lib/notes/commonplaceExport';
import { getEffectiveReadingStatus } from '@/lib/readers/bookStatus';
import { formatResumeSpot } from '@/lib/readers/readingSuggestions';
import { getLocalTodayIso } from '@/lib/modernWeb';

interface CommonplaceHighlightsHubProps {
  books: Book[];
  highlights: BookHighlight[];
  onUpdateHighlight: (highlight: BookHighlight) => Promise<void>;
  onDeleteHighlight: (bookId: string, highlightId: string) => Promise<void>;
  onRestoreHighlight: (highlight: BookHighlight) => Promise<void>;
  onCreateFlashcard: (card: Flashcard) => Promise<void>;
  onOpenBookAtHighlight: (book: Book, highlight: BookHighlight) => void;
  onReflectInSolis?: (payload: SolisReflectionPayload) => void;
  onCreateBookClubAudio?: (highlights: BookHighlight[], bookIds: string[]) => void;
}

const HIGHLIGHT_COLORS: ReadonlyArray<{
  id: BookHighlight['color'];
  label: string;
  swatch: string;
  border: string;
  pill: string;
}> = [
  {
    id: 'yellow',
    label: 'Amber',
    swatch: 'bg-amber-400',
    border: 'border-l-amber-400',
    pill: 'bg-amber-950/60 text-amber-300 border-amber-700/50',
  },
  {
    id: 'purple',
    label: 'Violet',
    swatch: 'bg-purple-400',
    border: 'border-l-purple-400',
    pill: 'bg-purple-950/60 text-purple-300 border-purple-700/50',
  },
  {
    id: 'green',
    label: 'Emerald',
    swatch: 'bg-emerald-400',
    border: 'border-l-emerald-400',
    pill: 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50',
  },
  {
    id: 'blue',
    label: 'Sky',
    swatch: 'bg-sky-400',
    border: 'border-l-sky-400',
    pill: 'bg-sky-950/60 text-sky-300 border-sky-700/50',
  },
  {
    id: 'red',
    label: 'Rose',
    swatch: 'bg-rose-400',
    border: 'border-l-rose-400',
    pill: 'bg-rose-950/60 text-rose-300 border-rose-700/50',
  },
];

function getColorMeta(color: BookHighlight['color']) {
  return HIGHLIGHT_COLORS.find((c) => c.id === color) || HIGHLIGHT_COLORS[0];
}

export const CommonplaceHighlightsHub: React.FC<CommonplaceHighlightsHubProps> = ({
  books,
  highlights,
  onUpdateHighlight,
  onDeleteHighlight,
  onRestoreHighlight,
  onCreateFlashcard,
  onOpenBookAtHighlight,
  onReflectInSolis,
  onCreateBookClubAudio,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBookId, setSelectedBookId] = useState<string>('all');
  const [selectedColor, setSelectedColor] = useState<BookHighlight['color'] | 'all'>('all');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'book'>('newest');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState('');
  const [draftTags, setDraftTags] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [addedCardId, setAddedCardId] = useState<string | null>(null);
  const [exportedFeedback, setExportedFeedback] = useState(false);

  const [recentlyDeleted, setRecentlyDeleted] = useState<BookHighlight | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const bookMap = useMemo(() => new Map<string, Book>(books.map((b) => [b.id, b])), [books]);

  const booksWithHighlights = useMemo(() => {
    const counts = new Map<string, number>();
    for (const h of highlights) {
      counts.set(h.bookId, (counts.get(h.bookId) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([id, count]) => ({
        id,
        title: bookMap.get(id)?.title || 'Library Book',
        count,
      }))
      .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
  }, [highlights, bookMap]);

  const allTags = useMemo(() => {
    const tagCounts = new Map<string, number>();
    for (const h of highlights) {
      for (const raw of h.tags || []) {
        const clean = raw.replace(/^#/, '').trim().toLowerCase();
        if (!clean) continue;
        tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
      }
    }
    return Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 18);
  }, [highlights]);

  const filteredHighlights = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = highlights.filter((h) => {
      if (selectedBookId !== 'all' && h.bookId !== selectedBookId) return false;
      if (selectedColor !== 'all' && h.color !== selectedColor) return false;
      if (selectedTag !== 'all') {
        const normalizedTags = (h.tags || []).map((t) => t.replace(/^#/, '').trim().toLowerCase());
        if (!normalizedTags.includes(selectedTag)) return false;
      }
      if (!q) return true;
      const book = bookMap.get(h.bookId);
      const haystack = [
        h.text || '',
        h.note || '',
        ...(h.tags || []),
        book?.title || '',
        book?.author || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') return (a.createdAt || 0) - (b.createdAt || 0);
      if (sortBy === 'book') {
        const titleA = bookMap.get(a.bookId)?.title || '';
        const titleB = bookMap.get(b.bookId)?.title || '';
        const cmp = titleA.localeCompare(titleB);
        if (cmp !== 0) return cmp;
      }
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [highlights, selectedBookId, selectedColor, selectedTag, searchQuery, sortBy, bookMap]);

  const startEdit = (h: BookHighlight) => {
    setEditingId(h.id);
    setDraftNote(h.note || '');
    setDraftTags((h.tags || []).map((t) => t.replace(/^#/, '')).join(', '));
  };

  const handleSaveEdit = async (h: BookHighlight) => {
    const parsedTags = draftTags
      .split(',')
      .map((t) => t.replace(/^#/, '').trim())
      .filter(Boolean);
    await onUpdateHighlight({
      ...h,
      note: draftNote.trim() || undefined,
      tags: Array.from(new Set(parsedTags)),
    });
    setEditingId(null);
  };

  const handleRecolor = async (h: BookHighlight, color: BookHighlight['color']) => {
    if (h.color === color) return;
    await onUpdateHighlight({ ...h, color });
  };

  const handleDeleteWithUndo = async (h: BookHighlight) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setRecentlyDeleted(h);
    await onDeleteHighlight(h.bookId, h.id);
    undoTimerRef.current = window.setTimeout(() => {
      setRecentlyDeleted(null);
    }, 6500);
  };

  const handleUndoDelete = async () => {
    if (!recentlyDeleted) return;
    const restore = recentlyDeleted;
    setRecentlyDeleted(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    await onRestoreHighlight(restore);
  };

  const handleCopy = async (h: BookHighlight) => {
    const book = bookMap.get(h.bookId);
    const citation = book ? ` — ${book.title} (${formatHighlightLocation(h)})` : '';
    try {
      await navigator.clipboard.writeText(`"${h.text}"${citation}`);
      setCopiedId(h.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === h.id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleTurnIntoFlashcard = async (h: BookHighlight) => {
    const book = bookMap.get(h.bookId);
    const loc = formatHighlightLocation(h);
    const card: Flashcard = {
      id: `fc-hl-${h.id}-${Date.now()}`,
      bookId: h.bookId,
      bookTitle: book?.title || 'Library Book',
      front: h.note?.trim()
        ? `What passage in "${book?.title || 'this book'}" supports: ${h.note.trim()}?`
        : `Recall the key idea behind this highlight from "${book?.title || 'your library'}" (${loc}):`,
      back: h.text,
      sourceQuote: h.text,
      citation: loc,
      tags: Array.from(new Set(['highlight', ...(h.tags || [])])),
      createdAt: Date.now(),
      repetitions: 0,
      interval: 0,
      easeFactor: 2.5,
      nextReviewDate: getLocalTodayIso(),
    };
    await onCreateFlashcard(card);
    setAddedCardId(h.id);
    window.setTimeout(() => setAddedCardId((prev) => (prev === h.id ? null : prev)), 2500);
  };

  const handleExportMarkdown = () => {
    const activeFilters: string[] = [];
    if (selectedBookId !== 'all') {
      activeFilters.push(`Book: ${bookMap.get(selectedBookId)?.title || selectedBookId}`);
    }
    if (selectedColor !== 'all') activeFilters.push(`Color: ${selectedColor}`);
    if (selectedTag !== 'all') activeFilters.push(`Tag: #${selectedTag}`);
    if (searchQuery.trim()) activeFilters.push(`Query: "${searchQuery.trim()}"`);

    const { filename, markdown } = buildCommonplaceMarkdown(
      filteredHighlights,
      books,
      activeFilters.length > 0 ? activeFilters.join(' · ') : 'All Library Highlights'
    );
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportedFeedback(true);
    window.setTimeout(() => setExportedFeedback(false), 2500);
  };

  const hasActiveFilters =
    selectedBookId !== 'all' ||
    selectedColor !== 'all' ||
    selectedTag !== 'all' ||
    Boolean(searchQuery.trim());

  return (
    <div
      className="h-full overflow-y-auto px-4 sm:px-6 py-5 max-w-4xl mx-auto space-y-5 text-xs text-[var(--text-normal)]"
      data-commonplace-hub="true"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-950/60 border border-amber-700/50 flex items-center justify-center text-amber-400 shrink-0">
            <Bookmark className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-[var(--text-normal)] leading-tight">
              Commonplace Highlights
            </h1>
            <p className="text-[11px] text-[var(--text-muted)]">
              {highlights.length} saved {highlights.length === 1 ? 'passage' : 'passages'} across{' '}
              {booksWithHighlights.length} {booksWithHighlights.length === 1 ? 'book' : 'books'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onCreateBookClubAudio && (
            <button
              type="button"
              data-testid="commonplace-book-club-btn"
              disabled={filteredHighlights.length === 0}
              onClick={() => {
                const uniqueBookIds = Array.from(new Set(filteredHighlights.map((h) => h.bookId))).slice(0, 3);
                onCreateBookClubAudio(filteredHighlights.slice(0, 6), uniqueBookIds);
              }}
              className="touch-target sm:min-h-0 px-3 py-1.5 rounded-xl border border-purple-700/50 bg-purple-950/40 hover:bg-purple-900/50 text-purple-200 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-45"
            >
              <Headphones className="w-3.5 h-3.5 text-purple-300" aria-hidden="true" />
              <span>Book Club Audio</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportMarkdown}
          disabled={filteredHighlights.length === 0}
          className={`touch-target sm:min-h-0 px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-45 ${
            exportedFeedback
              ? 'bg-emerald-950/70 border-emerald-700/60 text-emerald-300'
              : 'bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] border-[var(--border-subtle)] text-[var(--text-normal)]'
          }`}
        >
          {exportedFeedback ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
          ) : (
            <Download className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
          )}
          <span>
            {exportedFeedback
              ? 'Exported .md'
              : `Export ${hasActiveFilters ? 'Filtered' : 'All'} (.md)`}
          </span>
        </button>
        </div>
      </div>

      {/* Undo banner for deleted highlight */}
      {recentlyDeleted && (
        <div
          role="status"
          className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-secondary)] border border-amber-700/50 flex items-center justify-between gap-3 text-xs"
        >
          <span className="text-[var(--text-normal)] truncate">
            Removed highlight from{' '}
            <strong>{bookMap.get(recentlyDeleted.bookId)?.title || 'Library Book'}</strong>.
          </span>
          <button
            type="button"
            onClick={() => void handleUndoDelete()}
            className="touch-target sm:min-h-0 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold flex items-center gap-1 shrink-0 transition-colors"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Undo</span>
          </button>
        </div>
      )}

      {/* Search & Filter Controls */}
      <div className="p-3.5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-faint)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search quotes, margin notes, books, or #tags..."
              aria-label="Search highlights"
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] focus:border-[var(--accent)] text-base sm:text-xs text-[var(--text-normal)] outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedBookId}
              onChange={(e) => setSelectedBookId(e.target.value)}
              aria-label="Filter highlights by book"
              className="flex-1 sm:flex-none sm:max-w-[200px] px-2.5 py-2 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs text-[var(--text-normal)] outline-none focus:border-[var(--accent)]"
            >
              <option value="all">All Books ({highlights.length})</option>
              {booksWithHighlights.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.count})
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'book')}
              aria-label="Sort highlights"
              className="px-2.5 py-2 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs text-[var(--text-normal)] outline-none focus:border-[var(--accent)]"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="book">Group by book</option>
            </select>
          </div>
        </div>

        {/* Color Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by highlight color">
            <span className="text-[10px] font-mono uppercase text-[var(--text-faint)] flex items-center gap-1 mr-1">
              <Filter className="w-3 h-3" aria-hidden="true" />
              <span>Color</span>
            </span>
            <button
              type="button"
              aria-pressed={selectedColor === 'all'}
              onClick={() => setSelectedColor('all')}
              className={`px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                selectedColor === 'all'
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                  : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              All
            </button>
            {HIGHLIGHT_COLORS.map((c) => {
              const active = selectedColor === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedColor(active ? 'all' : c.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-medium border flex items-center gap-1.5 transition-colors ${
                    active
                      ? c.pill
                      : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${c.swatch}`} aria-hidden="true" />
                  <span>{c.label}</span>
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedBookId('all');
                setSelectedColor('all');
                setSelectedTag('all');
              }}
              className="text-[11px] text-[var(--accent)] hover:underline flex items-center gap-1"
            >
              <X className="w-3 h-3" aria-hidden="true" />
              <span>Reset filters</span>
            </button>
          )}
        </div>

        {/* Tag Filter Bar */}
        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--border-subtle)]/70">
            <span className="text-[10px] font-mono uppercase text-[var(--text-faint)] flex items-center gap-1 mr-1">
              <Tag className="w-3 h-3" aria-hidden="true" />
              <span>Tags</span>
            </span>
            {allTags.map(([tag, count]) => {
              const active = selectedTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedTag(active ? 'all' : tag)}
                  className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
                    active
                      ? 'bg-purple-950/70 border-purple-500/60 text-purple-200 font-semibold'
                      : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                  }`}
                >
                  #{tag} <span className="opacity-60">{count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Highlight Cards */}
      {filteredHighlights.length > 0 ? (
        <div className="space-y-3 pb-10">
          {filteredHighlights.map((h) => {
            const book = bookMap.get(h.bookId);
            const colorMeta = getColorMeta(h.color);
            const location = formatHighlightLocation(h);
            const isEditing = editingId === h.id;
            const dateLabel = h.createdAt
              ? new Date(h.createdAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })
              : '';

            return (
              <article
                key={h.id}
                data-highlight-card="true"
                className={`p-4 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] border-l-4 ${colorMeta.border} space-y-3`}
              >
                {/* Book Meta + Swatches */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="font-bold text-[var(--text-normal)] truncate max-w-[260px]">
                      {book?.title || 'Library Book'}
                    </span>
                    {book?.author && (
                      <span className="text-[11px] text-[var(--text-muted)] truncate">
                        · {book.author}
                      </span>
                    )}
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-faint)]">
                      {location}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {dateLabel && (
                      <span className="text-[10px] font-mono text-[var(--text-faint)]">
                        {dateLabel}
                      </span>
                    )}
                    {/* Inline recolor swatches */}
                    <div className="flex items-center gap-1" role="group" aria-label="Change highlight color">
                      {HIGHLIGHT_COLORS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => void handleRecolor(h, c.id)}
                          aria-label={`Set highlight color to ${c.label}`}
                          aria-pressed={h.color === c.id}
                          className={`w-3.5 h-3.5 rounded-full ${c.swatch} transition-transform ${
                            h.color === c.id
                              ? 'ring-2 ring-offset-2 ring-offset-[var(--bg-secondary)] ring-white scale-110'
                              : 'opacity-45 hover:opacity-100'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Passage */}
                <blockquote className="font-serif italic text-sm leading-relaxed text-[var(--text-normal)] pl-3 border-l border-[var(--border-subtle)]">
                  &ldquo;{h.text}&rdquo;
                </blockquote>

                {/* Margin Note + Tags or Inline Editor */}
                {isEditing ? (
                  <div className="p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-focus)] space-y-2.5">
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-[var(--text-faint)] mb-1">
                        Margin Note
                      </label>
                      <textarea
                        value={draftNote}
                        onChange={(e) => setDraftNote(e.target.value)}
                        rows={2}
                        placeholder="Add your thoughts, takeaway, or connection..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-base sm:text-xs text-[var(--text-normal)] outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-[var(--text-faint)] mb-1">
                        Tags (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={draftTags}
                        onChange={(e) => setDraftTags(e.target.value)}
                        placeholder="craft, psychology, favorite"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-base sm:text-xs text-[var(--text-normal)] outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1 rounded-lg text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveEdit(h)}
                        className="px-3 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-semibold hover:opacity-90"
                      >
                        Save Note
                      </button>
                    </div>
                  </div>
                ) : (
                  (h.note?.trim() || (h.tags && h.tags.length > 0)) && (
                    <div className="space-y-1.5">
                      {h.note?.trim() && (
                        <p className="text-xs text-[var(--text-muted)] bg-[var(--bg-primary)] px-3 py-2 rounded-xl border border-[var(--border-subtle)] leading-relaxed">
                          <span className="font-semibold text-[var(--text-normal)]">Note: </span>
                          {h.note}
                        </p>
                      )}
                      {h.tags && h.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {h.tags.map((tag) => {
                            const clean = tag.replace(/^#/, '');
                            return (
                              <button
                                key={clean}
                                type="button"
                                onClick={() => setSelectedTag(clean.toLowerCase())}
                                className="px-2 py-0.5 rounded-full text-[10px] bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--accent)]"
                              >
                                #{clean}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )
                )}

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]/70 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onReflectInSolis && (
                      <button
                        type="button"
                        onClick={() =>
                          onReflectInSolis({
                            bookId: h.bookId,
                            bookTitle: book?.title || 'Library Book',
                            bookAuthor: book?.author,
                            resumeSpot: book ? formatResumeSpot(book) : location,
                            progressPct: book ? Math.round((book.progress || 0) * 100) : undefined,
                            isFinished: book ? getEffectiveReadingStatus(book) === 'finished' : false,
                            quoteText: h.text,
                            quoteLocation: location,
                            source: 'highlight',
                          })
                        }
                        className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700/50 text-amber-200 font-semibold flex items-center gap-1 transition-colors"
                      >
                        <Feather className="w-3 h-3" aria-hidden="true" />
                        <span>Reflect in Solis</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleTurnIntoFlashcard(h)}
                      className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium flex items-center gap-1 transition-colors"
                    >
                      {addedCardId === h.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                          <span className="text-emerald-300">Card Added</span>
                        </>
                      ) : (
                        <>
                          <Brain className="w-3 h-3 text-indigo-400" aria-hidden="true" />
                          <span>Flashcard</span>
                        </>
                      )}
                    </button>

                    {book && (
                      <button
                        type="button"
                        onClick={() => onOpenBookAtHighlight(book, h)}
                        className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium flex items-center gap-1 transition-colors"
                      >
                        <BookOpen className="w-3 h-3 text-purple-400" aria-hidden="true" />
                        <span>Open Book</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => startEdit(h)}
                      className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)] font-medium flex items-center gap-1 transition-colors"
                    >
                      <Edit3 className="w-3 h-3" aria-hidden="true" />
                      <span>{h.note?.trim() ? 'Edit Note' : 'Add Note'}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleCopy(h)}
                      aria-label="Copy quote"
                      className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
                    >
                      {copiedId === h.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDeleteWithUndo(h)}
                      aria-label="Delete highlight"
                      className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-950/30 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="py-12 px-6 rounded-2xl bg-[var(--bg-secondary)] border border-dashed border-[var(--border-subtle)] text-center space-y-2">
          <Bookmark className="w-7 h-7 text-[var(--text-faint)] mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-[var(--text-normal)]">
            {highlights.length === 0
              ? 'Your Commonplace Book is waiting'
              : 'No highlights match your current filters'}
          </p>
          <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
            {highlights.length === 0
              ? 'Highlight any passage while reading an EPUB or PDF in Lunaris. Every quote will gather here for margin notes, daily resurface, flashcards, and Solis reflections.'
              : 'Try clearing your search query, tag, color, or book filter.'}
          </p>
        </div>
      )}
    </div>
  );
};
