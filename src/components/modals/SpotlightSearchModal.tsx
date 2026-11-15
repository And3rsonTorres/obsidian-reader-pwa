'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Search, 
  BookOpen, 
  FileText, 
  Highlighter, 
  Headphones, 
  Brain, 
  X, 
  ArrowRight,
  Sparkles
} from 'lucide-react';
import { workerSearchQuery } from '@/lib/workers/workerBridge';
import { SearchHit } from '@/workers/cryptoSearchWorker';

interface SpotlightSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToBook: (bookId: string) => void;
  onNavigateToNote: (noteId: string) => void;
  onNavigateToAudioCue?: (bookId: string, timestamp: number) => void;
  onNavigateToFlashcards?: () => void;
}

export const SpotlightSearchModal: React.FC<SpotlightSearchModalProps> = ({
  isOpen,
  onClose,
  onNavigateToBook,
  onNavigateToNote,
  onNavigateToAudioCue,
  onNavigateToFlashcards
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchHit[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [isSearching, setIsSearching] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const resultsContainerRef = useRef<HTMLDivElement>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Focus input upon open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setSelectedIndex(0);
      performSearch(query);
    } else {
      setQuery('');
      setResults([]);
    }
  }, [isOpen]);

  const performSearch = useCallback(async (text: string) => {
    if (!text.trim()) {
      setResults([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    try {
      const hits = await workerSearchQuery(text, 25);
      setResults(hits);
      setSelectedIndex(0);
    } catch (err) {
      console.error('Spotlight search error:', err);
    } finally {
      setIsSearching(false);
    }
  }, []);

  const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const text = e.target.value;
    setQuery(text);

    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      performSearch(text);
    }, 120);
  };

  // Filtered results by category
  const filteredResults = results.filter(r => 
    selectedCategory === 'All' || r.category === selectedCategory
  );

  const handleSelectHit = (hit: SearchHit) => {
    onClose();
    switch (hit.category) {
      case 'Books':
        onNavigateToBook(hit.id);
        break;
      case 'Notes':
        onNavigateToNote(hit.id);
        break;
      case 'Highlights':
        if (hit.sourceRef) onNavigateToBook(hit.sourceRef);
        break;
      case 'Transcripts':
        if (hit.sourceRef && onNavigateToAudioCue) {
          const [bookId, timeStr] = hit.sourceRef.split('#t=');
          const time = parseFloat(timeStr) || 0;
          onNavigateToAudioCue(bookId, time);
        }
        break;
      case 'Flashcards':
        if (onNavigateToFlashcards) onNavigateToFlashcards();
        break;
    }
  };

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % Math.max(1, filteredResults.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + filteredResults.length) % Math.max(1, filteredResults.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const current = filteredResults[selectedIndex];
      if (current) handleSelectHit(current);
    }
  };

  // Scroll active item into view
  useEffect(() => {
    const activeEl = document.getElementById(`spotlight-hit-${selectedIndex}`);
    if (activeEl && resultsContainerRef.current) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (!isOpen) return null;

  const categories = ['All', 'Books', 'Notes', 'Highlights', 'Transcripts', 'Flashcards'];

  return (
    <div 
      className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-start justify-center pt-20 p-4 select-none animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div 
        className="w-full max-w-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl overflow-hidden flex flex-col text-xs text-[var(--text-normal)]"
        onClick={e => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="p-3.5 border-b border-[var(--border-subtle)] flex items-center gap-3 bg-[var(--bg-primary)]">
          <Search className="w-5 h-5 text-purple-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={handleQueryChange}
            placeholder="Global Spotlight Search across all books, notes, highlights, and flashcards... (Ctrl+Shift+F)"
            className="flex-1 bg-transparent border-none outline-none text-sm text-white placeholder-[var(--text-faint)] font-sans"
          />
          {query && (
            <button
              onClick={() => { setQuery(''); setResults([]); }}
              className="p-1 rounded text-[var(--text-faint)] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg-tertiary)] text-[var(--text-faint)] border border-[var(--border-subtle)]">
            ESC
          </span>
        </div>

        {/* Category Pills & Stats */}
        <div className="px-4 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px] bg-[var(--bg-secondary)] overflow-x-auto">
          <div className="flex items-center gap-1.5">
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => { setSelectedCategory(cat); setSelectedIndex(0); }}
                className={`px-2 py-0.5 rounded-full font-mono text-[10px] transition-colors ${
                  selectedCategory === cat
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-muted)] hover:text-white hover:bg-[var(--bg-tertiary)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="text-[10px] font-mono text-[var(--text-faint)] shrink-0">
            {isSearching ? 'Searching...' : `${filteredResults.length} match${filteredResults.length === 1 ? '' : 'es'}`}
          </div>
        </div>

        {/* Results List */}
        <div 
          ref={resultsContainerRef}
          className="max-h-96 overflow-y-auto p-2 space-y-1 divide-y divide-[var(--border-subtle)]/40"
        >
          {filteredResults.length === 0 ? (
            <div className="py-12 text-center text-[var(--text-faint)] space-y-2">
              <Search className="w-8 h-8 mx-auto opacity-30 text-purple-400" />
              <p className="font-medium text-xs">
                {query ? 'No matching items found in your vault.' : 'Type keywords to search entire reading library & notes.'}
              </p>
              <p className="text-[10px] text-[var(--text-faint)]">
                Searches book chapters, literature notes, highlights, audio cues, and flashcards.
              </p>
            </div>
          ) : (
            filteredResults.map((hit, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={`${hit.category}-${hit.id}-${idx}`}
                  id={`spotlight-hit-${idx}`}
                  onClick={() => handleSelectHit(hit)}
                  className={`p-2.5 rounded-xl cursor-pointer transition-all flex items-start gap-3 ${
                    isSelected
                      ? 'bg-purple-950/40 border border-purple-500/40 shadow-sm'
                      : 'hover:bg-[var(--bg-tertiary)] border border-transparent'
                  }`}
                >
                  {/* Category Icon */}
                  <div className="mt-0.5 shrink-0">
                    {hit.category === 'Books' && <BookOpen className="w-4 h-4 text-emerald-400" />}
                    {hit.category === 'Notes' && <FileText className="w-4 h-4 text-purple-400" />}
                    {hit.category === 'Highlights' && <Highlighter className="w-4 h-4 text-amber-400" />}
                    {hit.category === 'Transcripts' && <Headphones className="w-4 h-4 text-sky-400" />}
                    {hit.category === 'Flashcards' && <Brain className="w-4 h-4 text-indigo-400" />}
                  </div>

                  {/* Hit Details */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-semibold truncate text-xs ${isSelected ? 'text-purple-300' : 'text-white'}`}>
                        {hit.title}
                      </span>
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-tertiary)] text-[var(--text-faint)] uppercase">
                        {hit.category}
                      </span>
                    </div>

                    <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 mt-1 leading-relaxed">
                      {hit.snippet}
                    </p>
                  </div>

                  {isSelected && (
                    <ArrowRight className="w-3.5 h-3.5 text-purple-400 self-center shrink-0" />
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="px-4 py-2 bg-[var(--bg-primary)] border-t border-[var(--border-subtle)] flex items-center justify-between text-[10px] text-[var(--text-faint)] font-mono">
          <div className="flex items-center gap-3">
            <span><strong className="text-[var(--text-normal)]">↑↓</strong> Navigate</span>
            <span><strong className="text-[var(--text-normal)]">↵</strong> Select</span>
            <span><strong className="text-[var(--text-normal)]">ESC</strong> Close</span>
          </div>
          <span>Indexed via Background Web Worker</span>
        </div>
      </div>
    </div>
  );
};
