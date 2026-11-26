'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Sparkles,
  Quote,
  Minimize2,
  Play,
  Pause,
  RotateCcw,
  Type,
  AlignCenter,
  Flame,
} from 'lucide-react';
import { SolisLogo } from '@/components/common/BrandMark';
import { formatLocalTimeFromEpoch } from '@/lib/modernWeb';

export interface FocusFlowPrefs {
  fontSize: 'sm' | 'md' | 'lg';
  width: 'cozy' | 'classic' | 'wide';
  typewriter: boolean;
}

const FOCUS_PREFS_KEY = 'solis_focus_prefs_v1';
const DEFAULT_PREFS: FocusFlowPrefs = { fontSize: 'md', width: 'classic', typewriter: false };

const FONT_CLS: Record<FocusFlowPrefs['fontSize'], string> = {
  sm: 'text-sm sm:text-base leading-7 sm:leading-8',
  md: 'text-base sm:text-lg leading-8 sm:leading-9',
  lg: 'text-lg sm:text-xl leading-9 sm:leading-10',
};

const WIDTH_CLS: Record<FocusFlowPrefs['width'], string> = {
  cozy: 'max-w-xl',
  classic: 'max-w-2xl',
  wide: 'max-w-3xl',
};

interface SolisFocusOverlayProps {
  draftTitle: string;
  draftText: string;
  liveWordCount: number;
  wordGoal: number;
  wordGoalPct: number;
  activeSessionSec: number;
  lastAutoSavedAt: number | null;
  sprintPresetMin: number;
  sprintSecondsLeft: number;
  sprintRunning: boolean;
  liveEncouragementStrip: React.ReactNode;
  onChangeTitle: (title: string) => void;
  onChangeText: (text: string) => void;
  onChangeSprintPreset: (mins: number) => void;
  onToggleSprint: () => void;
  onResetSprint: () => void;
  onOpenCitations: () => void;
  onRateAndSave: () => void;
  onClose: () => void;
}

function getWarmthState(words: number, sec: number): { label: string; wpm: number | null } {
  const wpm = sec >= 20 && words >= 10 ? Math.max(1, Math.round((words / sec) * 60)) : null;
  if (words === 0) return { label: 'Calm start', wpm: null };
  if (words < 35) return { label: 'Warming up', wpm };
  if (words < 120) return { label: 'Steady rhythm', wpm };
  return { label: 'Sunlit flow', wpm };
}

export const SolisFocusOverlay: React.FC<SolisFocusOverlayProps> = ({
  draftTitle,
  draftText,
  liveWordCount,
  wordGoal,
  wordGoalPct,
  activeSessionSec,
  lastAutoSavedAt,
  sprintPresetMin,
  sprintSecondsLeft,
  sprintRunning,
  liveEncouragementStrip,
  onChangeTitle,
  onChangeText,
  onChangeSprintPreset,
  onToggleSprint,
  onResetSprint,
  onOpenCitations,
  onRateAndSave,
  onClose,
}) => {
  const aaPopoverId = useId();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [prefs, setPrefs] = useState<FocusFlowPrefs>(() => {
    if (typeof window === 'undefined') return DEFAULT_PREFS;
    try {
      const parsed = JSON.parse(localStorage.getItem(FOCUS_PREFS_KEY) || 'null');
      return parsed ? { ...DEFAULT_PREFS, ...parsed } : DEFAULT_PREFS;
    } catch {
      return DEFAULT_PREFS;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(FOCUS_PREFS_KEY, JSON.stringify(prefs));
    } catch {}
  }, [prefs]);

  const updatePref = <K extends keyof FocusFlowPrefs>(key: K, value: FocusFlowPrefs[K]) =>
    setPrefs((p) => ({ ...p, [key]: value }));

  // Soothing typewriter scroll centering: keeps the active writing line comfortably centered
  const centerActiveLine = () => {
    if (!prefs.typewriter || !scrollerRef.current || !textareaRef.current) return;
    const ta = textareaRef.current;
    const scroller = scrollerRef.current;
    const pos = ta.selectionStart ?? ta.value.length;
    const ratio = ta.value.length > 0 ? pos / ta.value.length : 0;
    const approxCaretY = ta.offsetTop + ta.scrollHeight * ratio;
    const targetTop = Math.max(0, approxCaretY - scroller.clientHeight * 0.45);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    scroller.scrollTo({ top: targetTop, behavior: reduced ? 'auto' : 'smooth' });
  };

  const warmth = getWarmthState(liveWordCount, activeSessionSec);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Solis Sunlit Focus Mode"
      className="fixed inset-0 z-50 bg-[var(--surface-pane)] text-[var(--text-normal)] flex flex-col animate-in fade-in"
    >
      {/* Compact Floating Focus Header */}
      <div className="px-3 sm:px-6 py-2.5 safe-top border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/85 backdrop-blur-md flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <SolisLogo className="w-7 h-7 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[var(--text-normal)] truncate">Sunlit Focus</span>
              <span
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-amber-950/50 border border-amber-700/40 text-amber-300 shrink-0"
                title="Live session warmth and writing pace"
              >
                <Flame className="w-2.5 h-2.5" aria-hidden="true" />
                <span>{warmth.label}{warmth.wpm ? ` · ${warmth.wpm} wpm` : ''}</span>
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-faint)] truncate">
              {liveWordCount} / {wordGoal} words •{' '}
              {lastAutoSavedAt ? `Auto-saved ${formatLocalTimeFromEpoch(lastAutoSavedAt)}` : 'Auto-save ready'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
          {/* Circular Word-Goal Progress Ring */}
          <div className="solis-ring-wrapper" title={`Word goal progress: ${liveWordCount}/${wordGoal} words (${wordGoalPct}%)`}>
            <progress
              className="solis-progress-ring"
              value={wordGoalPct}
              max={100}
              aria-label="Word count goal progress"
              aria-valuetext={`${liveWordCount} of ${wordGoal} words (${wordGoalPct}%)`}
              style={{ ['--ring-value' as string]: wordGoalPct }}
            />
            <span className="solis-ring-content" aria-hidden="true">{wordGoalPct}%</span>
          </div>

          {/* Sprint Timer */}
          <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs">
            <select
              aria-label="Sprint duration"
              value={sprintPresetMin}
              onChange={(e) => onChangeSprintPreset(Number(e.target.value))}
              className="bg-transparent text-[11px] font-medium text-[var(--text-muted)] focus:outline-none"
            >
              {[5, 10, 15, 25, 45].map((m) => (
                <option key={m} value={m}>{m}m</option>
              ))}
            </select>
            <span className="font-mono font-bold text-[var(--text-normal)] tabular-nums">
              {String(Math.floor(sprintSecondsLeft / 60)).padStart(2, '0')}:{String(sprintSecondsLeft % 60).padStart(2, '0')}
            </span>
            <button type="button" onClick={onToggleSprint} aria-label={sprintRunning ? 'Pause sprint' : 'Start sprint'} className="p-1 rounded-lg bg-[var(--accent)] text-white">
              {sprintRunning ? <Pause className="w-3 h-3" aria-hidden="true" /> : <Play className="w-3 h-3" aria-hidden="true" />}
            </button>
            <button type="button" onClick={onResetSprint} aria-label="Reset sprint timer" className="p-1 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)]">
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>

          {/* Compact "Aa" Focus Typography & Typewriter Popover Trigger (no aria-haspopup / role=menu per viewport-aware-dropdowns) */}
          <button
            type="button"
            {...({ popovertarget: aaPopoverId } as Record<string, string>)}
            aria-label="Focus typography and typewriter settings"
            title="Typography & Typewriter Flow (Aa)"
            className={`touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1 transition-colors ${
              prefs.typewriter
                ? 'bg-amber-950/60 border-amber-700/50 text-amber-300'
                : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-normal)] hover:border-[var(--accent)]'
            }`}
          >
            <Type className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Aa</span>
          </button>

          <div
            id={aaPopoverId}
            {...({ popover: 'auto' } as Record<string, string>)}
            className="mwg-flow-popover p-3.5 space-y-3 text-xs w-60"
          >
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">Text Size</div>
              <div className="grid grid-cols-3 gap-1">
                {(['sm', 'md', 'lg'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    aria-pressed={prefs.fontSize === sz}
                    onClick={() => updatePref('fontSize', sz)}
                    className={`py-1.5 rounded-lg border font-semibold uppercase transition-colors ${
                      prefs.fontSize === sz
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                    }`}
                  >
                    {sz === 'sm' ? 'S' : sz === 'md' ? 'M' : 'L'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">Page Width</div>
              <div className="grid grid-cols-3 gap-1">
                {(['cozy', 'classic', 'wide'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    aria-pressed={prefs.width === w}
                    onClick={() => updatePref('width', w)}
                    className={`py-1.5 rounded-lg border font-medium capitalize transition-colors ${
                      prefs.width === w
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              aria-pressed={prefs.typewriter}
              onClick={() => updatePref('typewriter', !prefs.typewriter)}
              className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between gap-2 font-medium transition-colors ${
                prefs.typewriter
                  ? 'bg-amber-950/60 border-amber-700/50 text-amber-300'
                  : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-normal)] hover:border-[var(--accent)]'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <AlignCenter className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Typewriter Centering</span>
              </span>
              <span className="font-mono text-[10px]">{prefs.typewriter ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenCitations}
            aria-label="Open Lunaris Citations"
            title="Lunaris Citations"
            className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1.5 rounded-xl bg-purple-950/50 border border-purple-700/40 text-purple-300 text-xs font-medium flex items-center justify-center gap-1.5"
          >
            <Quote className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Citations</span>
          </button>

          <button
            type="button"
            onClick={onRateAndSave}
            aria-label="Rate and Save Draft"
            title="Rate & Save"
            className="touch-target sm:min-w-0 sm:min-h-0 px-3 py-1.5 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Rate &amp; Save</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Exit Sunlit Focus Mode"
            className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1.5 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-[var(--text-normal)] text-xs font-medium flex items-center justify-center gap-1"
            title="Exit Sunlit Focus Mode (Esc)"
          >
            <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Exit</span>
          </button>
        </div>
      </div>

      {/* Distraction-Free Sunlit Serif Writing Canvas */}
      <div
        ref={scrollerRef}
        className={`flex-1 overflow-y-auto px-4 sm:px-8 py-8 sm:py-12 safe-bottom ${prefs.typewriter ? 'pb-[42vh]' : ''}`}
      >
        <div className={`${WIDTH_CLS[prefs.width]} mx-auto space-y-5 transition-[max-width] duration-200`}>
          {liveEncouragementStrip}
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder="Untitled Solis Essay..."
            className="w-full bg-transparent text-2xl sm:text-3xl font-bold font-serif text-[var(--text-normal)] placeholder:text-[var(--text-faint)] focus:outline-none border-b border-[var(--border-subtle)] pb-3"
          />
          <textarea
            ref={textareaRef}
            value={draftText}
            onChange={(e) => {
              onChangeText(e.target.value);
              requestAnimationFrame(centerActiveLine);
            }}
            onKeyUp={centerActiveLine}
            placeholder="Write freely in the warm stillness of Solis. Tap Citations anytime to weave highlights from Lunaris directly into your prose..."
            className={`mwg-autosize w-full min-h-[60dvh] bg-transparent font-serif text-[var(--text-normal)] placeholder:text-[var(--text-faint)] focus:outline-none resize-none ${FONT_CLS[prefs.fontSize]}`}
            style={{ maxBlockSize: 'none' }}
            autoFocus
          />
        </div>
      </div>
    </div>
  );
};
