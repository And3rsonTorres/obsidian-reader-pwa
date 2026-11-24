'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  Moon,
  SlidersHorizontal,
  X,
  Loader2,
  ChevronRight,
} from 'lucide-react';
import {
  GEMINI_TTS_VOICES,
  ReadAloudController,
} from '@/lib/audio/readAloudEngine';

interface ReadAloudBarProps {
  controller: ReadAloudController;
  sectionLabel: string;
  isImmersiveMode?: boolean;
}

const SPEED_OPTIONS = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

export const ReadAloudBar: React.FC<ReadAloudBarProps> = ({
  controller,
  sectionLabel,
  isImmersiveMode = false,
}) => {
  const [showVoicePanel, setShowVoicePanel] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);

  const {
    isOpen,
    isPlaying,
    isSynthesizing,
    activeEngineUsed,
    activeSegmentIndex,
    totalSegments,
    currentSegmentText,
    statusMessage,
    prefs,
    deviceVoices,
    sleepTimerMinutes,
    togglePlayPause,
    stopAndClose,
    skipPrev,
    skipNext,
    updatePrefs,
    cycleSleepTimer,
  } = controller;

  // Roving tabindex fallback ONLY when native HTML `focusgroup` is unsupported (per modern-web-guidance toolbar guide)
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || !isOpen) return;
    if ('focusGroup' in HTMLElement.prototype) return;

    const getItems = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>('button[type="button"]'));
    const items = getItems();
    items.forEach((btn, idx) => {
      btn.tabIndex = idx === 0 ? 0 : -1;
    });

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLButtonElement | null;
      const currentItems = getItems();
      if (target && currentItems.includes(target)) {
        currentItems.forEach(b => {
          b.tabIndex = b === target ? 0 : -1;
        });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const currentItems = getItems();
      const idx = currentItems.indexOf(document.activeElement as HTMLButtonElement);
      if (idx === -1) return;

      const rtl = getComputedStyle(bar).direction === 'rtl';
      let nextIdx: number | null = null;
      if (e.key === 'ArrowRight') nextIdx = (idx + (rtl ? -1 : 1) + currentItems.length) % currentItems.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx + (rtl ? 1 : -1) + currentItems.length) % currentItems.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = currentItems.length - 1;

      if (nextIdx !== null) {
        e.preventDefault();
        currentItems[nextIdx]?.focus();
      }
    };

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const atStart = activeSegmentIndex <= 0;
  const atEnd = totalSegments <= 1 || activeSegmentIndex >= totalSegments - 1;
  const pct = totalSegments > 0 ? Math.round(((activeSegmentIndex + 1) / totalSegments) * 100) : 0;

  return (
    <div
      className={`${
        isImmersiveMode
          ? 'absolute bottom-14 inset-x-2.5 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-xl z-40'
          : 'shrink-0 px-2 sm:px-4 py-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)]/98 backdrop-blur-md z-20'
      }`}
    >
      {/* Live region outside toolbar for accessible playback & engine fallback announcements */}
      <p role="status" className="sr-only">
        {statusMessage}
      </p>

      {/* Expandable Voice, Speed & Sleep Settings Tray */}
      {showVoicePanel && (
        <div className="mb-2 p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] shadow-2xl text-xs space-y-3 max-w-xl mx-auto animate-in fade-in slide-in-from-bottom-2 duration-150">
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
            <span className="font-semibold text-[var(--text-normal)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
              <span>Read-Aloud Voice & Engine</span>
            </span>
            <button
              type="button"
              onClick={() => setShowVoicePanel(false)}
              className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)]"
              aria-label="Close voice settings"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Engine Switch: Gemini 3.8 AI Neural vs Offline Device Voices */}
          <div className="grid grid-cols-2 gap-1.5 bg-[var(--bg-primary)] p-1 rounded-lg border border-[var(--border-subtle)]">
            <button
              type="button"
              aria-pressed={prefs.engine === 'gemini'}
              onClick={() => updatePrefs({ engine: 'gemini' })}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                prefs.engine === 'gemini'
                  ? 'bg-[var(--accent)] text-white shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Gemini AI Voice</span>
            </button>
            <button
              type="button"
              aria-pressed={prefs.engine === 'device'}
              onClick={() => updatePrefs({ engine: 'device' })}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                prefs.engine === 'device'
                  ? 'bg-[var(--accent)] text-white shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Device (Offline)</span>
            </button>
          </div>

          {/* Voice Selector */}
          {prefs.engine === 'gemini' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {GEMINI_TTS_VOICES.map(v => {
                const selected = prefs.geminiVoice === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updatePrefs({ geminiVoice: v.id })}
                    className={`text-left px-2.5 py-1.5 rounded-lg border transition-colors ${
                      selected
                        ? 'bg-purple-950/50 border-purple-500/70 text-white'
                        : 'bg-[var(--bg-primary)]/70 border-[var(--border-subtle)] text-[var(--text-normal)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <div className="font-semibold text-[11px]">{v.label}</div>
                    <div className="text-[10px] text-[var(--text-faint)] truncate">{v.tone}</div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--text-muted)]">System / OS Voice</span>
                <select
                  value={prefs.deviceVoiceUri}
                  onChange={e => updatePrefs({ deviceVoiceUri: e.target.value })}
                  className="w-full bg-[var(--bg-primary)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-normal)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="">Default System Voice</option>
                  {deviceVoices.map(v => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--text-muted)]">Pitch</span>
                <div className="flex items-center gap-1">
                  {[0.9, 1.0, 1.1].map(p => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={prefs.pitch === p}
                      onClick={() => updatePrefs({ pitch: p })}
                      className={`px-2 py-0.5 rounded font-mono text-[11px] ${
                        prefs.pitch === p
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--bg-primary)] text-[var(--text-muted)]'
                      }`}
                    >
                      {p.toFixed(1)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Playback Speed + Auto-Advance */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
            <div className="flex items-center gap-1">
              <span className="text-[11px] text-[var(--text-muted)] mr-1">Speed</span>
              {SPEED_OPTIONS.map(s => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={prefs.rate === s}
                  onClick={() => updatePrefs({ rate: s })}
                  className={`px-1.5 py-0.5 rounded font-mono text-[11px] transition-colors ${
                    prefs.rate === s
                      ? 'bg-[var(--accent)] text-white font-semibold'
                      : 'bg-[var(--bg-primary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                  }`}
                >
                  {s}×
                </button>
              ))}
            </div>

            <button
              type="button"
              aria-pressed={prefs.autoAdvance}
              onClick={() => updatePrefs({ autoAdvance: !prefs.autoAdvance })}
              className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition-colors ${
                prefs.autoAdvance
                  ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-300'
                  : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)]'
              }`}
            >
              <ChevronRight className="w-3 h-3" aria-hidden="true" />
              <span>Auto-Advance</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Compact Accessible Read-Aloud Mini-Player Toolbar */}
      <div
        className={`max-w-2xl mx-auto rounded-xl border border-purple-700/40 bg-[var(--bg-primary)]/95 shadow-lg px-2.5 py-1.5 space-y-1 ${
          isImmersiveMode ? 'backdrop-blur-md shadow-2xl' : ''
        }`}
      >
        {/* Top Row: Live Snippet Preview + Engine Badge + Progress */}
        <div className="flex items-center justify-between gap-2 text-[11px] min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold shrink-0 ${
                activeEngineUsed === 'gemini'
                  ? 'bg-purple-950/70 text-purple-300 border border-purple-700/50'
                  : 'bg-sky-950/70 text-sky-300 border border-sky-700/50'
              }`}
            >
              {activeEngineUsed === 'gemini' ? (
                <>
                  <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>{prefs.geminiVoice}</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Device</span>
                </>
              )}
            </span>
            <span className="text-[var(--text-muted)] truncate">
              {currentSegmentText || sectionLabel}
            </span>
          </div>
          <span className="font-mono text-[10px] text-[var(--text-faint)] shrink-0">
            {totalSegments > 0 ? `${activeSegmentIndex + 1}/${totalSegments}` : '0/0'} ({pct}%)
          </span>
        </div>

        {/* Bottom Row: Single-Tab-Stop Accessible Toolbar Controls */}
        <div
          ref={toolbarRef}
          role="toolbar"
          aria-label="Read-Aloud controls"
          {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
          className="flex items-center justify-between gap-1.5 flex-wrap"
        >
          {/* Transport Group */}
          <div role="group" aria-label="Playback transport" className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous paragraph"
              aria-disabled={atStart ? 'true' : undefined}
              title="Previous paragraph"
              onClick={() => {
                if (!atStart) skipPrev();
              }}
              className={`lunaris-toolbar-btn p-1.5 rounded-lg flex items-center justify-center transition-colors ${
                atStart
                  ? 'opacity-35 cursor-not-allowed text-[var(--text-faint)]'
                  : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-normal)]'
              }`}
            >
              <SkipBack className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label="Play Read-Aloud"
              aria-pressed={isPlaying}
              title={isPlaying ? 'Pause Read-Aloud' : 'Play Read-Aloud'}
              onClick={togglePlayPause}
              className="lunaris-toolbar-btn px-3 py-1 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white font-medium text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all"
            >
              {isSynthesizing ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isSynthesizing ? 'Loading…' : isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <button
              type="button"
              aria-label="Next paragraph"
              aria-disabled={atEnd ? 'true' : undefined}
              title="Next paragraph"
              onClick={() => {
                if (!atEnd) skipNext();
              }}
              className={`lunaris-toolbar-btn p-1.5 rounded-lg flex items-center justify-center transition-colors ${
                atEnd
                  ? 'opacity-35 cursor-not-allowed text-[var(--text-faint)]'
                  : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-normal)]'
              }`}
            >
              <SkipForward className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <span
            role="separator"
            aria-orientation="vertical"
            className="hidden sm:inline-block h-4 border-l border-[var(--border-subtle)]"
          />

          {/* Speed, Sleep, Voice & Close Group */}
          <div role="group" aria-label="Voice and timer options" className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const nextIdx = (SPEED_OPTIONS.indexOf(prefs.rate) + 1) % SPEED_OPTIONS.length;
                updatePrefs({ rate: SPEED_OPTIONS[nextIdx] });
              }}
              aria-label={`Playback speed ${prefs.rate}x`}
              title="Cycle reading speed"
              className="lunaris-toolbar-btn px-2 py-1 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-normal)] hover:border-[var(--accent)] transition-colors"
            >
              {prefs.rate}×
            </button>

            <button
              type="button"
              aria-pressed={sleepTimerMinutes !== null}
              aria-label="Sleep timer"
              title={sleepTimerMinutes ? `Sleep timer: ${sleepTimerMinutes}m` : 'Set sleep timer'}
              onClick={cycleSleepTimer}
              className={`lunaris-toolbar-btn px-2 py-1 rounded-lg border text-[11px] flex items-center gap-1 transition-colors ${
                sleepTimerMinutes
                  ? 'bg-purple-950/60 border-purple-600/60 text-purple-200'
                  : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-mono text-[10px]">
                {sleepTimerMinutes ? `${sleepTimerMinutes}m` : 'Sleep'}
              </span>
            </button>

            <button
              type="button"
              aria-pressed={showVoicePanel}
              aria-label="Voice settings"
              title="Choose Gemini AI or Device Voice"
              onClick={() => setShowVoicePanel(v => !v)}
              className={`lunaris-toolbar-btn p-1.5 rounded-lg border flex items-center justify-center transition-colors ${
                showVoicePanel
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                  : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label="Stop and close Read-Aloud"
              title="Stop and close Read-Aloud"
              onClick={stopAndClose}
              className="lunaris-toolbar-btn p-1.5 rounded-lg hover:bg-rose-950/50 text-[var(--text-muted)] hover:text-rose-300 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
