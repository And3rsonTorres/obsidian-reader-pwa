'use client';

import React from 'react';
import { Headphones, Play, Pause, RotateCcw, RotateCw, X, Maximize2 } from 'lucide-react';
import { PodcastEpisode } from '@/types/writing';

export interface ActiveMiniPodcastState {
  episode: PodcastEpisode;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  activeTurnText: string;
}

interface PodcastMiniPlayerProps {
  state: ActiveMiniPodcastState | null;
  onTogglePlay: () => void;
  onSkip: (deltaSec: number) => void;
  onOpenStudio: () => void;
  onClose: () => void;
}

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export const PodcastMiniPlayer: React.FC<PodcastMiniPlayerProps> = ({
  state,
  onTogglePlay,
  onSkip,
  onOpenStudio,
  onClose,
}) => {
  if (!state) return null;

  return (
    <div
      role="region"
      aria-label="Audio briefing mini-player"
      data-testid="podcast-mini-player"
      className="fixed bottom-16 md:bottom-4 right-3 left-3 md:left-auto md:w-[400px] z-40 rounded-2xl bg-[var(--bg-secondary)]/95 backdrop-blur-md border border-[var(--border-subtle)] shadow-2xl px-3.5 py-2.5 flex items-center gap-3 text-xs text-[var(--text-normal)]"
    >
      <div className="w-8 h-8 rounded-xl bg-[var(--accent)]/15 border border-[var(--accent)]/30 text-[var(--accent)] flex items-center justify-center shrink-0">
        <Headphones className="w-4 h-4" aria-hidden="true" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="font-semibold truncate text-[var(--text-normal)]">
          {state.episode.title}
        </div>
        <div className="text-[11px] text-[var(--text-muted)] truncate">
          {state.activeTurnText || `${fmtSec(state.currentTime)} / ${fmtSec(state.duration)}`}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => onSkip(-15)}
          aria-label="Rewind 15 seconds"
          className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={state.isPlaying ? 'Pause audio briefing' : 'Play audio briefing'}
          className="touch-target sm:min-w-0 sm:min-h-0 p-2 rounded-xl bg-[var(--accent)] text-white hover:opacity-90"
        >
          {state.isPlaying ? (
            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          onClick={() => onSkip(15)}
          aria-label="Forward 15 seconds"
          className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]"
        >
          <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onOpenStudio}
          aria-label="Open Briefings Studio"
          title="Open Briefings Studio"
          className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]"
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close mini-player"
          className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-faint)] hover:text-[var(--text-normal)]"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
