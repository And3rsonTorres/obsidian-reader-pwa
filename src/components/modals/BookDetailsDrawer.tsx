'use client';

import React, { useState, useEffect } from 'react';
import { 
  X, 
  Sparkles, 
  BookOpen, 
  FileText, 
  Headphones, 
  Calendar, 
  User, 
  Tag, 
  ExternalLink, 
  Check, 
  Layers, 
  BrainCircuit, 
  FilePlus, 
  Flame, 
  RefreshCw,
  Clock,
  Bookmark,
  Star,
  Feather
} from 'lucide-react';
import { Book, BookHighlight, ReadingStatus } from '@/types/book';
import { generateBookSummary, BookSummaryResult } from '@/lib/ai/summaryService';
import { generateLiteratureNote } from '@/lib/notes/literatureNoteGenerator';
import { generateFlashcardsFromBook } from '@/lib/spacedRepetition/flashcardGenerator';
import { VaultNote } from '@/types/vault';
import { Flashcard } from '@/types/flashcard';
import { BookFormatBadge } from '@/components/common/BookFormatBadge';
import { BookCoverImage } from '@/components/common/BookCoverImage';
import { SolisLogo } from '@/components/common/BrandMark';
import { getEffectiveReadingStatus, READING_STATUS_OPTIONS } from '@/lib/readers/bookStatus';
import { formatResumeSpot } from '@/lib/readers/readingSuggestions';
import { SolisReflectionPayload } from '@/lib/appLinks';

interface BookDetailsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  book: Book | null;
  highlights?: BookHighlight[];
  geminiApiKey?: string;
  onSaveBook: (updated: Book) => Promise<void>;
  onExportNote: (note: VaultNote) => void;
  onAddFlashcards: (cards: Flashcard[]) => void;
  onOpenReader: (book: Book) => void;
  onReflectInSolis?: (payload: SolisReflectionPayload) => void;
}

export const BookDetailsDrawer: React.FC<BookDetailsDrawerProps> = ({
  isOpen,
  onClose,
  book,
  highlights = [],
  geminiApiKey,
  onSaveBook,
  onExportNote,
  onAddFlashcards,
  onOpenReader,
  onReflectInSolis
}) => {
  const [summaryResult, setSummaryResult] = useState<BookSummaryResult | null>(null);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);
  const [hasExportedNote, setHasExportedNote] = useState(false);
  const [hasGeneratedCards, setHasGeneratedCards] = useState(false);
  const [activeTab, setActiveTab] = useState<'summary' | 'synopsis' | 'highlights'>('summary');
  const [coverError, setCoverError] = useState(false);

  // Synchronize book's existing summary / takeaways if present
  useEffect(() => {
    if (book) {
      setHasExportedNote(false);
      setHasGeneratedCards(false);
      setCoverError(false);

      if (book.summary && book.keyTakeaways && book.keyTakeaways.length > 0) {
        setSummaryResult({
          summary: book.summary,
          keyTakeaways: book.keyTakeaways,
          engineUsed: 'heuristic',
          readingTimeMinutes: book.totalPages ? Math.round(book.totalPages * 1.8) : 120
        });
      } else {
        // Automatically synthesize on first open if empty
        handleSynthesizeSummary(book);
      }
    }
  }, [book?.id]);

  // Handle Escape key dismissal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !book) return null;

  const handleSynthesizeSummary = async (targetBook: Book) => {
    setIsGeneratingSummary(true);
    try {
      const res = await generateBookSummary(targetBook, {
        apiKey: geminiApiKey,
        highlights
      });
      setSummaryResult(res);

      // Persist summary and takeaways on the book object in IndexedDB
      const updated: Book = {
        ...targetBook,
        summary: res.summary,
        keyTakeaways: res.keyTakeaways
      };
      await onSaveBook(updated);
    } catch (err) {
      console.error('Failed to generate summary:', err);
    } finally {
      setIsGeneratingSummary(false);
    }
  };

  const handleExportLiteratureNote = () => {
    const note = generateLiteratureNote(
      book,
      highlights,
      summaryResult?.summary,
      summaryResult?.keyTakeaways || []
    );
    onExportNote(note);
    setHasExportedNote(true);
  };

  const handleGenerateCards = () => {
    const cards = generateFlashcardsFromBook(
      book,
      summaryResult?.keyTakeaways || [],
      highlights
    );
    onAddFlashcards(cards);
    setHasGeneratedCards(true);
  };

  const isBlobUrl = Boolean(book.coverUrl && book.coverUrl.startsWith('blob:'));
  const showCoverFallback = !book.coverUrl || coverError || isBlobUrl;
  const bookHighlights = highlights.filter(h => h.bookId === book.id || !h.bookId);

  return (
    <div 
      className="fixed inset-0 z-50 overflow-hidden flex justify-end bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div 
        className="w-full max-w-xl h-full bg-[var(--bg-secondary)] border-l border-[var(--border-subtle)] shadow-2xl flex flex-col justify-between overflow-hidden relative animate-in slide-in-from-right duration-300"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label={`Details and Summary for ${book.title}`}
      >
        {/* Top Header Bar */}
        <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-primary)]/80 backdrop-blur shrink-0">
          <div className="flex items-center gap-2">
            <BookFormatBadge format={book.format} size="xs" />
            <span className="text-xs text-[var(--text-muted)] font-medium">Book Details & Insights</span>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-white flex items-center justify-center transition-colors"
            aria-label="Close drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Main Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          
          {/* Hero Metadata Overview Card */}
          <div className="flex gap-4 p-4 rounded-2xl bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
            {/* Cover Image */}
            <div className="w-24 shrink-0 shadow-lg">
              <BookCoverImage book={book} aspectRatio="aspect-[3/4]" showBadge={false} />
            </div>

            {/* Book Meta Details */}
            <div className="flex-1 min-w-0 flex flex-col justify-between">
              <div>
                {book.seriesTitle && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-950/80 text-amber-300 border border-amber-800/50 mb-1 inline-block truncate max-w-full">
                    ⚡ {book.seriesTitle} {book.episodeNumber ? `• Part ${book.episodeNumber}` : ''}
                  </span>
                )}
                <h2 className="text-base font-bold text-[var(--text-normal)] leading-tight line-clamp-2">
                  {book.title}
                </h2>
                <p className="text-xs text-[var(--accent)] font-medium mt-0.5">
                  {book.author}
                </p>
                <div className="flex items-center gap-2 mt-2 text-[11px] text-[var(--text-faint)] font-mono">
                  {book.publishYear && <span>{book.publishYear}</span>}
                  {book.publisher && <span>• {book.publisher}</span>}
                </div>
              </div>

              {/* Reading Progress */}
              <div className="mt-3">
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-[var(--text-muted)]">Progress</span>
                  <span className="font-mono text-[var(--accent)] font-semibold">
                    {Math.round((book.progress || 0) * 100)}%
                  </span>
                </div>
                <div className="w-full bg-[var(--bg-tertiary)] h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-[var(--accent)] h-full transition-all"
                    style={{ width: `${Math.round((book.progress || 0) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Reading Status Override & Favorite Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs">
            <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Reading status">
              {READING_STATUS_OPTIONS.map((opt) => {
                const effective = getEffectiveReadingStatus(book);
                const isActive = effective === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      const nextStatus: ReadingStatus | undefined =
                        book.readingStatus === opt.id ? undefined : opt.id;
                      void onSaveBook({ ...book, readingStatus: nextStatus });
                    }}
                    className={`touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                      isActive
                        ? opt.badgeClass
                        : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                    }`}
                    title={
                      book.readingStatus === opt.id
                        ? 'Click again to reset to automatic progress status'
                        : `Mark as ${opt.label}`
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-pressed={Boolean(book.isFavorite)}
              aria-label={`Favorite ${book.title}`}
              onClick={() => void onSaveBook({ ...book, isFavorite: !book.isFavorite })}
              className={`touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1.5 transition-colors ${
                book.isFavorite
                  ? 'bg-amber-950/60 border-amber-600/50 text-amber-300'
                  : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-amber-300'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${book.isFavorite ? 'fill-amber-400 text-amber-400' : ''}`} aria-hidden="true" />
              <span>Favorite</span>
            </button>
          </div>

          {/* Subview Tabs: Summary / Synopsis / Highlights */}
          <div className="flex items-center border-b border-[var(--border-subtle)] gap-2 text-xs">
            <button
              onClick={() => setActiveTab('summary')}
              className={`pb-2.5 px-1 font-semibold flex items-center gap-1.5 transition-colors border-b-2 ${
                activeTab === 'summary'
                  ? 'border-[var(--accent)] text-[var(--text-normal)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Executive Takeaways</span>
            </button>

            <button
              onClick={() => setActiveTab('synopsis')}
              className={`pb-2.5 px-1 font-semibold flex items-center gap-1.5 transition-colors border-b-2 ${
                activeTab === 'synopsis'
                  ? 'border-[var(--accent)] text-[var(--text-normal)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-purple-400" />
              <span>Official Synopsis</span>
            </button>

            <button
              onClick={() => setActiveTab('highlights')}
              className={`pb-2.5 px-1 font-semibold flex items-center gap-1.5 transition-colors border-b-2 ${
                activeTab === 'highlights'
                  ? 'border-[var(--accent)] text-[var(--text-normal)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 text-emerald-400" />
              <span>Highlights ({bookHighlights.length})</span>
            </button>
          </div>

          {/* TAB 1: EXECUTIVE TAKEAWAYS */}
          {activeTab === 'summary' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[var(--text-normal)]">Key Insights & Principles</span>
                  {summaryResult && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/60 text-emerald-300 border border-emerald-800/40">
                      via {summaryResult.engineUsed === 'window.ai' ? 'On-Device AI' : (summaryResult.engineUsed === 'gemini' ? 'Gemini Flash' : 'Headway Engine')}
                    </span>
                  )}
                </div>

                <button
                  onClick={() => handleSynthesizeSummary(book)}
                  disabled={isGeneratingSummary}
                  className="flex items-center gap-1 text-[11px] text-[var(--accent)] hover:text-[var(--accent-hover)] font-medium disabled:opacity-50"
                  title="Re-run AI summarization"
                >
                  <RefreshCw className={`w-3 h-3 ${isGeneratingSummary ? 'animate-spin' : ''}`} />
                  <span>{isGeneratingSummary ? 'Synthesizing...' : 'Re-synthesize'}</span>
                </button>
              </div>

              {/* Executive Summary Blurb */}
              {summaryResult?.summary && (
                <div className="p-3.5 rounded-xl bg-purple-950/20 border border-purple-800/30 text-xs text-[var(--text-normal)] leading-relaxed">
                  <p className="font-semibold text-purple-300 mb-1 flex items-center gap-1.5">
                    <span>⚡ Executive Synopsis</span>
                  </p>
                  <p className="text-[var(--text-normal)]">{summaryResult.summary}</p>
                </div>
              )}

              {/* Takeaways List */}
              <div className="space-y-2.5">
                {summaryResult?.keyTakeaways && summaryResult.keyTakeaways.length > 0 ? (
                  summaryResult.keyTakeaways.map((takeaway, idx) => (
                    <div 
                      key={idx}
                      className="p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] flex items-start gap-3 text-xs leading-relaxed group hover:border-[var(--accent)] transition-colors"
                    >
                      <div className="w-5 h-5 rounded-full bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] flex items-center justify-center font-mono text-[10px] font-bold text-[var(--accent)] shrink-0 mt-0.5">
                        {idx + 1}
                      </div>
                      <div className="flex-1 text-[var(--text-normal)]">
                        {takeaway}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="py-8 text-center text-xs text-[var(--text-muted)] space-y-2">
                    <p>No summary generated yet.</p>
                    <button
                      onClick={() => handleSynthesizeSummary(book)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white font-medium text-xs shadow-md"
                    >
                      Generate Executive Summary
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: OFFICIAL SYNOPSIS */}
          {activeTab === 'synopsis' && (
            <div className="space-y-3 animate-in fade-in">
              <h4 className="text-xs font-bold text-[var(--text-normal)]">Publisher Description & Blurb</h4>
              {book.description ? (
                <div className="p-4 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs text-[var(--text-normal)] leading-relaxed whitespace-pre-line">
                  {book.description}
                </div>
              ) : (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                  No publisher blurb available. Use the Sparkles icon on the library card to auto-enrich from iTunes or Open Library.
                </p>
              )}
            </div>
          )}

          {/* TAB 3: HIGHLIGHTS */}
          {activeTab === 'highlights' && (
            <div className="space-y-3 animate-in fade-in">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[var(--text-normal)]">Saved Highlights ({bookHighlights.length})</h4>
              </div>

              {bookHighlights.length > 0 ? (
                <div className="space-y-2.5">
                  {bookHighlights.map((h, i) => (
                    <div key={h.id || i} className="p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs space-y-1.5">
                      <p className="italic text-[var(--text-normal)]">"{h.text}"</p>
                      <div className="flex items-center justify-between text-[10px] text-[var(--text-faint)]">
                        <span>{h.pageNumber ? `Page ${h.pageNumber}` : (h.chapterIndex !== undefined ? `Chapter ${h.chapterIndex + 1}` : '')}</span>
                        <div className="flex items-center gap-2">
                          <span className="capitalize">{h.color}</span>
                          {onReflectInSolis && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onReflectInSolis({
                                  bookId: book.id,
                                  bookTitle: book.title,
                                  bookAuthor: book.author,
                                  resumeSpot: formatResumeSpot(book),
                                  progressPct: Math.round((book.progress || 0) * 100),
                                  isFinished: getEffectiveReadingStatus(book) === 'finished',
                                  quoteText: h.text,
                                  quoteLocation: h.pageNumber
                                    ? `Page ${h.pageNumber}`
                                    : h.chapterIndex !== undefined
                                    ? `Chapter ${h.chapterIndex + 1}`
                                    : undefined,
                                  source: 'details',
                                });
                              }}
                              className="px-2 py-0.5 rounded-md bg-amber-950/60 border border-amber-700/40 text-amber-300 hover:bg-amber-900/60 font-semibold flex items-center gap-1 transition-colors"
                            >
                              <Feather className="w-2.5 h-2.5" aria-hidden="true" />
                              <span>Reflect in Solis</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                  No highlights saved yet. Highlight passages in the reader to collect them here.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Bottom Actions Bar */}
        <div className="p-4 border-t border-[var(--border-subtle)] bg-[var(--bg-primary)] shrink-0 space-y-2">
          {/* Fast Knowledge Actions */}
          <div className="grid grid-cols-2 gap-2">
            {/* Export Obsidian Literature Note */}
            <button
              type="button"
              onClick={handleExportLiteratureNote}
              className={`py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm ${
                hasExportedNote
                  ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-800/60'
                  : 'bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] text-[var(--text-normal)] border border-[var(--border-subtle)]'
              }`}
            >
              {hasExportedNote ? <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" /> : <FilePlus className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />}
              <span>{hasExportedNote ? 'Saved to Vault' : 'Export Literature Note'}</span>
            </button>

            {/* Generate Flashcards */}
            <button
              type="button"
              onClick={handleGenerateCards}
              className={`py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm ${
                hasGeneratedCards
                  ? 'bg-amber-950/80 text-amber-300 border border-amber-800/60'
                  : 'bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] text-[var(--text-normal)] border border-[var(--border-subtle)]'
              }`}
            >
              {hasGeneratedCards ? <Check className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" /> : <Flame className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />}
              <span>{hasGeneratedCards ? 'Cards Added to Deck' : 'Generate Flashcards'}</span>
            </button>
          </div>

          {onReflectInSolis && (
            <button
              type="button"
              onClick={() => {
                onClose();
                const topHighlight = bookHighlights[0];
                const topQuote = topHighlight
                  ? {
                      text: topHighlight.text,
                      location: topHighlight.pageNumber
                        ? `Page ${topHighlight.pageNumber}`
                        : topHighlight.chapterIndex !== undefined
                        ? `Chapter ${topHighlight.chapterIndex + 1}`
                        : undefined,
                    }
                  : book.recentQuotes?.[0]
                  ? { text: book.recentQuotes[0].text, location: book.recentQuotes[0].locationLabel }
                  : undefined;
                onReflectInSolis({
                  bookId: book.id,
                  bookTitle: book.title,
                  bookAuthor: book.author,
                  resumeSpot: formatResumeSpot(book),
                  progressPct: Math.round((book.progress || 0) * 100),
                  isFinished: getEffectiveReadingStatus(book) === 'finished',
                  quoteText: topQuote?.text,
                  quoteLocation: topQuote?.location,
                  source: 'details',
                });
              }}
              className="touch-target sm:min-h-0 w-full py-2 px-4 rounded-xl bg-amber-950/60 hover:bg-amber-900/70 active:scale-[0.98] border border-amber-600/50 text-amber-200 font-semibold text-xs flex items-center justify-center gap-2 transition-all"
            >
              <SolisLogo className="w-4 h-4 shrink-0" />
              <span>Write Your Thoughts in Solis</span>
            </button>
          )}

          {/* Primary CTA: Open in Reader */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenReader(book);
            }}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-purple-950/40 transition-all"
          >
            <BookOpen className="w-4 h-4" aria-hidden="true" />
            <span>Read &ldquo;{book.title.slice(0, 30)}{book.title.length > 30 ? '...' : ''}&rdquo; Now</span>
          </button>
        </div>
      </div>
    </div>
  );
};
