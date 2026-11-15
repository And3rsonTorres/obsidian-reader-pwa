'use client';

import React, { useState, useRef } from 'react';
import { 
  Upload, 
  X, 
  Folder, 
  FileText, 
  BookOpen, 
  Headphones, 
  Image as ImageIcon,
  Check, 
  HardDrive
} from 'lucide-react';
import { Book, BookFormat } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { AudiobookTranscript } from '@/types/transcript';
import { parseVttOrSrt, parseLrc } from '@/lib/parsers/audioParser';
import { parseCbz } from '@/lib/parsers/comicParser';
import { parseEpub } from '@/lib/parsers/epubParser';
import { autoEnrichBook } from '@/lib/metadata/metadataService';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportBook: (book: Book, buffer?: ArrayBuffer) => void;
  onImportNote: (note: VaultNote) => void;
  onImportTranscript: (transcript: AudiobookTranscript) => void;
  onConnectLocalFolder: () => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  onClose,
  onImportBook,
  onImportNote,
  onImportTranscript,
  onConnectLocalFolder
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const lowerName = file.name.toLowerCase();

      try {
        if (lowerName.endsWith('.epub')) {
          setImportStatus(`Parsing EPUB: ${file.name}...`);
          const buffer = await file.arrayBuffer();
          const parsed = await parseEpub(buffer);
          const book: Book = {
            id: `book-${Date.now()}-${i}`,
            title: parsed.title || file.name.replace(/\.epub$/i, ''),
            author: parsed.author || 'Unknown Author',
            format: 'epub',
            addedAt: Date.now(),
            lastReadAt: Date.now(),
            progress: 0,
            tags: ['epub'],
            fileSize: file.size
          };
          setImportStatus(`Fetching cover & metadata for: ${book.title}...`);
          const enriched = await autoEnrichBook(book);
          onImportBook(enriched, buffer);
        } else if (lowerName.endsWith('.pdf')) {
          setImportStatus(`Loading PDF: ${file.name}...`);
          const buffer = await file.arrayBuffer();
          const book: Book = {
            id: `book-${Date.now()}-${i}`,
            title: file.name.replace(/\.pdf$/i, ''),
            author: 'Document',
            format: 'pdf',
            addedAt: Date.now(),
            lastReadAt: Date.now(),
            progress: 0,
            currentPage: 1,
            totalPages: 10,
            tags: ['pdf'],
            fileSize: file.size
          };
          setImportStatus(`Fetching cover & metadata for: ${book.title}...`);
          const enriched = await autoEnrichBook(book);
          onImportBook(enriched, buffer);
        } else if (lowerName.endsWith('.mp3') || lowerName.endsWith('.m4b') || lowerName.endsWith('.m4a') || lowerName.endsWith('.aac')) {
          setImportStatus(`Importing Audiobook: ${file.name}...`);
          const buffer = await file.arrayBuffer();
          const book: Book = {
            id: `book-${Date.now()}-${i}`,
            title: file.name.replace(/\.(mp3|m4b|m4a|aac)$/i, ''),
            author: 'Audiobook',
            format: 'audio',
            addedAt: Date.now(),
            lastReadAt: Date.now(),
            progress: 0,
            currentAudioTime: 0,
            totalAudioDuration: 300,
            playbackSpeed: 1.0,
            tags: ['audiobook'],
            fileSize: file.size
          };
          setImportStatus(`Fetching audio cover & episode metadata for: ${book.title}...`);
          const enriched = await autoEnrichBook(book);
          onImportBook(enriched, buffer);
        } else if (lowerName.endsWith('.cbz') || lowerName.endsWith('.cbr')) {
          setImportStatus(`Unpacking Comic CBZ: ${file.name}...`);
          const buffer = await file.arrayBuffer();
          const parsedComic = await parseCbz(buffer, file.name.replace(/\.(cbz|cbr)$/i, ''));
          const book: Book = {
            id: `book-${Date.now()}-${i}`,
            title: parsedComic.title,
            author: 'Comic Artist',
            format: 'cbz',
            addedAt: Date.now(),
            lastReadAt: Date.now(),
            progress: 0,
            currentPage: 1,
            totalPages: parsedComic.totalPages,
            tags: ['comic', 'manga'],
            fileSize: file.size
          };
          setImportStatus(`Fetching cover & volume metadata for: ${book.title}...`);
          const enriched = await autoEnrichBook(book);
          onImportBook(enriched, buffer);
        } else if (lowerName.endsWith('.vtt') || lowerName.endsWith('.srt')) {
          setImportStatus(`Parsing Subtitle/Transcript: ${file.name}...`);
          const text = await file.text();
          const transcript = parseVttOrSrt(text, 'demo-audiobook');
          onImportTranscript(transcript);
        } else if (lowerName.endsWith('.lrc')) {
          setImportStatus(`Parsing LRC Lyric/Transcript: ${file.name}...`);
          const text = await file.text();
          const transcript = parseLrc(text, 'demo-audiobook');
          onImportTranscript(transcript);
        } else if (lowerName.endsWith('.md') || lowerName.endsWith('.txt')) {
          setImportStatus(`Importing Note: ${file.name}...`);
          const content = await file.text();
          const title = file.name.replace(/\.(md|txt)$/i, '');
          const tags = Array.from(content.matchAll(/#([a-zA-Z0-9_\-]+)/g)).map((m: any) => m[1]);
          const links = Array.from(content.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g)).map((m: any) => m[1].trim());

          const note: VaultNote = {
            id: file.name,
            title,
            path: file.name,
            content,
            tags: Array.from(new Set(tags)),
            links: Array.from(new Set(links)),
            backlinks: [],
            createdAt: Date.now(),
            updatedAt: Date.now()
          };
          onImportNote(note);
        }
      } catch (err) {
        console.error('Import error on file:', file.name, err);
      }
    }

    setImportStatus('Files imported successfully!');
    setTimeout(() => {
      setImportStatus(null);
      onClose();
    }, 1200);
  };

  return (
    <div 
      className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div 
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[var(--surface-pane)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
          <div>
            <h2 className="text-base font-bold text-[var(--text-normal)]">Import Books & Vault Files</h2>
            <p className="text-xs text-[var(--text-muted)]">EPUB, PDF, Audiobook (MP3/M4B), Comics (CBZ), Transcripts, Markdown</p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Drop Zone */}
        <div className="p-6 space-y-4 text-xs">
          <div
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-[var(--accent)] bg-purple-950/20'
                : 'border-[var(--border-subtle)] hover:border-[var(--border-focus)] bg-[var(--bg-primary)]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".epub,.pdf,.mp3,.m4b,.m4a,.aac,.cbz,.cbr,.vtt,.srt,.lrc,.md,.txt"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <div className="w-12 h-12 rounded-full bg-[var(--bg-tertiary)] text-purple-400 flex items-center justify-center mb-3 shadow-inner">
              <Upload className="w-6 h-6" />
            </div>
            <p className="font-semibold text-sm text-[var(--text-normal)]">
              Drop files here or click to browse
            </p>
            <p className="text-[11px] text-[var(--text-faint)] mt-1">
              Supports .epub, .pdf, .mp3, .m4b, .cbz, .vtt, .srt, .md
            </p>

            {importStatus && (
              <div className="mt-4 px-3 py-1.5 rounded-lg bg-purple-900/40 text-purple-200 border border-purple-700/40 text-xs flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>{importStatus}</span>
              </div>
            )}
          </div>

          {/* Connect Local Folder Option */}
          <div className="pt-2 border-t border-[var(--border-subtle)]">
            <button
              onClick={() => {
                onClose();
                onConnectLocalFolder();
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-normal)] transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <HardDrive className="w-4 h-4 text-emerald-400" />
                <div className="text-left">
                  <div className="font-semibold">Link Local Folder on Disk</div>
                  <div className="text-[10px] text-[var(--text-faint)]">File System Access API (Desktop Chrome / Edge)</div>
                </div>
              </div>
              <span className="text-[11px] text-[var(--accent)] font-medium">Select Folder →</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
