'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Check,
  BookOpen,
  Quote,
  Brain,
  FileText,
  Trash2,
  RotateCcw,
  RefreshCw,
  Feather,
  Plus,
} from 'lucide-react';
import { HEADWAY_INSPIRATIONS } from '@/lib/inspirations/headwayInspirations';
import { HeadwayInspiration, WisdomState } from '@/types/flashcard';
import { Book } from '@/types/book';
import { SolisReflectionPayload } from '@/lib/appLinks';
import { getEffectiveReadingStatus } from '@/lib/readers/bookStatus';
import { formatResumeSpot } from '@/lib/readers/readingSuggestions';

interface DailyInspirationsProps {
  books: Book[];
  wisdomState: WisdomState;
  isGenerating?: boolean;
  onGenerateForBook: (book: Book) => Promise<string | void>;
  onGenerateAutoBatch: () => Promise<string | void>;
  onDeleteWisdom: (item: HeadwayInspiration) => void;
  onUndoDeleteWisdom: (item: HeadwayInspiration, prevState: WisdomState) => void;
  onRestoreStarters: () => void;
  onToggleShowStarters: (show: boolean) => void;
  onAddCardToDeck: (inspiration: HeadwayInspiration) => void;
  onSaveQuoteToNote: (quote: string, source: string) => void;
  onOpenBook?: (book: Book) => void;
  onReflectInSolis?: (payload: SolisReflectionPayload) => void;
}

function formatSourceBadge(source?: HeadwayInspiration['source']): string {
  if (source === 'ai-gemini') return 'Gemini Flash';
  if (source === 'ai-local') return 'On-Device AI';
  if (source === 'heuristic') return 'Book Synthesis';
  return 'Starter';
}

export const DailyInspirations: React.FC<DailyInspirationsProps> = ({
  books,
  wisdomState,
  isGenerating = false,
  onGenerateForBook,
  onGenerateAutoBatch,
  onDeleteWisdom,
  onUndoDeleteWisdom,
  onRestoreStarters,
  onToggleShowStarters,
  onAddCardToDeck,
  onSaveQuoteToNote,
  onOpenBook,
  onReflectInSolis,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedBookId, setSelectedBookId] = useState<string>('');
  const [addedDeckId, setAddedDeckId] = useState<string | null>(null);
  const [savedNoteId, setSavedNoteId] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [undoEntry, setUndoEntry] = useState<{
    item: HeadwayInspiration;
    prevState: WisdomState;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const deletedSet = useMemo(() => new Set(wisdomState.deletedIds), [wisdomState.deletedIds]);
  const bookMap = useMemo(() => new Map<string, Book>(books.map((b) => [b.id, b])), [books]);

  const personalItems = useMemo(
    () => wisdomState.items.filter((item) => !deletedSet.has(item.id)),
    [wisdomState.items, deletedSet]
  );

  const availableStarters = useMemo(
    () => HEADWAY_INSPIRATIONS.filter((item) => !deletedSet.has(item.id)),
    [deletedSet]
  );

  const hasDeletedStarters = useMemo(
    () => HEADWAY_INSPIRATIONS.some((item) => deletedSet.has(item.id)),
    [deletedSet]
  );

  // Starter cards auto-yield once personal book wisdoms exist (unless user explicitly toggles them back on)
  const shouldIncludeStarters = personalItems.length === 0 || Boolean(wisdomState.showStarters);
  const inspirations = useMemo(
    () => (shouldIncludeStarters ? [...personalItems, ...availableStarters] : personalItems),
    [personalItems, availableStarters, shouldIncludeStarters]
  );

  const safeIndex = inspirations.length > 0 ? Math.min(currentIndex, inspirations.length - 1) : 0;
  const current = inspirations[safeIndex] || null;
  const linkedBook = current?.bookId ? bookMap.get(current.bookId) : undefined;

  const activeBookChoice = selectedBookId
    ? bookMap.get(selectedBookId)
    : books[0];

  const handleAddToDeck = () => {
    if (!current) return;
    onAddCardToDeck(current);
    setAddedDeckId(current.id);
    window.setTimeout(() => setAddedDeckId(null), 2500);
  };

  const handleSaveToNote = () => {
    if (!current) return;
    onSaveQuoteToNote(current.quote, current.bookTitle);
    setSavedNoteId(current.id);
    window.setTimeout(() => setSavedNoteId(null), 2500);
  };

  const handleDeleteCurrent = () => {
    if (!current) return;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    const prevSnapshot: WisdomState = {
      items: [...wisdomState.items],
      deletedIds: [...wisdomState.deletedIds],
      suppressedBookIds: [...wisdomState.suppressedBookIds],
      generatedBookIds: [...wisdomState.generatedBookIds],
      showStarters: wisdomState.showStarters,
    };
    const deletedItem = current;
    setUndoEntry({ item: deletedItem, prevState: prevSnapshot });
    onDeleteWisdom(deletedItem);
    setCurrentIndex((prev) => Math.max(0, Math.min(prev, inspirations.length - 2)));
    undoTimerRef.current = window.setTimeout(() => {
      setUndoEntry(null);
    }, 6500);
  };

  const handleUndo = () => {
    if (!undoEntry) return;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    const { item, prevState } = undoEntry;
    setUndoEntry(null);
    onUndoDeleteWisdom(item, prevState);
  };

  return (
    <div
      className="h-full overflow-y-auto p-4 sm:p-6 max-w-2xl mx-auto space-y-4 text-xs text-[var(--text-normal)]"
      data-wisdom-hub="true"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center text-white shadow-md shrink-0">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-[var(--text-normal)]">
              Daily Book Wisdom
            </h1>
            <p className="text-[11px] text-[var(--text-muted)]">
              AI-synthesized takeaways from books you read, plus custom on-demand insights
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-[var(--text-faint)] font-mono">
          {inspirations.length > 0 && (
            <span>
              {safeIndex + 1} / {inspirations.length}
            </span>
          )}
        </div>
      </div>

      {/* Generation & Starter Controls Bar */}
      <div className="p-3 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          {books.length > 0 && (
            <>
              <select
                value={selectedBookId || books[0]?.id || ''}
                onChange={(e) => setSelectedBookId(e.target.value)}
                aria-label="Choose a book to generate wisdom from"
                className="flex-1 min-w-[140px] max-w-[240px] px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs text-[var(--text-normal)] outline-none focus:border-[var(--accent)]"
              >
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={isGenerating || !activeBookChoice}
                onClick={async () => {
                  if (!activeBookChoice) return;
                  setStatusFeedback(null);
                  const msg = await onGenerateForBook(activeBookChoice);
                  if (typeof msg === 'string' && msg) setStatusFeedback(msg);
                }}
                className="touch-target sm:min-h-0 px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white font-semibold flex items-center gap-1.5 transition-opacity disabled:opacity-50"
              >
                {isGenerating ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{isGenerating ? 'Synthesizing…' : 'Generate More'}</span>
              </button>
            </>
          )}

          {books.length > 0 && (
            <button
              type="button"
              disabled={isGenerating}
              onClick={async () => {
                setStatusFeedback(null);
                const msg = await onGenerateAutoBatch();
                if (typeof msg === 'string' && msg) setStatusFeedback(msg);
              }}
              className="touch-target sm:min-h-0 px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
              title="Automatically synthesize wisdom from recently read or highlighted books"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>Scan My Books</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {personalItems.length > 0 && availableStarters.length > 0 && (
            <button
              type="button"
              onClick={() => onToggleShowStarters(!wisdomState.showStarters)}
              className="px-2 py-1 rounded-lg text-[11px] text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
            >
              {wisdomState.showStarters ? 'Hide Starters' : 'Show Starters'}
            </button>
          )}

          {hasDeletedStarters && (
            <button
              type="button"
              onClick={onRestoreStarters}
              className="px-2 py-1 rounded-lg text-[11px] text-[var(--accent)] hover:underline flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Restore Starters</span>
            </button>
          )}
        </div>
      </div>

      {/* Generation Status Feedback */}
      {statusFeedback && (
        <div
          role="status"
          data-testid="wisdom-status-banner"
          className="px-3.5 py-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-between gap-3 text-xs text-[var(--text-muted)]"
        >
          <span>{statusFeedback}</span>
          <button
            type="button"
            onClick={() => setStatusFeedback(null)}
            className="text-[11px] text-[var(--text-faint)] hover:text-[var(--text-normal)] shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Undo Delete Banner */}
      {undoEntry && (
        <div
          role="status"
          data-wisdom-undo="true"
          className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-secondary)] border border-amber-700/50 flex items-center justify-between gap-3 text-xs"
        >
          <span className="truncate">
            Deleted wisdom <strong>&ldquo;{undoEntry.item.headline}&rdquo;</strong>.
          </span>
          <button
            type="button"
            onClick={handleUndo}
            className="touch-target sm:min-h-0 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold flex items-center gap-1 shrink-0 transition-colors"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Undo</span>
          </button>
        </div>
      )}

      {/* Main Inspiration Card or Empty State */}
      {current ? (
        <div
          data-wisdom-card="true"
          className={`w-full rounded-2xl bg-gradient-to-br ${current.gradient} p-6 sm:p-8 text-white shadow-2xl flex flex-col justify-between space-y-6 relative overflow-hidden transition-all duration-300`}
        >
          <div className="absolute top-0 right-0 w-48 h-48 bg-white/10 rounded-full blur-3xl pointer-events-none" />

          <div className="space-y-4 relative z-10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-md border border-white/20 tracking-wider">
                  {current.category}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-black/30 border border-white/15 text-white/85">
                  {formatSourceBadge(current.source)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-white/85 font-medium truncate max-w-[220px]">
                  {current.bookTitle} • {current.author}
                </span>
                <button
                  type="button"
                  onClick={handleDeleteCurrent}
                  aria-label="Delete this wisdom card"
                  title="Delete this wisdom card"
                  className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg bg-black/25 hover:bg-rose-600/80 border border-white/15 text-white/85 hover:text-white transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <h2 className="text-xl font-extrabold leading-snug tracking-tight text-white">
              {current.headline}
            </h2>

            <p className="text-xs text-white/90 leading-relaxed font-sans">
              {current.insight}
            </p>

            {/* Quote Block */}
            <div className="p-4 rounded-xl bg-black/25 backdrop-blur-md border border-white/15 space-y-1.5">
              <div className="flex items-center gap-1.5 text-purple-200 text-[10px] uppercase font-mono tracking-wider">
                <Quote className="w-3 h-3" aria-hidden="true" />
                <span>Key Quote</span>
              </div>
              <p className="font-serif italic text-sm text-white/95 leading-relaxed">
                &ldquo;{current.quote}&rdquo;
              </p>
            </div>

            {/* Actionable Micro-Step */}
            <div className="text-[11px] text-white/90 pt-1">
              <strong>Today&apos;s Action:</strong> {current.actionableStep}
            </div>
          </div>

          {/* Action Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-white/15 relative z-10">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAddToDeck}
                className="px-3 py-2 rounded-xl bg-white/20 hover:bg-white/30 backdrop-blur-md text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
              >
                {addedDeckId === current.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                    <span>Added to Deck</span>
                  </>
                ) : (
                  <>
                    <Brain className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Flashcard</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleSaveToNote}
                className="px-3 py-2 rounded-xl bg-black/30 hover:bg-black/40 text-white text-xs font-medium flex items-center gap-1.5 border border-white/20 transition-colors"
              >
                {savedNoteId === current.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                    <span>Saved to Vault</span>
                  </>
                ) : (
                  <>
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save to Note</span>
                  </>
                )}
              </button>

              {onReflectInSolis && (
                <button
                  type="button"
                  onClick={() =>
                    onReflectInSolis({
                      bookId: current.bookId,
                      bookTitle: current.bookTitle,
                      bookAuthor: current.author,
                      resumeSpot: linkedBook ? formatResumeSpot(linkedBook) : current.headline,
                      progressPct: linkedBook ? Math.round((linkedBook.progress || 0) * 100) : undefined,
                      isFinished: linkedBook ? getEffectiveReadingStatus(linkedBook) === 'finished' : false,
                      quoteText: current.quote,
                      quoteLocation: current.headline,
                      source: 'home',
                    })
                  }
                  className="px-3 py-2 rounded-xl bg-amber-500/30 hover:bg-amber-500/45 text-amber-100 text-xs font-semibold flex items-center gap-1.5 border border-amber-300/30 transition-colors"
                >
                  <Feather className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reflect in Solis</span>
                </button>
              )}

              {linkedBook && onOpenBook && (
                <button
                  type="button"
                  onClick={() => onOpenBook(linkedBook)}
                  className="px-3 py-2 rounded-xl bg-black/25 hover:bg-black/40 text-white/90 text-xs font-medium flex items-center gap-1.5 border border-white/15 transition-colors"
                >
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Book</span>
                </button>
              )}
            </div>

            {/* Prev / Next carousel triggers */}
            {inspirations.length > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous wisdom card"
                  onClick={() =>
                    setCurrentIndex((prev) => (prev - 1 + inspirations.length) % inspirations.length)
                  }
                  className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Next wisdom card"
                  onClick={() => setCurrentIndex((prev) => (prev + 1) % inspirations.length)}
                  className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="py-12 px-6 rounded-2xl bg-[var(--bg-secondary)] border border-dashed border-[var(--border-subtle)] text-center space-y-3">
          <Sparkles className="w-7 h-7 text-purple-400 mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-[var(--text-normal)]">
            No Wisdom cards yet
          </p>
          <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
            Read 10% of a book, save a highlight, or click Generate above to synthesize personalized Wisdom cards from your library.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {books.length > 0 && (
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void onGenerateAutoBatch()}
                className="px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white font-semibold text-xs flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Generate from My Books</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRestoreStarters}
              className="px-3.5 py-2 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium text-xs flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restore Starter Cards</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
