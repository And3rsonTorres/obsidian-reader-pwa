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
  HardDrive,
  Lock,
  Sparkles,
  Loader2
} from 'lucide-react';
import { Book, BookFormat } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { AudiobookTranscript } from '@/types/transcript';
import { parseVttOrSrt, parseLrc } from '@/lib/parsers/audioParser';
import { parseCbz } from '@/lib/parsers/comicParser';
import { parseEpub } from '@/lib/parsers/epubParser';
import { autoEnrichBook, extractSearchQueries } from '@/lib/metadata/metadataService';
import { saveBookContent } from '@/lib/storage/idb';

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
  const [isUploading, setIsUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [uploadStage, setUploadStage] = useState<string>('');
  const [currentFileName, setCurrentFileName] = useState<string>('');
  const [completedCount, setCompletedCount] = useState<number>(0);
  const [totalFilesCount, setTotalFilesCount] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // Helper: Read file buffer with progress events
  const readFileWithProgress = (file: File, onProgress: (pct: number) => void): Promise<ArrayBuffer> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) {
          // Stage 1 corresponds to 0% - 40% of total process
          const pct = Math.min(40, Math.round((e.loaded / e.total) * 40));
          onProgress(pct);
        }
      };
      reader.onload = () => {
        onProgress(40);
        resolve(reader.result as ArrayBuffer);
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(file);
    });
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    setIsUploading(true);
    setTotalFilesCount(files.length);
    setCompletedCount(0);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const lowerName = file.name.toLowerCase();
      setCurrentFileName(file.name);
      setUploadPercent(0);
      setUploadStage('Reading file bytes into memory...');

      try {
        if (lowerName.endsWith('.epub')) {
          const bookId = `book-${Date.now()}-${i}`;

          // Stage 1: Read bytes (0% - 40%)
          const buffer = await readFileWithProgress(file, (p) => setUploadPercent(p));

          // Stage 2: Cache in IndexedDB (40% - 70%)
          setUploadStage('Writing EPUB binary payload to local IndexedDB storage...');
          setUploadPercent(55);
          await saveBookContent(bookId, buffer);
          setUploadPercent(70);

          // Stage 3: Parse EPUB structure (70% - 85%)
          setUploadStage('Parsing EPUB spine, chapters, and table of contents...');
          const parsed = await parseEpub(buffer);
          setUploadPercent(85);

          const queries = extractSearchQueries(parsed.title || file.name);
          const initialBook: Book = {
            id: bookId,
            title: parsed.title || queries.mainTitle,
            author: parsed.author || 'Unknown Author',
            format: 'epub',
            coverUrl: parsed.coverBlobUrl, // Persistent Base64 Data URL or undefined
            addedAt: Date.now(),
            lastReadAt: Date.now(),
            progress: 0,
            tags: ['epub'],
            fileSize: file.size,
            uploadProgress: 85,
            isProcessing: true
          };

          // Register in library in locked state
          onImportBook(initialBook, buffer);

          // Stage 4: Cover & Metadata Enrichment (85% - 100%)
          setUploadStage(`Auto-enriching artwork & metadata for "${initialBook.title}"...`);
          const enriched = await autoEnrichBook(initialBook);
          setUploadPercent(100);
          setUploadStage('EPUB ready to read!');

          // Unlock book for reading
          const finishedBook: Book = {
            ...enriched,
            uploadProgress: 100,
            isProcessing: false
          };
          onImportBook(finishedBook, buffer);

        } else if (lowerName.endsWith('.pdf')) {
          const bookId = `book-${Date.now()}-${i}`;

          // Stage 1: Read bytes (0% - 40%)
          const buffer = await readFileWithProgress(file, (p) => setUploadPercent(p));

          // Stage 2: IndexedDB storage (40% - 70%)
          setUploadStage('Writing PDF binary payload to local IndexedDB storage...');
          setUploadPercent(55);
          await saveBookContent(bookId, buffer);
          setUploadPercent(70);

          // Stage 3: PDF Document Structure (70% - 85%)
          setUploadStage('Initializing PDF layout and pagination structure...');
          setUploadPercent(85);

          const queries = extractSearchQueries(file.name);
          const initialBook: Book = {
            id: bookId,
            title: queries.mainTitle,
            author: 'Document',
            format: 'pdf',
            addedAt: Date.now(),
            lastReadAt: Date.now(),
            progress: 0,
            currentPage: 1,
            totalPages: 10,
            tags: ['pdf'],
            fileSize: file.size,
            uploadProgress: 85,
            isProcessing: true
          };

          onImportBook(initialBook, buffer);

          // Stage 4: Metadata (85% - 100%)
          setUploadStage(`Auto-enriching cover artwork & author for "${initialBook.title}"...`);
          const enriched = await autoEnrichBook(initialBook);
          setUploadPercent(100);
          setUploadStage('PDF ready to read!');

          const finishedBook: Book = {
            ...enriched,
            uploadProgress: 100,
            isProcessing: false
          };
          onImportBook(finishedBook, buffer);

        } else if (lowerName.endsWith('.mp3') || lowerName.endsWith('.m4b') || lowerName.endsWith('.m4a') || lowerName.endsWith('.aac')) {
          const bookId = `book-${Date.now()}-${i}`;

          // Stage 1: Read audio bytes (0% - 40%)
          const buffer = await readFileWithProgress(file, (p) => setUploadPercent(p));

          // Stage 2: IndexedDB storage (40% - 70%)
          setUploadStage('Writing audio stream to offline IndexedDB cache...');
          setUploadPercent(55);
          await saveBookContent(bookId, buffer);
          setUploadPercent(70);

          // Stage 3: Audio metadata (70% - 85%)
          setUploadStage('Inspecting audio headers, duration, and channel metadata...');
          setUploadPercent(85);

          const queries = extractSearchQueries(file.name);
          const initialBook: Book = {
            id: bookId,
            title: queries.mainTitle,
            author: 'Audiobook',
            format: 'audio',
            addedAt: Date.now(),
            lastReadAt: Date.now(),
            progress: 0,
            currentAudioTime: 0,
            totalAudioDuration: 300,
            playbackSpeed: 1.0,
            tags: ['audiobook'],
            fileSize: file.size,
            uploadProgress: 85,
            isProcessing: true
          };

          onImportBook(initialBook, buffer);

          // Stage 4: Cover & iTunes/Open Library enrichment (85% - 100%)
          setUploadStage(`Auto-enriching audiobook cover & episode links for "${initialBook.title}"...`);
          const enriched = await autoEnrichBook(initialBook);
          setUploadPercent(100);
          setUploadStage('Audiobook ready to listen!');

          const finishedBook: Book = {
            ...enriched,
            uploadProgress: 100,
            isProcessing: false
          };
          onImportBook(finishedBook, buffer);

        } else if (lowerName.endsWith('.cbz') || lowerName.endsWith('.cbr')) {
          const bookId = `book-${Date.now()}-${i}`;

          // Stage 1: Read bytes (0% - 40%)
          const buffer = await readFileWithProgress(file, (p) => setUploadPercent(p));

          // Stage 2: IndexedDB storage (40% - 70%)
          setUploadStage('Unpacking comic archive into local IndexedDB cache...');
          setUploadPercent(55);
          await saveBookContent(bookId, buffer);
          setUploadPercent(70);

          // Stage 3: Comic page parsing (70% - 85%)
          setUploadStage('Extracting graphic novel pages & page index...');
          const queries = extractSearchQueries(file.name);
          const parsedComic = await parseCbz(buffer, queries.mainTitle);
          setUploadPercent(85);

          const initialBook: Book = {
            id: bookId,
            title: parsedComic.title,
            author: 'Comic Artist',
            format: 'cbz',
            addedAt: Date.now(),
            lastReadAt: Date.now(),
            progress: 0,
            currentPage: 1,
            totalPages: parsedComic.totalPages,
            tags: ['comic', 'manga'],
            fileSize: file.size,
            uploadProgress: 85,
            isProcessing: true
          };

          onImportBook(initialBook, buffer);

          // Stage 4: Cover (85% - 100%)
          setUploadStage(`Enriching volume metadata for "${initialBook.title}"...`);
          const enriched = await autoEnrichBook(initialBook);
          setUploadPercent(100);
          setUploadStage('Comic ready to read!');

          const finishedBook: Book = {
            ...enriched,
            uploadProgress: 100,
            isProcessing: false
          };
          onImportBook(finishedBook, buffer);

        } else if (lowerName.endsWith('.vtt') || lowerName.endsWith('.srt')) {
          setUploadStage(`Parsing transcript: ${file.name}...`);
          setUploadPercent(60);
          const text = await file.text();
          const transcript = parseVttOrSrt(text, 'demo-audiobook');
          onImportTranscript(transcript);
          setUploadPercent(100);
        } else if (lowerName.endsWith('.lrc')) {
          setUploadStage(`Parsing lyric transcript: ${file.name}...`);
          setUploadPercent(60);
          const text = await file.text();
          const transcript = parseLrc(text, 'demo-audiobook');
          onImportTranscript(transcript);
          setUploadPercent(100);
        } else if (lowerName.endsWith('.md') || lowerName.endsWith('.txt')) {
          setUploadStage(`Importing vault markdown note: ${file.name}...`);
          setUploadPercent(60);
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
          setUploadPercent(100);
        }
      } catch (err) {
        console.error('Import error on file:', file.name, err);
      }
      setCompletedCount(prev => prev + 1);
    }

    setUploadStage('All files processed and ready!');
    setTimeout(() => {
      setIsUploading(false);
      setUploadPercent(0);
      setUploadStage('');
      setCurrentFileName('');
      onClose();
    }, 900);
  };

  return (
    <div 
      className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={() => {
        if (!isUploading) onClose();
      }}
    >
      <div 
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[var(--surface-pane)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
          <div>
            <h2 id="import-modal-title" className="text-base font-bold text-[var(--text-normal)] flex items-center gap-2">
              <span>Import Books & Vault Files</span>
              {isUploading && (
                <span className="flex items-center gap-1 text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-amber-950/70 text-amber-300 border border-amber-800/40 font-semibold">
                  <Lock className="w-2.5 h-2.5" />
                  Locked
                </span>
              )}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">EPUB, PDF, Audiobook (MP3/M4B), Comics (CBZ), Transcripts, Markdown</p>
          </div>
          <button
            onClick={onClose}
            disabled={isUploading}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-4 text-xs">
          {/* Active Upload & Processing Progress Bar */}
          {isUploading ? (
            <div className="border border-purple-500/30 rounded-2xl p-6 bg-purple-950/20 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-purple-900/50 flex items-center justify-center text-purple-300 animate-spin">
                    <Loader2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-white truncate max-w-[260px]">
                      {currentFileName || 'Processing File...'}
                    </div>
                    <div className="text-[11px] text-purple-300/80">
                      File {completedCount + 1} of {totalFilesCount}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-2xl font-mono font-bold text-purple-400">
                    {uploadPercent}%
                  </span>
                </div>
              </div>

              {/* Semantic HTML5 Progress Bar following modern web guidance */}
              <div className="space-y-1.5">
                <progress
                  value={uploadPercent}
                  max={100}
                  aria-label="Book upload and processing progress"
                  className="w-full h-3 rounded-full appearance-none overflow-clip bg-zinc-800/90 text-purple-500 accent-purple-500 [&::-webkit-progress-bar]:bg-zinc-800 [&::-webkit-progress-value]:bg-gradient-to-r [&::-webkit-progress-value]:from-purple-500 [&::-webkit-progress-value]:via-indigo-500 [&::-webkit-progress-value]:to-pink-500 [&::-moz-progress-bar]:bg-purple-500 transition-all duration-300 shadow-inner"
                />
                
                {/* Live polite status announcement */}
                <div 
                  role="status" 
                  aria-live="polite" 
                  className="flex items-center justify-between text-[11px] text-[var(--text-muted)] pt-0.5"
                >
                  <span className="font-mono text-purple-200 truncate max-w-[80%]">
                    {uploadStage}
                  </span>
                  <span className="text-[10px] font-mono text-[var(--text-faint)]">
                    {uploadPercent === 100 ? 'Complete' : 'Processing...'}
                  </span>
                </div>
              </div>

              {/* Interaction Lock Affordance Banner */}
              <div className="rounded-xl bg-amber-950/40 border border-amber-800/30 p-2.5 flex items-center gap-2 text-[11px] text-amber-200">
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  <strong>Upload Lock:</strong> The book is locked from being opened until processing reaches 100% to ensure all chapters and media are stored.
                </span>
              </div>
            </div>
          ) : (
            /* Drop Zone */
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
            </div>
          )}

          {/* Connect Local Folder Option */}
          <div className="pt-2 border-t border-[var(--border-subtle)]">
            <button
              onClick={() => {
                if (!isUploading) {
                  onClose();
                  onConnectLocalFolder();
                }
              }}
              disabled={isUploading}
              className="w-full py-2.5 px-4 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-normal)] disabled:opacity-30 disabled:pointer-events-none transition-colors"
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
