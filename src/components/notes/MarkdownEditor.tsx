'use client';

import React, { useState, useRef, useEffect } from 'react';
import { 
  Bold, 
  Italic, 
  Link, 
  Quote, 
  CheckSquare, 
  Tag, 
  Eye, 
  Edit3, 
  Columns,
  Plus
} from 'lucide-react';
import { VaultNote } from '@/types/vault';
import { renderMarkdownToHtml, extractWikilinks, extractTags } from '@/lib/parsers/markdown';
import { safeSetHTML } from '@/lib/security/htmlSanitizer';
import { ConfirmDeleteButton } from '@/components/common/ConfirmDeleteButton';

interface MarkdownEditorProps {
  note: VaultNote;
  allNoteTitles: string[];
  allBookTitles: string[];
  onSaveNote: (updatedNote: VaultNote) => void;
  onDeleteNote?: (noteId: string) => void;
  onCreateNote?: () => void;
  onNavigateWikilink: (target: string) => void;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  note,
  allNoteTitles,
  allBookTitles,
  onSaveNote,
  onDeleteNote,
  onCreateNote,
  onNavigateWikilink
}) => {
  const [content, setContent] = useState(note.content);
  const [title, setTitle] = useState(note.title);
  const [mode, setMode] = useState<'split' | 'edit' | 'preview'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'edit' : 'split'
  );
  const [showLinkSuggestions, setShowLinkSuggestions] = useState(false);
  const [suggestionQuery, setSuggestionQuery] = useState('');
  const [cursorPos, setCursorPos] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const previewContentRef = useRef<HTMLDivElement>(null);

  // Sanitize and render Markdown preview via native Sanitizer API (setHTML) + lazy DOMPurify fallback
  useEffect(() => {
    const container = previewContentRef.current;
    if (!container || (mode !== 'preview' && mode !== 'split')) return;
    let cancelled = false;
    const html = renderMarkdownToHtml(content);
    void safeSetHTML(container, html, 'markdown').catch(() => {
      if (!cancelled) container.textContent = content;
    });
    return () => {
      cancelled = true;
    };
  }, [content, mode]);

  // Auto-save on content or title change
  const handleContentChange = (newContent: string) => {
    setContent(newContent);
    const updatedLinks = extractWikilinks(newContent);
    const updatedTags = extractTags(newContent);

    onSaveNote({
      ...note,
      title,
      content: newContent,
      links: updatedLinks,
      tags: updatedTags,
    });

    // Check for [[ autocomplete trigger
    const selStart = textareaRef.current?.selectionStart || 0;
    const textBefore = newContent.substring(0, selStart);
    const wikilinkMatch = textBefore.match(/\[\[([^\]]*)$/);
    if (wikilinkMatch) {
      setShowLinkSuggestions(true);
      setSuggestionQuery(wikilinkMatch[1]);
      setCursorPos(selStart);
    } else {
      setShowLinkSuggestions(false);
    }
  };

  const handleTitleChange = (newTitle: string) => {
    setTitle(newTitle);
    onSaveNote({
      ...note,
      title: newTitle,
      content,
    });
  };

  // Insert markdown helpers
  const insertSyntax = (before: string, after = '') => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.substring(start, end);
    const replacement = `${before}${selected}${after}`;
    const newContent = content.substring(0, start) + replacement + content.substring(end);

    handleContentChange(newContent);
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + before.length, end + before.length);
    }, 10);
  };

  const insertWikilink = (targetTitle: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const textBefore = content.substring(0, cursorPos);
    const openIndex = textBefore.lastIndexOf('[[');
    if (openIndex >= 0) {
      const newContent = content.substring(0, openIndex) + `[[${targetTitle}]] ` + content.substring(cursorPos);
      handleContentChange(newContent);
      setShowLinkSuggestions(false);
      setTimeout(() => {
        textarea.focus();
      }, 10);
    }
  };

  // Handle clicks inside rendered preview
  const handlePreviewClick = (e: React.MouseEvent) => {
    const target = (e.target as HTMLElement)?.closest('a');
    if (!target) return;
    const href = target.getAttribute('href') || '';
    if (href.startsWith('#wikilink:')) {
      e.preventDefault();
      try {
        onNavigateWikilink(decodeURIComponent(href.slice('#wikilink:'.length)));
      } catch {
        onNavigateWikilink(href.slice('#wikilink:'.length));
      }
    }
  };

  const combinedSuggestions = [...allNoteTitles, ...allBookTitles].filter(t =>
    t.toLowerCase().includes(suggestionQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full bg-[var(--surface-pane)] text-[var(--text-normal)] select-none">
      {/* Editor Top Bar */}
      <div className="px-3 sm:px-6 py-2.5 sm:py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 flex-1 min-w-[160px] max-w-md">
          <input
            type="text"
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            aria-label="Note title"
            className="w-full bg-transparent font-bold text-base sm:text-sm text-[var(--text-normal)] border-b border-transparent hover:border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none px-1 py-0.5 transition-colors select-text"
            placeholder="Note Title..."
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onCreateNote && (
            <button
              type="button"
              onClick={onCreateNote}
              aria-label="Create new note"
              title="New Note"
              className="touch-target sm:min-w-0 sm:min-h-0 px-2 py-1.5 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--accent)] text-[var(--text-muted)] hover:text-white flex items-center gap-1 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">New</span>
            </button>
          )}

          {/* View mode toggle (Edit, Split, Preview) */}
          <div className="flex items-center gap-0.5 bg-[var(--bg-tertiary)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`p-1.5 rounded transition-colors ${mode === 'edit' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'}`}
              title="Edit Mode"
              aria-label="Edit Mode"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMode('split')}
              className={`p-1.5 rounded transition-colors ${mode === 'split' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'}`}
              title="Split Mode (Live Preview)"
              aria-label="Split Mode"
            >
              <Columns className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`p-1.5 rounded transition-colors ${mode === 'preview' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'}`}
              title="Preview Mode"
              aria-label="Preview Mode"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          </div>

          {onDeleteNote && (
            <ConfirmDeleteButton
              key={note.id}
              onConfirm={() => onDeleteNote(note.id)}
              ariaLabel={`Delete note ${title || note.title}`}
              label="Delete"
              className="border border-[var(--border-subtle)] bg-[var(--bg-primary)]"
            />
          )}
        </div>
      </div>

      {/* Formatting Toolbar */}
      {mode !== 'preview' && (
        <div className="px-6 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] flex items-center gap-1 text-[var(--text-muted)] text-xs">
          <button
            onClick={() => insertSyntax('**', '**')}
            className="p-1.5 rounded hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-normal)]"
            title="Bold (**text**)"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => insertSyntax('*', '*')}
            className="p-1.5 rounded hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-normal)]"
            title="Italic (*text*)"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => insertSyntax('[[', ']]')}
            className="p-1.5 rounded hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-normal)] text-purple-400"
            title="Obsidian Wikilink ([[Page]])"
          >
            <Link className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => insertSyntax('> ')}
            className="p-1.5 rounded hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-normal)]"
            title="Blockquote (> text)"
          >
            <Quote className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => insertSyntax('> [!NOTE]\n> ')}
            className="px-2 py-1 rounded hover:bg-[var(--bg-tertiary)] hover:text-purple-300 font-mono text-[11px]"
            title="Obsidian Callout"
          >
            [!NOTE]
          </button>
          <button
            onClick={() => insertSyntax('- [ ] ')}
            className="p-1.5 rounded hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-normal)]"
            title="Task (- [ ])"
          >
            <CheckSquare className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => insertSyntax('#')}
            className="p-1.5 rounded hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-normal)]"
            title="Tag (#tag)"
          >
            <Tag className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Editor & Preview Workspace */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* EDIT PANE */}
        {(mode === 'edit' || mode === 'split') && (
          <div className={`h-full ${mode === 'split' ? 'w-1/2 border-r border-[var(--border-subtle)]' : 'w-full'} flex flex-col`}>
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => handleContentChange(e.target.value)}
              placeholder="Write in Markdown with [[wikilinks]], #tags, and quotes..."
              className="w-full h-full p-6 bg-transparent text-[var(--text-normal)] font-mono text-sm leading-relaxed resize-none focus:outline-none select-text"
            />
          </div>
        )}

        {/* PREVIEW PANE */}
        {(mode === 'preview' || mode === 'split') && (
          <div 
            ref={previewRef}
            onClick={handlePreviewClick}
            className={`h-full ${mode === 'split' ? 'w-1/2' : 'w-full'} p-8 overflow-y-auto select-text font-sans`}
          >
            <div 
              ref={previewContentRef}
              className="prose-reader max-w-2xl mx-auto"
            />
          </div>
        )}

        {/* WIKILINK AUTOCOMPLETE POPOVER */}
        {showLinkSuggestions && combinedSuggestions.length > 0 && (
          <div className="absolute top-24 left-12 w-64 bg-[var(--bg-secondary)] border border-[var(--border-focus)] rounded-xl shadow-2xl p-2 z-50 animate-in fade-in">
            <div className="text-[10px] font-mono uppercase text-[var(--text-faint)] px-2 py-1">
              Link to Note or Book
            </div>
            <div className="max-h-48 overflow-y-auto space-y-0.5">
              {combinedSuggestions.map((suggestion, idx) => (
                <div
                  key={idx}
                  onClick={() => insertWikilink(suggestion)}
                  className="px-2.5 py-1.5 rounded cursor-pointer text-xs text-[var(--text-normal)] hover:bg-[var(--accent)] hover:text-white flex items-center justify-between transition-colors"
                >
                  <span className="truncate">{suggestion}</span>
                  <span className="text-[10px] opacity-60">[[...]]</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
