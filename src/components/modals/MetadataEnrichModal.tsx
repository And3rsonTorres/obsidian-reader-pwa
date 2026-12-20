'use client';

import React, { useState, useEffect } from 'react';
import { 
  X, 
  Search, 
  Sparkles, 
  Image as ImageIcon, 
  Check, 
  RefreshCw, 
  Upload, 
  Layers, 
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Plus,
  ShieldCheck
} from 'lucide-react';
import { Book } from '@/types/book';
import { 
  CandidateMetadata, 
  searchMetadataAndCovers 
} from '@/lib/metadata/metadataService';

interface MetadataEnrichModalProps {
  isOpen: boolean;
  onClose: () => void;
  book: Book | null;
  allBooks: Book[];
  onSaveBook: (updatedBook: Book) => Promise<void>;
  onSelectBook: (book: Book) => void;
  onUpdateSeriesOrder?: (seriesTitle: string, orderedIds: string[]) => Promise<void>;
  onEncryptSyncBook?: (book: Book) => void;
  isTursoConfigured?: boolean;
}

export const MetadataEnrichModal: React.FC<MetadataEnrichModalProps> = ({
  isOpen,
  onClose,
  book,
  allBooks,
  onSaveBook,
  onSelectBook,
  onUpdateSeriesOrder,
  onEncryptSyncBook,
  isTursoConfigured = false
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [candidates, setCandidates] = useState<CandidateMetadata[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState<CandidateMetadata | null>(null);

  // Form Fields
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [description, setDescription] = useState('');
  const [seriesTitle, setSeriesTitle] = useState('');
  const [episodeNumber, setEpisodeNumber] = useState<number | undefined>(undefined);
  const [seasonNumber, setSeasonNumber] = useState<number | undefined>(undefined);
  const [tags, setTags] = useState('');

  useEffect(() => {
    if (book) {
      setTitle(book.title);
      setAuthor(book.author || '');
      setCoverUrl(book.coverUrl || '');
      setDescription(book.description || '');
      setSeriesTitle(book.seriesTitle || '');
      setEpisodeNumber(book.episodeNumber);
      setSeasonNumber(book.seasonNumber || 1);
      setTags((book.tags || []).join(', '));
      setSearchQuery(book.title);
      setCandidates([]);
      setSelectedCandidate(null);
    }
  }, [book]);

  if (!isOpen || !book) return null;

  const performSearch = async (queryText?: string, coverOnly = false) => {
    const q = (queryText || searchQuery).trim();
    if (!q) return;

    setIsLoading(true);
    try {
      const results = await searchMetadataAndCovers(q, book.format);
      setCandidates(results);
      if (results.length > 0) {
        const top = results.find(r => Boolean(r.coverUrl)) || results[0];
        if (top) {
          if (coverOnly) {
            applyCoverOnly(top);
          } else if (!coverUrl || coverUrl.startsWith('blob:')) {
            applyCandidate(top);
          }
        }
      }
    } catch (err) {
      console.error('Failed to search covers and metadata', err);
    } finally {
      setIsLoading(false);
    }
  };

  const applyCoverOnly = (candidate: CandidateMetadata) => {
    setSelectedCandidate(candidate);
    if (candidate.coverUrl) {
      setCoverUrl(candidate.coverUrl);
    }
  };

  const applyCandidate = (candidate: CandidateMetadata) => {
    setSelectedCandidate(candidate);
    if (candidate.coverUrl) setCoverUrl(candidate.coverUrl);
    if (candidate.title && candidate.title !== 'Unknown Author') setTitle(candidate.title);
    if (candidate.author && candidate.author !== 'Unknown Author') setAuthor(candidate.author);
    if (candidate.description) setDescription(candidate.description);
    if (candidate.seriesTitle) setSeriesTitle(candidate.seriesTitle);
    if (candidate.episodeNumber) setEpisodeNumber(candidate.episodeNumber);
    if (candidate.seasonNumber) setSeasonNumber(candidate.seasonNumber);
    if (candidate.tags && candidate.tags.length > 0) {
      const merged = Array.from(new Set([...tags.split(',').map(t => t.trim()).filter(Boolean), ...candidate.tags]));
      setTags(merged.join(', '));
    }
  };

  const handleCustomImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setCoverUrl(reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSave = async () => {
    const splitTags = tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
    const updatedBook: Book = {
      ...book,
      title: title.trim() || book.title,
      author: author.trim() || 'Unknown Author',
      coverUrl: coverUrl.trim() || undefined,
      description: description.trim() || undefined,
      seriesTitle: seriesTitle.trim() || undefined,
      episodeNumber: episodeNumber ? Number(episodeNumber) : undefined,
      seasonNumber: seasonNumber ? Number(seasonNumber) : undefined,
      tags: splitTags
    };

    await onSaveBook(updatedBook);
    onClose();
  };

  // Connected episodes sharing the same seriesTitle
  const connectedEpisodes = allBooks.filter(b => 
    b.id !== book.id && 
    seriesTitle.trim() && 
    b.seriesTitle?.toLowerCase().trim() === seriesTitle.toLowerCase().trim()
  ).sort((a, b) => (a.episodeNumber || 0) - (b.episodeNumber || 0));

  return (
    <div 
      className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div 
        role="dialog"
        aria-modal="true"
        onClick={e => e.stopPropagation()}
        className="w-full max-w-2xl bg-[var(--surface-pane)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] animate-in fade-in zoom-in-95 text-xs text-[var(--text-normal)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-purple-950/70 border border-purple-700/50 flex items-center justify-center text-purple-300 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-[var(--text-normal)] truncate">
                Thumbnail &amp; Metadata Enrichment
              </h3>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                Auto-search book covers, fetch synopsis, and connect multi-episode series
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="touch-target p-1.5 rounded-lg text-[var(--text-faint)] hover:text-white hover:bg-[var(--bg-tertiary)] shrink-0 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 space-y-6 overflow-y-auto flex-1 safe-bottom">
          {/* 1. Cover & Quick Search Row */}
          <div className="flex flex-col sm:flex-row gap-5">
            {/* Current Cover Preview */}
            <div className="w-32 shrink-0 flex flex-col items-center gap-2 mx-auto sm:mx-0">
              <div className="w-32 h-44 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] overflow-hidden flex items-center justify-center relative group shadow-md">
                {coverUrl ? (
                  <img 
                    src={coverUrl} 
                    alt={title}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-[var(--text-faint)]">
                    <ImageIcon className="w-8 h-8 opacity-50" />
                    <span className="text-[10px]">No Thumbnail</span>
                  </div>
                )}
                {/* Upload Overlay */}
                <label className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center cursor-pointer transition-opacity text-white text-[10px] gap-1">
                  <Upload className="w-4 h-4" />
                  <span>Upload Image</span>
                  <input 
                    type="file" 
                    accept="image/*" 
                    onChange={handleCustomImageUpload} 
                    className="hidden" 
                  />
                </label>
              </div>
              <span className="text-[10px] text-[var(--text-muted)] text-center">Click cover to upload file</span>
            </div>

            {/* Search Input & Candidate Grid */}
            <div className="flex-1 space-y-3">
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-[var(--text-faint)] uppercase block">
                  Search Cover & Metadata Archives (Open Library / iTunes)
                </label>
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 min-w-[160px]">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[var(--text-faint)]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && performSearch()}
                      placeholder="Search title, author, or ISBN..."
                      className="w-full bg-[var(--bg-primary)] border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-lg pl-8 pr-3 py-1.5 text-xs text-white outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => performSearch(undefined, true)}
                    disabled={isLoading}
                    data-testid="fetch-cover-only-btn"
                    title="Fetch only the book cover without changing title, author, or synopsis"
                    className="px-3 py-1.5 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium text-xs flex items-center gap-1 shrink-0 transition-all disabled:opacity-50"
                  >
                    {isLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5 text-purple-300" />}
                    <span>Get Cover Only</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => performSearch(undefined, false)}
                    disabled={isLoading}
                    className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white font-medium text-xs flex items-center gap-1 shrink-0 transition-all disabled:opacity-50"
                  >
                    {isLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    <span>Search All</span>
                  </button>
                </div>
              </div>

              {/* Candidates Carousel / Grid */}
              <div className="space-y-1.5">
                <span className="text-[10px] text-[var(--text-muted)]">
                  {candidates.length > 0 ? `Found ${candidates.length} matching covers (Click card to apply all, or tap "Cover Only"):` : 'Tap "Get Cover Only" or "Search All" to look up Open Library / iTunes on demand'}
                </span>
                
                {isLoading ? (
                  <div className="p-4 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] flex items-center justify-center gap-2 text-[var(--text-muted)]">
                    <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                    <span>Searching cover databases...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-40 overflow-y-auto p-1">
                    {candidates.map((cand, idx) => (
                      <div
                        key={idx}
                        onClick={() => applyCandidate(cand)}
                        className={`p-1.5 rounded-lg border cursor-pointer transition-all flex flex-col items-center gap-1 group text-center relative ${
                          selectedCandidate === cand
                            ? 'border-purple-400 bg-purple-950/40 ring-2 ring-purple-500/40'
                            : 'border-[var(--border-subtle)] hover:border-purple-400/60 bg-[var(--bg-primary)]'
                        }`}
                      >
                        {cand.coverUrl ? (
                          <img 
                            src={cand.coverUrl} 
                            alt={cand.title}
                            loading="lazy"
                            className="w-14 h-20 object-cover rounded shadow-xs" 
                          />
                        ) : (
                          <div className="w-14 h-20 bg-[var(--bg-secondary)] rounded flex items-center justify-center text-[9px] text-[var(--text-faint)]">
                            No Cover
                          </div>
                        )}
                        <span className="text-[9px] font-medium text-[var(--text-normal)] line-clamp-1 w-full">{cand.title}</span>
                        <span className="text-[8px] text-[var(--text-faint)] line-clamp-1 w-full">{cand.author}</span>
                        {cand.coverUrl && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              applyCoverOnly(cand);
                            }}
                            className="mt-0.5 px-1.5 py-0.5 rounded bg-[var(--bg-tertiary)] hover:bg-purple-600/40 text-[9px] font-medium text-purple-200 border border-[var(--border-subtle)] w-full transition-colors"
                          >
                            Cover Only
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 2. Metadata Form Fields */}
          <div className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-semibold text-[var(--text-faint)] uppercase block mb-1">
                  Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className="w-full bg-[var(--bg-primary)] border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-semibold text-[var(--text-faint)] uppercase block mb-1">
                  Author / Creator
                </label>
                <input
                  type="text"
                  value={author}
                  onChange={e => setAuthor(e.target.value)}
                  className="w-full bg-[var(--bg-primary)] border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-semibold text-[var(--text-faint)] uppercase block mb-1">
                Synopsis / Description
              </label>
              <textarea
                value={description}
                onChange={e => setDescription(e.target.value)}
                rows={3}
                placeholder="Book or episode summary..."
                className="w-full bg-[var(--bg-primary)] border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-lg p-2.5 text-xs text-white outline-none resize-none leading-relaxed"
              />
            </div>
          </div>

          {/* 3. MULTI-EPISODE & SERIES CONNECTION */}
          <div className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" />
                <span className="font-bold text-xs text-white">Multi-Episode & Series Connection</span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800/40">
                Connected Episodes
              </span>
            </div>

            <p className="text-[11px] text-[var(--text-muted)]">
              Connect this item to other episodes or volumes. Content sharing the same Series Name connects in sequential order with auto-next transitions and Up Next in Series suggestions.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
              <div className="sm:col-span-2">
                <label className="text-[10px] font-semibold text-[var(--text-faint)] uppercase block mb-1">
                  Series / Show Name
                </label>
                <input
                  type="text"
                  value={seriesTitle}
                  onChange={e => setSeriesTitle(e.target.value)}
                  placeholder="e.g. Deep Work, Dan Carlin Hardcore History"
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] focus:border-cyan-400 rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>

              <div className="flex gap-2">
                <div className="w-1/2">
                  <label className="text-[10px] font-semibold text-[var(--text-faint)] uppercase block mb-1">
                    Ep #
                  </label>
                  <input
                    type="number"
                    value={episodeNumber ?? ''}
                    onChange={e => setEpisodeNumber(e.target.value ? parseInt(e.target.value, 10) : undefined)}
                    placeholder="1"
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] focus:border-cyan-400 rounded-lg px-3 py-1.5 text-xs text-white outline-none font-mono"
                  />
                </div>

                <div className="w-1/2">
                  <label className="text-[10px] font-semibold text-[var(--text-faint)] uppercase block mb-1">
                    Season
                  </label>
                  <input
                    type="number"
                    value={seasonNumber ?? 1}
                    onChange={e => setSeasonNumber(e.target.value ? parseInt(e.target.value, 10) : undefined)}
                    placeholder="1"
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] focus:border-cyan-400 rounded-lg px-3 py-1.5 text-xs text-white outline-none font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Connected Episodes & Manual Part Reorder / Linker */}
            {(() => {
              const effectiveSeries = seriesTitle.trim();
              const fullSeriesChain = effectiveSeries
                ? [
                    { ...book, title: title || book.title, episodeNumber: episodeNumber ?? 1, seriesTitle: effectiveSeries },
                    ...connectedEpisodes
                  ].sort((a, b) => (a.episodeNumber || 0) - (b.episodeNumber || 0))
                : [];
              const unlinkedCandidates = allBooks.filter(
                b =>
                  b.id !== book.id &&
                  b.format === book.format &&
                  (!effectiveSeries || b.seriesTitle?.toLowerCase().trim() !== effectiveSeries.toLowerCase())
              );

              const handleMovePart = async (index: number, delta: -1 | 1) => {
                if (!onUpdateSeriesOrder || !effectiveSeries) return;
                const nextIdx = index + delta;
                if (nextIdx < 0 || nextIdx >= fullSeriesChain.length) return;
                const ids = fullSeriesChain.map(item => item.id);
                const [moved] = ids.splice(index, 1);
                ids.splice(nextIdx, 0, moved);
                await onUpdateSeriesOrder(effectiveSeries, ids);
                // Keep local episodeNumber field synchronized
                const newPos = ids.indexOf(book.id);
                if (newPos >= 0) setEpisodeNumber(newPos + 1);
              };

              const handleAttachOtherBook = async (otherId: string) => {
                if (!otherId || !onUpdateSeriesOrder) return;
                const targetSeries = effectiveSeries || title.trim() || book.title;
                if (!effectiveSeries) setSeriesTitle(targetSeries);
                const existingIds = fullSeriesChain.length > 0 ? fullSeriesChain.map(i => i.id) : [book.id];
                await onUpdateSeriesOrder(targetSeries, [...existingIds, otherId]);
              };

              return (
                <div className="space-y-2.5">
                  {fullSeriesChain.length > 1 && (
                    <div className="p-3 rounded-xl bg-cyan-950/20 border border-cyan-800/40 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-cyan-300 uppercase tracking-wider">
                          Linked Parts in Series ({fullSeriesChain.length} Total)
                        </span>
                        <span className="text-[10px] text-cyan-400/70">Use ↑↓ to reorder</span>
                      </div>
                      <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                        {fullSeriesChain.map((ep, idx) => {
                          const isCurrent = ep.id === book.id;
                          return (
                            <div
                              key={ep.id}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                                isCurrent
                                  ? 'bg-cyan-900/50 border-cyan-500/60 text-white font-semibold'
                                  : 'bg-[var(--bg-secondary)] border-cyan-800/30 text-cyan-200'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isCurrent) {
                                    onClose();
                                    onSelectBook(ep);
                                  }
                                }}
                                className="flex items-center gap-1.5 min-w-0 text-left flex-1"
                              >
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-black/30 text-cyan-300 shrink-0">
                                  Part {idx + 1}
                                </span>
                                <span className="truncate">{ep.title}</span>
                                {isCurrent && <span className="text-[9px] text-cyan-300 shrink-0">(This)</span>}
                                {!isCurrent && <ArrowRight className="w-3 h-3 text-cyan-400 shrink-0 ml-auto" />}
                              </button>
                              {onUpdateSeriesOrder && (
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMovePart(idx, -1)}
                                    className="p-0.5 rounded hover:bg-white/10 disabled:opacity-25"
                                    title="Move earlier"
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === fullSeriesChain.length - 1}
                                    onClick={() => handleMovePart(idx, 1)}
                                    className="p-0.5 rounded hover:bg-white/10 disabled:opacity-25"
                                    title="Move later"
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Manual Linker Dropdown to Connect Another Book/Part */}
                  {onUpdateSeriesOrder && unlinkedCandidates.length > 0 && (
                    <div className="flex items-center gap-2">
                      <Plus className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <select
                        defaultValue=""
                        onChange={e => {
                          if (e.target.value) {
                            handleAttachOtherBook(e.target.value);
                            e.target.value = '';
                          }
                        }}
                        className="flex-1 bg-[var(--bg-primary)] border border-[var(--border-subtle)] focus:border-cyan-400 rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-normal)] outline-none"
                      >
                        <option value="">+ Connect another {book.format.toUpperCase()} part into this series...</option>
                        {unlinkedCandidates.map(cand => (
                          <option key={cand.id} value={cand.id}>
                            {cand.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 bg-[var(--bg-secondary)] border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-[var(--text-muted)] hover:text-white hover:bg-[var(--bg-tertiary)] transition-colors"
            >
              Cancel
            </button>
            {isTursoConfigured && onEncryptSyncBook && (
              <button
                type="button"
                onClick={() => onEncryptSyncBook(book)}
                className="px-3 py-2 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-700/50 text-emerald-300 font-medium text-xs flex items-center gap-1.5 transition-colors"
                title="Encrypt binary chunks (AES-256-GCM) and sync to Turso"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{book.cloudSyncStatus === 'synced' ? 'Re-Sync Encrypted' : 'Encrypt to Turso'}</span>
              </button>
            )}
          </div>

          <button
            onClick={handleSave}
            className="px-5 py-2 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md transition-all"
          >
            <Check className="w-4 h-4" />
            <span>Save Metadata &amp; Thumbnail</span>
          </button>
        </div>
      </div>
    </div>
  );
};
