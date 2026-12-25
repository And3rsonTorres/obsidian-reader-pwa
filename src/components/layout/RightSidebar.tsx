'use client';

import React, { useState } from 'react';
import { 
  Link as LinkIcon, 
  ArrowUpRight, 
  Highlighter, 
  Headphones, 
  Play, 
  Pause, 
  Clock, 
  Copy, 
  Check, 
  FileText,
  ChevronRight,
  X
} from 'lucide-react';
import { Book, BookHighlight } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { formatTime } from '@/lib/parsers/audioParser';
import { ConfirmDeleteButton } from '@/components/common/ConfirmDeleteButton';

interface RightSidebarProps {
  currentNote: VaultNote | null;
  currentBook: Book | null;
  allNotes: VaultNote[];
  highlights: BookHighlight[];
  onSelectNoteByTitle: (title: string) => void;
  onSelectBookById: (id: string) => void;
  onDeleteHighlight?: (highlightId: string) => void;
  onCloseMobile?: () => void;
  audioState?: {
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    bookTitle: string;
    onTogglePlay: () => void;
    onOpenAudioView: () => void;
  };
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  currentNote,
  currentBook,
  allNotes,
  highlights,
  onSelectNoteByTitle,
  onSelectBookById,
  onDeleteHighlight,
  onCloseMobile,
  audioState
}) => {
  const [copiedHighlightId, setCopiedHighlightId] = useState<string | null>(null);

  // Compute backlinks for current note
  const backlinks = currentNote
    ? allNotes.filter(n => n.id !== currentNote.id && n.links.includes(currentNote.title))
    : [];

  const handleCopyHighlight = (h: BookHighlight) => {
    const quoteMarkdown = `> "${h.text}"\n— [[${currentBook?.title || 'Literature'}#page=${h.pageNumber || 1}]]\n`;
    navigator.clipboard.writeText(quoteMarkdown);
    setCopiedHighlightId(h.id);
    setTimeout(() => setCopiedHighlightId(null), 2000);
  };

  return (
    <div 
      id="obsidian-right-sidebar"
      className="w-[min(20rem,84dvw)] md:w-64 bg-[var(--bg-secondary)] border-l border-[var(--border-subtle)] flex flex-col h-full select-none text-xs shrink-0 shadow-2xl md:shadow-none"
    >
      {/* Top Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] font-semibold text-[11px] text-[var(--text-faint)] uppercase tracking-wider safe-top">
        <span>Linked Context &amp; Audio</span>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close context panel"
            className="md:hidden touch-target p-1 rounded text-[var(--text-muted)] hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* MINI AUDIO PLAYER DOCK (if active audio book) */}
        {audioState && (
          <div className="p-2.5 rounded-lg bg-[var(--bg-tertiary)] border border-purple-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-purple-400 font-medium truncate">
                <Headphones className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{audioState.bookTitle}</span>
              </div>
              <button
                onClick={audioState.onOpenAudioView}
                title="Expand Transcript View"
                className="text-[10px] text-purple-300 hover:underline"
              >
                Expand
              </button>
            </div>

            <div className="flex items-center justify-between">
              <div className="text-[11px] font-mono text-[var(--text-muted)]">
                {formatTime(audioState.currentTime)} / {formatTime(audioState.duration)}
              </div>
              <button
                onClick={audioState.onTogglePlay}
                className="w-7 h-7 rounded-full bg-[var(--accent)] text-white flex items-center justify-center hover:opacity-90 shadow-sm"
              >
                {audioState.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>
            </div>

            {/* Audio mini progress */}
            <div className="w-full bg-[var(--bg-primary)] h-1 rounded-full overflow-hidden">
              <div 
                className="bg-[var(--accent)] h-full"
                style={{ width: `${(audioState.currentTime / (audioState.duration || 1)) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* BACKLINKS SECTION */}
        {currentNote && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1 text-[var(--text-faint)] font-semibold text-[11px] uppercase tracking-wider">
              <LinkIcon className="w-3 h-3 text-purple-400" />
              <span>Backlinks ({backlinks.length})</span>
            </div>

            {backlinks.length === 0 ? (
              <div className="text-[11px] text-[var(--text-faint)] italic px-1">
                No incoming links yet.
              </div>
            ) : (
              backlinks.map(note => (
                <div
                  key={note.id}
                  onClick={() => onSelectNoteByTitle(note.title)}
                  className="flex items-center gap-1.5 p-1.5 rounded cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] truncate"
                >
                  <FileText className="w-3 h-3 text-purple-400 shrink-0" />
                  <span className="truncate">{note.title}</span>
                </div>
              ))
            )}
          </div>
        )}

        {/* OUTGOING LINKS SECTION */}
        {currentNote && currentNote.links.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1 text-[var(--text-faint)] font-semibold text-[11px] uppercase tracking-wider">
              <ArrowUpRight className="w-3 h-3 text-sky-400" />
              <span>Outgoing Links ({currentNote.links.length})</span>
            </div>

            {currentNote.links.map((linkTitle, idx) => (
              <div
                key={idx}
                onClick={() => onSelectNoteByTitle(linkTitle)}
                className="flex items-center gap-1.5 p-1.5 rounded cursor-pointer text-purple-400 hover:text-purple-300 hover:bg-[var(--bg-tertiary)] truncate"
              >
                <span>[[{linkTitle}]]</span>
              </div>
            ))}
          </div>
        )}

        {/* HIGHLIGHTS SECTION */}
        {currentBook && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[var(--text-faint)] font-semibold text-[11px] uppercase tracking-wider">
              <div className="flex items-center gap-1">
                <Highlighter className="w-3 h-3 text-amber-400" />
                <span>Highlights ({highlights.length})</span>
              </div>
            </div>

            {highlights.length === 0 ? (
              <div className="text-[11px] text-[var(--text-faint)] italic px-1">
                Select text in the reader to capture highlights and Markdown quotes.
              </div>
            ) : (
              highlights.map(h => (
                <div
                  key={h.id}
                  className="p-2 rounded bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] space-y-1.5 group"
                >
                  <p className="text-xs text-[var(--text-normal)] italic line-clamp-3">
                    "{h.text}"
                  </p>
                  <div className="flex items-center justify-between text-[10px] text-[var(--text-faint)] pt-1 border-t border-[var(--border-subtle)] gap-2">
                    <span>{h.pageNumber ? `Page ${h.pageNumber}` : `Highlight`}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyHighlight(h)}
                        className="flex items-center gap-1 text-purple-400 hover:text-purple-300"
                        title="Copy as Markdown Quote block"
                      >
                        {copiedHighlightId === h.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Markdown Link</span>
                          </>
                        )}
                      </button>
                      {onDeleteHighlight && (
                        <ConfirmDeleteButton
                          compact
                          onConfirm={() => onDeleteHighlight(h.id)}
                          ariaLabel="Delete highlight"
                        />
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
