'use client';

import React, { useEffect, useRef } from 'react';
import {
  Loader2,
  ShieldCheck,
  CloudUpload,
  CloudDownload,
  Sparkles,
  Pause,
  Play,
  X,
  CheckCircle2,
  AlertCircle,
  Minimize2,
  Maximize2
} from 'lucide-react';

export interface LocalUploadStatus {
  isActive: boolean;
  currentFileName: string;
  completedCount: number;
  totalFilesCount: number;
  percent: number;
  stage: string;
}

export interface TursoCloudQueueStatus {
  isActive: boolean;
  isPaused: boolean;
  currentBookTitle: string;
  currentPercent: number;
  completedBooks: number;
  totalBooks: number;
  lastError?: string | null;
}

export interface CloudDownloadStatus {
  isActive: boolean;
  bookTitle: string;
  percent: number;
}

export interface EnrichmentStatus {
  isActive: boolean;
  remainingCount: number;
  currentTitle: string;
}

interface BackgroundTaskDockProps {
  isModalOpen: boolean;
  uploadStatus: LocalUploadStatus;
  tursoStatus: TursoCloudQueueStatus;
  downloadStatus: CloudDownloadStatus;
  enrichmentStatus: EnrichmentStatus;
  onExpandImportModal?: () => void;
  onPauseTurso: () => void;
  onResumeTurso: () => void;
  onCancelTurso: () => void;
  onDismissError?: () => void;
}

/**
 * Floating non-blocking background activity dock for uploads, metadata enrichment,
 * and zero-knowledge AES-256-GCM Turso chunk sync.
 * Follows modern-web-guidance `persistent-toast-notifications`:
 * - Dedicated ARIA region without stealing focus
 * - Suppressed when modal dialogs are open
 * - Uses ariaNotify() with hidden ARIA live-region fallback
 */
export const BackgroundTaskDock: React.FC<BackgroundTaskDockProps> = ({
  isModalOpen,
  uploadStatus,
  tursoStatus,
  downloadStatus,
  enrichmentStatus,
  onExpandImportModal,
  onPauseTurso,
  onResumeTurso,
  onCancelTurso,
  onDismissError
}) => {
  const liveRegionRef = useRef<HTMLDivElement>(null);
  const lastAnnouncedRef = useRef<string>('');

  const announce = (message: string) => {
    if (!message || message === lastAnnouncedRef.current) return;
    lastAnnouncedRef.current = message;
    if (typeof document !== 'undefined' && typeof (document as any).ariaNotify === 'function') {
      try {
        (document as any).ariaNotify(message);
        return;
      } catch {
        // fallback to live region below
      }
    }
    if (liveRegionRef.current) {
      liveRegionRef.current.textContent = message;
    }
  };

  useEffect(() => {
    if (tursoStatus.lastError) {
      announce(`Encrypted cloud sync warning: ${tursoStatus.lastError}`);
    } else if (!tursoStatus.isActive && tursoStatus.totalBooks > 0 && tursoStatus.completedBooks === tursoStatus.totalBooks) {
      announce(`Encrypted cloud sync completed for ${tursoStatus.completedBooks} books.`);
    }
  }, [tursoStatus.isActive, tursoStatus.completedBooks, tursoStatus.totalBooks, tursoStatus.lastError]);

  const hasAnyActivity =
    uploadStatus.isActive ||
    tursoStatus.isActive ||
    tursoStatus.isPaused ||
    Boolean(tursoStatus.lastError) ||
    downloadStatus.isActive ||
    enrichmentStatus.isActive;

  // Suppress floating dock while a modal dialog is open (avoid inert/overlapping notifications)
  if (isModalOpen || !hasAnyActivity) {
    return (
      <div role="region" aria-label="Background uploads and cloud sync" className="sr-only">
        <div ref={liveRegionRef} aria-live="polite" />
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="Background uploads and cloud sync"
      className="fixed bottom-20 md:bottom-10 right-3 sm:right-4 z-40 w-80 max-w-[calc(100dvw-1.5rem)] space-y-2 pointer-events-auto"
    >
      {/* Hidden ARIA live region fallback for browsers without ariaNotify() */}
      <div ref={liveRegionRef} aria-live="polite" className="sr-only" />

      {/* 1. Minimized Local Upload Card */}
      {uploadStatus.isActive && (
        <div className="rounded-2xl bg-[var(--bg-secondary)]/95 backdrop-blur-md border border-purple-500/40 shadow-2xl p-3.5 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Loader2 className="w-4 h-4 text-purple-400 animate-spin shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-white truncate">{uploadStatus.currentFileName}</div>
                <div className="text-[10px] text-purple-300">
                  Saving file {Math.min(uploadStatus.completedCount + 1, uploadStatus.totalFilesCount)} of {uploadStatus.totalFilesCount}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-mono font-bold text-purple-300">{uploadStatus.percent}%</span>
              {onExpandImportModal && (
                <button
                  onClick={onExpandImportModal}
                  className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-white"
                  title="Expand upload modal"
                  aria-label="Expand upload modal"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
          <progress
            value={uploadStatus.percent}
            max={100}
            aria-label="Local file upload progress"
            className="w-full h-1.5 rounded-full overflow-clip bg-zinc-800 accent-purple-500 [&::-webkit-progress-bar]:bg-zinc-800 [&::-webkit-progress-value]:bg-purple-500"
          />
          <p className="text-[10px] text-[var(--text-muted)] truncate">{uploadStatus.stage}</p>
        </div>
      )}

      {/* 2. On-Demand Encrypted Turso Download Card */}
      {downloadStatus.isActive && (
        <div className="rounded-2xl bg-[var(--bg-secondary)]/95 backdrop-blur-md border border-cyan-500/40 shadow-2xl p-3.5 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CloudDownload className="w-4 h-4 text-cyan-400 animate-bounce shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-white truncate">{downloadStatus.bookTitle}</div>
                <div className="text-[10px] text-cyan-300">Decrypting AES-256-GCM chunks from Turso...</div>
              </div>
            </div>
            <span className="font-mono font-bold text-cyan-300 shrink-0">{downloadStatus.percent}%</span>
          </div>
          <progress
            value={downloadStatus.percent}
            max={100}
            aria-label="Encrypted cloud download progress"
            className="w-full h-1.5 rounded-full overflow-clip bg-zinc-800 accent-cyan-500 [&::-webkit-progress-bar]:bg-zinc-800 [&::-webkit-progress-value]:bg-cyan-500"
          />
        </div>
      )}

      {/* 3. Encrypted Turso Cloud Upload Queue Card */}
      {(tursoStatus.isActive || tursoStatus.isPaused || tursoStatus.lastError) && (
        <div className="rounded-2xl bg-[var(--bg-secondary)]/95 backdrop-blur-md border border-emerald-500/40 shadow-2xl p-3.5 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {tursoStatus.lastError ? (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              ) : tursoStatus.isPaused ? (
                <Pause className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="font-semibold text-white truncate">
                  {tursoStatus.lastError
                    ? 'Turso Sync Paused (Error)'
                    : tursoStatus.isPaused
                    ? 'Encrypted Sync Paused'
                    : `Encrypting to Turso (${tursoStatus.completedBooks + 1}/${tursoStatus.totalBooks})`}
                </div>
                <div className="text-[10px] text-emerald-300/90 truncate">
                  {tursoStatus.lastError || tursoStatus.currentBookTitle}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {!tursoStatus.lastError && (
                <span className="font-mono font-bold text-emerald-300 mr-1">
                  {tursoStatus.currentPercent}%
                </span>
              )}
              {tursoStatus.isPaused || tursoStatus.lastError ? (
                <button
                  onClick={onResumeTurso}
                  className="p-1 rounded bg-emerald-600/80 hover:bg-emerald-500 text-white"
                  title="Resume encrypted upload"
                  aria-label="Resume encrypted upload"
                >
                  <Play className="w-3 h-3" />
                </button>
              ) : (
                <button
                  onClick={onPauseTurso}
                  className="p-1 rounded bg-amber-600/70 hover:bg-amber-500 text-white"
                  title="Pause encrypted upload"
                  aria-label="Pause encrypted upload"
                >
                  <Pause className="w-3 h-3" />
                </button>
              )}
              <button
                onClick={tursoStatus.lastError && onDismissError ? onDismissError : onCancelTurso}
                className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-white"
                title="Cancel queue"
                aria-label="Cancel encrypted upload queue"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!tursoStatus.lastError && (
            <progress
              value={tursoStatus.currentPercent}
              max={100}
              aria-label="Encrypted Turso upload progress"
              className="w-full h-1.5 rounded-full overflow-clip bg-zinc-800 accent-emerald-500 [&::-webkit-progress-bar]:bg-zinc-800 [&::-webkit-progress-value]:bg-emerald-500"
            />
          )}
        </div>
      )}

      {/* 4. Background Cover & Metadata Enrichment Pill */}
      {enrichmentStatus.isActive && (
        <div className="rounded-xl bg-[var(--bg-secondary)]/90 backdrop-blur-md border border-[var(--border-subtle)] shadow-lg px-3 py-2 text-[11px] flex items-center gap-2 text-[var(--text-muted)]">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-pulse shrink-0" />
          <span className="truncate">
            Fetching cover for <strong className="text-white">{enrichmentStatus.currentTitle}</strong>
            {enrichmentStatus.remainingCount > 1 ? ` (+${enrichmentStatus.remainingCount - 1})` : ''}
          </span>
        </div>
      )}
    </div>
  );
};
