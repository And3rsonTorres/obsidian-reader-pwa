'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { RotateCcw, Home } from 'lucide-react';

export default function AppErrorBoundary({ error, retry }: { error: unknown; retry: () => void }) {
  const router = useRouter();
  useEffect(() => {
    console.error('Lunaris/Solis client boundary caught error:', error);
  }, [error]);

  const message =
    error instanceof Error && error.message
      ? error.message
      : 'An unexpected interruption happened while updating this view.';

  return (
    <div className="h-[100dvh] w-[100dvw] flex items-center justify-center p-6 bg-[var(--bg-primary)] text-[var(--text-normal)]">
      <div className="max-w-md w-full rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] shadow-2xl p-6 text-center space-y-4">
        <h1 className="text-lg font-bold text-[var(--text-normal)]">Let&rsquo;s get you right back to your vault</h1>
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          Your books, highlights, and drafts are safely saved offline. {message}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => retry()}
            className="touch-target px-4 py-2 rounded-xl bg-[var(--accent)] hover:opacity-95 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Try Again</span>
          </button>
          <button
            type="button"
            onClick={() => router.push('/')}
            className="touch-target px-4 py-2 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-[var(--text-normal)] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
          >
            <Home className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    </div>
  );
}
