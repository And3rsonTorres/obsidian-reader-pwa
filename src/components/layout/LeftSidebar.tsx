'use client';

import React, { useState } from 'react';
import { 
  Folder, 
  FileText, 
  Plus, 
  Search, 
  Tag, 
  ListTree, 
  BookOpen, 
  ChevronRight, 
  ChevronDown, 
  HardDrive,
  Headphones,
  Image as ImageIcon,
  Trash2,
  Upload
} from 'lucide-react';
import { Book } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { SidebarTab } from '@/types/workspace';

interface LeftSidebarProps {
  books: Book[];
  notes: VaultNote[];
  selectedBookId: string | null;
  selectedNoteId: string | null;
  onSelectBook: (book: Book) => void;
  onSelectNote: (note: VaultNote) => void;
  onCreateNote: () => void;
  onDeleteNote: (noteId: string) => void;
  onDeleteBook: (bookId: string) => void;
  onConnectLocalFolder: () => void;
  hasFsaConnected: boolean;
  activeTab: SidebarTab;
  setActiveTab: (tab: SidebarTab) => void;
  currentBookToc?: { title: string; chapterIndex: number }[];
  onSelectTocChapter?: (index: number) => void;
  onOpenImportModal?: () => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  books,
  notes,
  selectedBookId,
  selectedNoteId,
  onSelectBook,
  onSelectNote,
  onCreateNote,
  onDeleteNote,
  onDeleteBook,
  onConnectLocalFolder,
  hasFsaConnected,
  activeTab,
  setActiveTab,
  currentBookToc,
  onSelectTocChapter,
  onOpenImportModal
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  // Group tags
  const allTags = Array.from(new Set(notes.flatMap(n => n.tags)));

  // Filter notes
  const filteredNotes = notes.filter(n => {
    const matchesSearch = n.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          n.content.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesTag = !selectedTag || n.tags.includes(selectedTag);
    return matchesSearch && matchesTag;
  });

  // Filter books
  const filteredBooks = books.filter(b => 
    b.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
    b.author.toLowerCase().includes(searchQuery.toLowerCase()) ||
    b.format.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const getFormatBadge = (format: string) => {
    switch (format) {
      case 'epub': return <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">EPUB</span>;
      case 'pdf': return <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-rose-950/60 text-rose-400 border border-rose-800/40">PDF</span>;
      case 'audio': return <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-400 border border-amber-800/40">AUDIO</span>;
      case 'cbz':
      case 'cbr': return <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-cyan-950/60 text-cyan-400 border border-cyan-800/40">COMIC</span>;
      default: return <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-purple-950/60 text-purple-400 border border-purple-800/40">DOC</span>;
    }
  };

  return (
    <div 
      id="obsidian-left-sidebar"
      className="w-64 bg-[var(--bg-secondary)] border-r border-[var(--border-subtle)] flex flex-col h-full select-none text-xs shrink-0"
    >
      {/* Sidebar Header & Tab Switcher */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setActiveTab('books')}
            className={`p-1.5 rounded transition-colors ${activeTab === 'books' ? 'text-[var(--text-normal)] bg-[var(--bg-tertiary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'}`}
            title="Book Library"
          >
            <BookOpen className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setActiveTab('explorer')}
            className={`p-1.5 rounded transition-colors ${activeTab === 'explorer' ? 'text-[var(--text-normal)] bg-[var(--bg-tertiary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'}`}
            title="Markdown Notes Explorer"
          >
            <FileText className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setActiveTab('tags')}
            className={`p-1.5 rounded transition-colors ${activeTab === 'tags' ? 'text-[var(--text-normal)] bg-[var(--bg-tertiary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'}`}
            title="Tags"
          >
            <Tag className="w-3.5 h-3.5" />
          </button>
          {currentBookToc && currentBookToc.length > 0 && (
            <button
              onClick={() => setActiveTab('outline')}
              className={`p-1.5 rounded transition-colors ${activeTab === 'outline' ? 'text-[var(--text-normal)] bg-[var(--bg-tertiary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'}`}
              title="Table of Contents Outline"
            >
              <ListTree className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          {onOpenImportModal && (
            <button
              onClick={onOpenImportModal}
              title="Upload Content: Add Books, Audio, or Notes"
              className="p-1.5 rounded hover:bg-[var(--bg-tertiary)] text-[var(--accent)] hover:text-purple-300 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>
          )}
          {activeTab === 'explorer' && (
            <button
              onClick={onCreateNote}
              title="New Note (Ctrl+N)"
              className="p-1.5 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={onConnectLocalFolder}
            title={hasFsaConnected ? "Vault folder linked to disk" : "Link Local Vault Folder (File System Access)"}
            className={`p-1.5 rounded transition-colors ${hasFsaConnected ? 'text-emerald-400 bg-emerald-950/40' : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'}`}
          >
            <HardDrive className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Search Input */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)]">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 absolute left-2 text-[var(--text-faint)] pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={activeTab === 'books' ? "Filter books & audio..." : "Search vault notes..."}
            className="w-full bg-[var(--bg-tertiary)] text-[var(--text-normal)] placeholder-[var(--text-faint)] text-xs pl-7 pr-2 py-1.5 rounded border border-[var(--border-subtle)] focus:outline-none focus:border-[var(--accent)] transition-colors"
          />
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {/* BOOKS TAB */}
        {activeTab === 'books' && (
          <div className="space-y-1">
            <div className="flex items-center justify-between px-2 py-1 text-[var(--text-faint)] text-[11px] font-semibold uppercase tracking-wider">
              <span>Library ({filteredBooks.length})</span>
              {onOpenImportModal && (
                <button
                  onClick={onOpenImportModal}
                  className="text-[10px] text-[var(--accent)] hover:underline capitalize"
                >
                  + Add
                </button>
              )}
            </div>

            {filteredBooks.length === 0 ? (
              <div className="p-4 text-center text-[var(--text-muted)] space-y-2">
                <p className="text-xs font-medium text-[var(--text-normal)]">No books in library</p>
                <p className="text-[11px] text-[var(--text-faint)]">Clean slate ready for your books.</p>
                {onOpenImportModal && (
                  <button
                    onClick={onOpenImportModal}
                    className="mt-2 w-full px-2.5 py-1.5 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-all"
                  >
                    <Upload className="w-3 h-3" />
                    <span>Upload Content</span>
                  </button>
                )}
              </div>
            ) : (
              filteredBooks.map((book) => {
                const isSelected = selectedBookId === book.id;
                return (
                  <div
                    key={book.id}
                    onClick={() => onSelectBook(book)}
                    className={`group flex flex-col p-2 rounded cursor-pointer transition-colors border ${
                      isSelected
                        ? 'bg-[var(--bg-tertiary)] border-[var(--border-focus)] text-[var(--text-normal)]'
                        : 'border-transparent hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="flex items-start gap-2 flex-1 min-w-0">
                        {book.coverUrl && (
                          <img
                            src={book.coverUrl}
                            alt=""
                            loading="lazy"
                            className="w-7 h-9 rounded object-cover shrink-0 border border-[var(--border-subtle)]"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-xs truncate leading-snug">{book.title}</div>
                          <div className="text-[11px] text-[var(--text-faint)] truncate mt-0.5">
                            {book.seriesTitle ? (
                              <span className="text-amber-400 font-medium">⚡ {book.seriesTitle} {book.episodeNumber ? `• Ep ${book.episodeNumber}` : ''}</span>
                            ) : (
                              book.author
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {getFormatBadge(book.format)}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteBook(book.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 hover:text-rose-400 p-0.5"
                          title="Remove Book"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* Progress indicator */}
                    <div className="mt-2 w-full bg-[var(--bg-primary)] h-1 rounded-full overflow-hidden">
                      <div 
                        className="bg-[var(--accent)] h-full transition-all duration-300"
                        style={{ width: `${Math.round((book.progress || 0) * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* EXPLORER (NOTES) TAB */}
        {activeTab === 'explorer' && (
          <div className="space-y-0.5">
            <div className="flex items-center justify-between px-2 py-1 text-[var(--text-faint)] text-[11px] font-semibold uppercase tracking-wider">
              <span>Vault Notes ({filteredNotes.length})</span>
            </div>

            {filteredNotes.length === 0 ? (
              <div className="p-4 text-center text-[var(--text-muted)]">
                <p>No notes found.</p>
                <button
                  onClick={onCreateNote}
                  className="mt-2 text-xs text-[var(--accent)] hover:underline"
                >
                  + Create your first note
                </button>
              </div>
            ) : (
              filteredNotes.map((note) => {
                const isSelected = selectedNoteId === note.id;
                return (
                  <div
                    key={note.id}
                    onClick={() => onSelectNote(note)}
                    className={`group flex items-center justify-between px-2.5 py-1.5 rounded cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent)] text-white font-medium'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <FileText className="w-3.5 h-3.5 shrink-0 opacity-70" />
                      <span className="truncate">{note.title}</span>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteNote(note.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 hover:text-rose-300 p-0.5"
                      title="Delete Note"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAGS TAB */}
        {activeTab === 'tags' && (
          <div className="space-y-1">
            <div className="flex items-center justify-between px-2 py-1 text-[var(--text-faint)] text-[11px] font-semibold uppercase tracking-wider">
              <span>All Tags ({allTags.length})</span>
              {selectedTag && (
                <button
                  onClick={() => setSelectedTag(null)}
                  className="text-xs text-[var(--accent)] hover:underline normal-case"
                >
                  Clear filter
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 p-2">
              {allTags.map((tag) => {
                const count = notes.filter(n => n.tags.includes(tag)).length;
                const isSelected = selectedTag === tag;
                return (
                  <button
                    key={tag}
                    onClick={() => setSelectedTag(isSelected ? null : tag)}
                    className={`px-2 py-1 rounded-md text-xs font-mono transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                    }`}
                  >
                    #{tag} <span className="opacity-60 text-[10px]">({count})</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* OUTLINE TAB */}
        {activeTab === 'outline' && currentBookToc && (
          <div className="space-y-0.5">
            <div className="px-2 py-1 text-[var(--text-faint)] text-[11px] font-semibold uppercase tracking-wider">
              <span>Table of Contents</span>
            </div>
            {currentBookToc.map((item, idx) => (
              <div
                key={idx}
                onClick={() => onSelectTocChapter && onSelectTocChapter(item.chapterIndex)}
                className="px-2.5 py-1.5 rounded cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] truncate"
              >
                {item.title}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
