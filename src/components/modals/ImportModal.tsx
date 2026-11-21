'use client';

import React, { useState, useRef } from 'react';
import {
  Upload,
  X,
  HardDrive,
  Lock,
  Loader2,
  Headphones,
  Layers,
  ArrowUp,
  ArrowDown,
  Minimize2,
  Check,
  ShieldCheck
} from 'lucide-react';
import { Book } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { AudiobookTranscript } from '@/types/transcript';
import { parseVttOrSrt, parseLrc } from '@/lib/parsers/audioParser';
import { peekAudioMetadata, inferAudioMimeType } from '@/lib/parsers/audioMetadata';
import { peekEpubMetadata } from '@/lib/parsers/epubParser';
import {
  extractSeriesInfo,
  detectBatchSeriesName,
  compareNatural
} from '@/lib/metadata/seriesDetector';
import { saveBookContent, yieldToMain } from '@/lib/storage/idb';
import { LocalUploadStatus } from '@/components/layout/BackgroundTaskDock';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportBookProgress: (book: Book) => Promise<void>;
  onBatchComplete: (importedBooks: Book[]) => Promise<void>;
  onImportNote: (note: VaultNote) => Promise<void>;
  onImportTranscript: (transcript: AudiobookTranscript) => Promise<void>;
  onConnectLocalFolder: () => void;
  onUploadStatusChange?: (status: LocalUploadStatus) => void;
  isTursoEncryptionActive?: boolean;
}

const AUDIO_EXTENSIONS = ['.mp3', '.m4b', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.wav', '.flac'];

function isAudioFile(name: string): boolean {
  const lower = name.toLowerCase();
  return AUDIO_EXTENSIONS.some(ext => lower.endsWith(ext));
}

function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, '').trim();
}

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  onClose,
  onImportBookProgress,
  onBatchComplete,
  onImportNote,
  onImportTranscript,
  onConnectLocalFolder,
  onUploadStatusChange,
  isTursoEncryptionActive = false
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [uploadStage, setUploadStage] = useState<string>('');
  const [currentFileName, setCurrentFileName] = useState<string>('');
  const [completedCount, setCompletedCount] = useState<number>(0);
  const [totalFilesCount, setTotalFilesCount] = useState<number>(0);

  // Multi-part audiobook staging state (when >= 2 audio files are selected together)
  const [stagedFiles, setStagedFiles] = useState<File[] | null>(null);
  const [groupAudioBatch, setGroupAudioBatch] = useState<boolean>(true);
  const [batchSeriesTitle, setBatchSeriesTitle] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const emitStatus = (status: LocalUploadStatus) => {
    onUploadStatusChange?.(status);
  };

  // Entry point when user drops or picks files
  const handleFileSelection = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    // If 2+ audio files selected, sort naturally & present quick 1-click multi-part grouping review
    const audioFiles = files.filter(f => isAudioFile(f.name));
    if (audioFiles.length >= 2) {
      const sorted = [...files].sort((a, b) => compareNatural(a.name, b.name));
      // Quick non-blocking header peek on first audio file to check for an embedded ID3/M4B Album name
      let albumHint: string | undefined;
      try {
        const firstAudio = sorted.find(f => isAudioFile(f.name));
        if (firstAudio) {
          const meta = await peekAudioMetadata(firstAudio, firstAudio.name);
          albumHint = meta.album;
        }
      } catch {
        // fallback to filename detection
      }
      const detectedName = detectBatchSeriesName(
        sorted.filter(f => isAudioFile(f.name)).map(f => f.name),
        albumHint
      );
      setStagedFiles(sorted);
      setGroupAudioBatch(true);
      setBatchSeriesTitle(detectedName);
      return;
    }

    await processFiles(files, false, '');
  };

  const moveStagedFile = (index: number, delta: -1 | 1) => {
    if (!stagedFiles) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= stagedFiles.length) return;
    const copy = [...stagedFiles];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    setStagedFiles(copy);
  };

  const processFiles = async (files: File[], shouldGroupAudio: boolean, customSeriesTitle: string) => {
    if (files.length === 0) return;

    setStagedFiles(null);
    setIsUploading(true);
    setTotalFilesCount(files.length);
    setCompletedCount(0);

    const importedBooks: Book[] = [];
    let audioPartCounter = 0;
    const totalAudioInBatch = files.filter(f => isAudioFile(f.name)).length;
    const cleanBatchSeries = customSeriesTitle.trim();

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const lowerName = file.name.toLowerCase();
      setCurrentFileName(file.name);

      const updateProgress = (pct: number, stage: string) => {
        setUploadPercent(pct);
        setUploadStage(stage);
        emitStatus({
          isActive: true,
          currentFileName: file.name,
          completedCount: i,
          totalFilesCount: files.length,
          percent: pct,
          stage
        });
      };

      updateProgress(10, 'Preparing file stream...');
      await yieldToMain();

      try {
        if (lowerName.endsWith('.epub')) {
          const bookId = `book-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
          const seriesInfo = extractSeriesInfo(file.name);

          // Stage 1: Lightweight metadata-only peek (no full chapter decompression!)
          updateProgress(30, 'Reading EPUB metadata & cover...');
          let epubTitle = seriesInfo.cleanTitle || stripExt(file.name);
          let epubAuthor = 'Unknown Author';
          let epubCover: string | undefined;
          try {
            const peek = await peekEpubMetadata(file);
            if (peek.title && peek.title !== 'Untitled Book') epubTitle = peek.title;
            if (peek.author) epubAuthor = peek.author;
            epubCover = peek.coverBlobUrl;
          } catch (err) {
            console.warn('EPUB lightweight peek warning:', err);
          }

          // Register locked placeholder while saving Blob to IndexedDB
          const lockedBook: Book = {
            id: bookId,
            title: epubTitle,
            author: epubAuthor,
            format: 'epub',
            mimeType: file.type || 'application/epub+zip',
            originalFileName: file.name,
            coverUrl: epubCover,
            addedAt: Date.now(),
            lastReadAt: Date.now(),
            progress: 0,
            tags: ['epub'],
            fileSize: file.size,
            seriesTitle: seriesInfo.isSeries ? seriesInfo.seriesTitle : undefined,
            episodeNumber: seriesInfo.isSeries ? seriesInfo.episodeNumber : undefined,
            seasonNumber: seriesInfo.isSeries ? seriesInfo.seasonNumber : undefined,
            uploadProgress: 50,
            isProcessing: true,
            cloudSyncStatus: 'local'
          };
          await onImportBookProgress(lockedBook);

          // Stage 2: Single zero-RAM Blob write to IndexedDB
          updateProgress(65, 'Saving EPUB directly to offline IndexedDB...');
          await saveBookContent(bookId, file);
          await yieldToMain();

          // Stage 3: Unlock at 100%
          updateProgress(100, 'EPUB saved & ready!');
          const finishedBook: Book = {
            ...lockedBook,
            uploadProgress: 100,
            isProcessing: false
          };
          await onImportBookProgress(finishedBook);
          importedBooks.push(finishedBook);

        } else if (lowerName.endsWith('.pdf')) {
          const bookId = `book-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
          const seriesInfo = extractSeriesInfo(file.name);

          const lockedBook: Book = {
            id: bookId,
            title: seriesInfo.cleanTitle || stripExt(file.name),
            author: 'Document',
            format: 'pdf',
            mimeType: 'application/pdf',
            originalFileName: file.name,
            addedAt: Date.now(),
            lastReadAt: Date.now(),
            progress: 0,
            currentPage: 1,
            totalPages: 10,
            tags: ['pdf'],
            fileSize: file.size,
            seriesTitle: seriesInfo.isSeries ? seriesInfo.seriesTitle : undefined,
            episodeNumber: seriesInfo.isSeries ? seriesInfo.episodeNumber : undefined,
            seasonNumber: seriesInfo.isSeries ? seriesInfo.seasonNumber : undefined,
            uploadProgress: 40,
            isProcessing: true,
            cloudSyncStatus: 'local'
          };
          await onImportBookProgress(lockedBook);

          // Direct Blob store — zero ArrayBuffer RAM clone!
          updateProgress(60, 'Saving PDF directly to offline IndexedDB...');
          await saveBookContent(bookId, file);
          await yieldToMain();

          updateProgress(100, 'PDF saved & ready!');
          const finishedBook: Book = {
            ...lockedBook,
            uploadProgress: 100,
            isProcessing: false
          };
          await onImportBookProgress(finishedBook);
          importedBooks.push(finishedBook);

        } else if (isAudioFile(lowerName)) {
          audioPartCounter++;
          const bookId = `book-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;

          // Stage 1: Fast 256KB header peek (ID3v2 / M4B tags + duration)
          updateProgress(30, 'Reading audio tags, track # & duration...');
          const audioMeta = await peekAudioMetadata(file, file.name);
          const seriesInfo = extractSeriesInfo(file.name);

          // 3-Layer Series & Part Resolution:
          // Layer 1: Batch-grouped series title (if user kept grouping enabled)
          // Layer 2: Embedded ID3/M4B Album + Track#/Disc#
          // Layer 3: Expanded filename pattern extraction
          const resolvedSeriesTitle =
            (shouldGroupAudio && cleanBatchSeries) ||
            audioMeta.album?.trim() ||
            (seriesInfo.isSeries ? seriesInfo.seriesTitle : undefined);

          const resolvedEpisodeNumber = shouldGroupAudio
            ? audioPartCounter
            : audioMeta.trackNumber ?? seriesInfo.episodeNumber ?? (resolvedSeriesTitle ? audioPartCounter : undefined);

          const resolvedSeasonNumber =
            audioMeta.discNumber ?? seriesInfo.seasonNumber ?? 1;

          const baseDisplayTitle =
            audioMeta.title?.trim() ||
            seriesInfo.cleanTitle ||
            stripExt(file.name);

          const finalTitle =
            resolvedSeriesTitle && !baseDisplayTitle.toLowerCase().includes(resolvedSeriesTitle.toLowerCase())
              ? `${resolvedSeriesTitle} — Part ${resolvedEpisodeNumber ?? audioPartCounter}: ${baseDisplayTitle}`
              : baseDisplayTitle;

          const lockedBook: Book = {
            id: bookId,
            title: finalTitle,
            author: audioMeta.artist?.trim() || 'Audiobook',
            format: 'audio',
            mimeType: audioMeta.mimeType || inferAudioMimeType(file.name, file.type),
            originalFileName: file.name,
            coverUrl: audioMeta.coverDataUrl,
            publishYear: audioMeta.year,
            addedAt: Date.now(),
            lastReadAt: Date.now(),
            progress: 0,
            currentAudioTime: 0,
            totalAudioDuration: audioMeta.durationSeconds || 300,
            playbackSpeed: 1.0,
            tags: ['audiobook'],
            fileSize: file.size,
            seriesTitle: resolvedSeriesTitle,
            episodeNumber: resolvedEpisodeNumber,
            seasonNumber: resolvedSeasonNumber,
            totalEpisodes: shouldGroupAudio ? totalAudioInBatch : audioMeta.totalTracks ?? seriesInfo.totalPartsHint,
            uploadProgress: 55,
            isProcessing: true,
            cloudSyncStatus: 'local'
          };
          await onImportBookProgress(lockedBook);

          // Stage 2: Direct Blob store (no RAM copy, single IndexedDB write!)
          updateProgress(75, 'Streaming audio file into offline IndexedDB...');
          await saveBookContent(bookId, file);
          await yieldToMain();

          // Stage 3: Unlock at 100%
          updateProgress(100, 'Audiobook part saved & linked!');
          const finishedBook: Book = {
            ...lockedBook,
            uploadProgress: 100,
            isProcessing: false
          };
          await onImportBookProgress(finishedBook);
          importedBooks.push(finishedBook);

        } else if (lowerName.endsWith('.cbz') || lowerName.endsWith('.cbr')) {
          const bookId = `book-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
          const seriesInfo = extractSeriesInfo(file.name);

          const lockedBook: Book = {
            id: bookId,
            title: seriesInfo.cleanTitle || stripExt(file.name),
            author: 'Comic Artist',
            format: lowerName.endsWith('.cbr') ? 'cbr' : 'cbz',
            mimeType: file.type || 'application/x-cbz',
            originalFileName: file.name,
            addedAt: Date.now(),
            lastReadAt: Date.now(),
            progress: 0,
            currentPage: 1,
            totalPages: 24,
            tags: ['comic', 'manga'],
            fileSize: file.size,
            seriesTitle: seriesInfo.isSeries ? seriesInfo.seriesTitle : undefined,
            episodeNumber: seriesInfo.isSeries ? seriesInfo.episodeNumber : undefined,
            seasonNumber: seriesInfo.isSeries ? seriesInfo.seasonNumber : undefined,
            uploadProgress: 50,
            isProcessing: true,
            cloudSyncStatus: 'local'
          };
          await onImportBookProgress(lockedBook);

          // Defer heavy comic page extraction until opened
          updateProgress(75, 'Saving comic archive to offline IndexedDB...');
          await saveBookContent(bookId, file);
          await yieldToMain();

          updateProgress(100, 'Comic saved & ready!');
          const finishedBook: Book = {
            ...lockedBook,
            uploadProgress: 100,
            isProcessing: false
          };
          await onImportBookProgress(finishedBook);
          importedBooks.push(finishedBook);

        } else if (lowerName.endsWith('.vtt') || lowerName.endsWith('.srt')) {
          updateProgress(60, `Parsing transcript: ${file.name}...`);
          const text = await file.text();
          const transcript = parseVttOrSrt(text, 'demo-audiobook');
          await onImportTranscript(transcript);
          updateProgress(100, 'Transcript imported!');

        } else if (lowerName.endsWith('.lrc')) {
          updateProgress(60, `Parsing lyric transcript: ${file.name}...`);
          const text = await file.text();
          const transcript = parseLrc(text, 'demo-audiobook');
          await onImportTranscript(transcript);
          updateProgress(100, 'Transcript imported!');

        } else if (lowerName.endsWith('.md') || lowerName.endsWith('.txt')) {
          updateProgress(60, `Importing vault markdown note: ${file.name}...`);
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
          await onImportNote(note);
          updateProgress(100, 'Note imported!');
        }
      } catch (err) {
        console.error('Import error on file:', file.name, err);
      }

      setCompletedCount(i + 1);
      await yieldToMain();
    }

    // Finalize series linking, trigger background cover enrichment + encrypted Turso chunk sync
    if (importedBooks.length > 0) {
      await onBatchComplete(importedBooks);
    }

    setUploadStage('All files saved! Covers & cloud encryption running in background.');
    emitStatus({
      isActive: false,
      currentFileName: '',
      completedCount: files.length,
      totalFilesCount: files.length,
      percent: 100,
      stage: ''
    });

    setTimeout(() => {
      setIsUploading(false);
      setUploadPercent(0);
      setUploadStage('');
      setCurrentFileName('');
      onClose();
    }, 550);
  };

  // Keep component mounted during background uploads even when visually minimized
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={() => {
        if (!isUploading) {
          setStagedFiles(null);
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92dvh] bg-[var(--surface-pane)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] shrink-0">
          <div>
            <h2 id="import-modal-title" className="text-base font-bold text-[var(--text-normal)] flex items-center gap-2">
              <span>Import Books &amp; Vault Files</span>
              {isUploading && (
                <span className="flex items-center gap-1 text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-amber-950/70 text-amber-300 border border-amber-800/40 font-semibold">
                  <Lock className="w-2.5 h-2.5" />
                  Saving
                </span>
              )}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              EPUB, PDF, Multi-Part Audiobooks (MP3/M4B/M4A/AAC), Comics (CBZ), Transcripts, Markdown
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isUploading && (
              <button
                onClick={onClose}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-tertiary)] hover:bg-purple-950/50 text-purple-300 text-[11px] font-medium transition-colors"
                title="Minimize to background dock"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Minimize</span>
              </button>
            )}
            <button
              onClick={() => {
                setStagedFiles(null);
                onClose();
              }}
              aria-label="Close modal"
              className="touch-target p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto flex-1 safe-bottom">
          {/* Mode 1: Active Upload & Processing Progress Bar */}
          {isUploading ? (
            <div className="border border-purple-500/30 rounded-2xl p-6 bg-purple-950/20 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-purple-900/50 flex items-center justify-center text-purple-300 animate-spin shrink-0">
                    <Loader2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-white truncate max-w-[240px]">
                      {currentFileName || 'Processing File...'}
                    </div>
                    <div className="text-[11px] text-purple-300/80">
                      File {Math.min(completedCount + 1, totalFilesCount)} of {totalFilesCount}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-2xl font-mono font-bold text-purple-400">
                    {uploadPercent}%
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <progress
                  value={uploadPercent}
                  max={100}
                  aria-label="Book upload and processing progress"
                  className="w-full h-3 rounded-full appearance-none overflow-clip bg-zinc-800/90 text-purple-500 accent-purple-500 [&::-webkit-progress-bar]:bg-zinc-800 [&::-webkit-progress-value]:bg-gradient-to-r [&::-webkit-progress-value]:from-purple-500 [&::-webkit-progress-value]:via-indigo-500 [&::-webkit-progress-value]:to-pink-500 [&::-moz-progress-bar]:bg-purple-500 transition-all duration-200 shadow-inner"
                />

                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center justify-between text-[11px] text-[var(--text-muted)] pt-0.5"
                >
                  <span className="font-mono text-purple-200 truncate max-w-[78%]">
                    {uploadStage}
                  </span>
                  <span className="text-[10px] font-mono text-[var(--text-faint)]">
                    {uploadPercent === 100 ? 'Complete' : 'Saving...'}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-amber-950/40 border border-amber-800/30 p-2.5 flex items-center gap-2 text-[11px] text-amber-200">
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  <strong>Zero-Freeze Mode:</strong> Books stay locked only until local storage reaches 100%. Covers and encrypted Turso sync run automatically in the background.
                </span>
              </div>
            </div>
          ) : stagedFiles ? (
            /* Mode 2: Multi-Part Audiobook Staging & Grouping Review */
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-950/25 border border-amber-700/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Headphones className="w-4 h-4 text-amber-400" />
                    <span className="font-bold text-sm text-white">
                      {stagedFiles.filter(f => isAudioFile(f.name)).length} Audio Parts Detected
                    </span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-[11px] text-amber-200 font-medium">
                    <input
                      type="checkbox"
                      checked={groupAudioBatch}
                      onChange={e => setGroupAudioBatch(e.target.checked)}
                      className="accent-amber-500 rounded"
                    />
                    <span>Connect as 1 Audiobook</span>
                  </label>
                </div>

                {groupAudioBatch && (
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold text-amber-300 uppercase tracking-wider block">
                      Audiobook / Series Title
                    </label>
                    <input
                      type="text"
                      value={batchSeriesTitle}
                      onChange={e => setBatchSeriesTitle(e.target.value)}
                      placeholder="e.g. Atomic Habits"
                      className="w-full bg-[var(--bg-primary)] border border-amber-700/50 focus:border-amber-400 rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Part Order Preview List */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-[var(--text-faint)] uppercase font-semibold">
                  <span>Part Order ({stagedFiles.length} files)</span>
                  <span>Sorted Naturally</span>
                </div>
                <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                  {stagedFiles.map((file, idx) => (
                    <div
                      key={`${file.name}-${idx}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-800/40 shrink-0">
                          #{idx + 1}
                        </span>
                        <span className="truncate text-[var(--text-normal)]">{file.name}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] font-mono text-[var(--text-faint)] mr-1">
                          {(file.size / (1024 * 1024)).toFixed(1)}MB
                        </span>
                        <button
                          onClick={() => moveStagedFile(idx, -1)}
                          disabled={idx === 0}
                          className="p-0.5 rounded hover:bg-[var(--bg-tertiary)] disabled:opacity-25 text-[var(--text-muted)]"
                          title="Move up"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => moveStagedFile(idx, 1)}
                          disabled={idx === stagedFiles.length - 1}
                          className="p-0.5 rounded hover:bg-[var(--bg-tertiary)] disabled:opacity-25 text-[var(--text-muted)]"
                          title="Move down"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
                <button
                  onClick={() => setStagedFiles(null)}
                  className="px-3 py-1.5 rounded-lg text-[var(--text-muted)] hover:text-white hover:bg-[var(--bg-tertiary)] transition-colors"
                >
                  Back
                </button>
                <button
                  onClick={() => processFiles(stagedFiles, groupAudioBatch, batchSeriesTitle)}
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-semibold flex items-center gap-1.5 shadow-md"
                >
                  <Check className="w-4 h-4" />
                  <span>Import &amp; Connect {stagedFiles.length} Files</span>
                </button>
              </div>
            </div>
          ) : (
            /* Mode 3: Drop Zone */
            <>
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleFileSelection(e.dataTransfer.files);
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
                  accept=".epub,.pdf,.mp3,.m4b,.m4a,.aac,.ogg,.oga,.opus,.wav,.flac,.cbz,.cbr,.vtt,.srt,.lrc,.md,.txt"
                  className="hidden"
                  onChange={(e) => {
                    handleFileSelection(e.target.files);
                    e.target.value = '';
                  }}
                />
                <div className="w-12 h-12 rounded-full bg-[var(--bg-tertiary)] text-purple-400 flex items-center justify-center mb-3 shadow-inner">
                  <Upload className="w-6 h-6" />
                </div>
                <p className="font-semibold text-sm text-[var(--text-normal)]">
                  Drop files here or click to browse
                </p>
                <p className="text-[11px] text-[var(--text-faint)] mt-1">
                  Select multiple MP3/M4B files together to automatically connect audiobook parts
                </p>
              </div>

              {isTursoEncryptionActive && (
                <div className="rounded-xl bg-emerald-950/30 border border-emerald-800/40 px-3 py-2 flex items-center gap-2 text-[11px] text-emerald-300">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    <strong>Turso E2EE Active:</strong> Uploaded books will automatically encrypt (AES-256-GCM) &amp; sync in chunks to Turso in the background.
                  </span>
                </div>
              )}
            </>
          )}

          {/* Connect Local Folder Option */}
          {!stagedFiles && (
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
          )}
        </div>
      </div>
    </div>
  );
};
