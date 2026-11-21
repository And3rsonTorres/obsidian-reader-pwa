'use client';

import React, { useState, useEffect } from 'react';
import { 
  Flame, 
  Clock, 
  Trophy, 
  Calendar, 
  Play, 
  Pause, 
  Check, 
  FileText,
  Feather
} from 'lucide-react';
import { HabitGoal, HabitStats } from '@/types/habit';
import { createInitialTemporalContext, getLastNDaysPlainDates, getTemporalContext } from '@/lib/modernWeb';

interface HabitMeterProps {
  stats: HabitStats;
  goal: HabitGoal;
  onUpdateGoal: (newGoal: HabitGoal) => void;
  onLogMinutes: (minutes: number) => void;
  onGenerateDailyNote: () => void;
  onOpenStreakCard?: () => void;
  onOpenWritingStudio?: () => void;
}

export const HabitMeter: React.FC<HabitMeterProps> = ({
  stats,
  goal,
  onUpdateGoal,
  onLogMinutes,
  onGenerateDailyNote,
  onOpenStreakCard,
  onOpenWritingStudio
}) => {
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [loggedSuccess, setLoggedSuccess] = useState(false);
  const [timeBanner, setTimeBanner] = useState(() => createInitialTemporalContext());

  useEffect(() => {
    setTimeBanner(getTemporalContext());
    const t = setInterval(() => setTimeBanner(getTemporalContext()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Focus sprint timer
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isTimerRunning) {
      interval = setInterval(() => {
        setTimerSeconds(prev => prev + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isTimerRunning]);

  const handleFinishTimer = () => {
    setIsTimerRunning(false);
    const minutes = Math.max(1, Math.round(timerSeconds / 60));
    onLogMinutes(minutes);
    setTimerSeconds(0);
    setLoggedSuccess(true);
    setTimeout(() => setLoggedSuccess(false), 2500);
  };

  const progressPercent = Math.min(100, Math.round((stats.todayMinutes / Math.max(1, goal.dailyMinutesGoal)) * 100));

  // Build last 30 days using Temporal local PlainDates (immune to UTC midnight drift)
  const [last30Days, setLast30Days] = useState<
    {
      date: string;
      displayLabel: string;
      readMins: number;
      writeMins: number;
      words: number;
      totalMins: number;
      completed: boolean;
      isToday: boolean;
    }[]
  >([]);

  useEffect(() => {
    const days = getLastNDaysPlainDates(30).map((item) => {
      const log = stats.history[item.dateKey];
      const readMins = log?.minutesRead || 0;
      const writeMins = log?.minutesWritten || 0;
      return {
        date: item.dateKey,
        displayLabel: item.displayLabel,
        readMins,
        writeMins,
        words: log?.wordsWritten || 0,
        totalMins: readMins + writeMins,
        completed: log?.completedDailyGoal || false,
        isToday: item.isToday,
      };
    });
    setLast30Days(days);
  }, [stats.history, timeBanner.todayIso]);

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6 text-xs text-[var(--text-normal)] select-none">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-700 flex items-center justify-center text-white shadow-lg shadow-orange-950/40">
            <Flame className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[var(--text-normal)]">Unified Reading &amp; Writing Habits</h1>
            <p className="text-xs text-[var(--text-muted)]">
              {timeBanner.formattedDate} • {timeBanner.formattedTime} ({timeBanner.timeZone})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenWritingStudio && (
            <button
              type="button"
              onClick={onOpenWritingStudio}
              className="px-3 py-1.5 rounded-lg bg-amber-950/50 border border-amber-700/50 hover:bg-amber-900/50 text-amber-200 font-medium flex items-center gap-1.5 transition-all"
            >
              <Feather className="w-3.5 h-3.5 text-amber-400" />
              <span>Writing Studio</span>
            </button>
          )}

          {onOpenStreakCard && (
            <button
              type="button"
              onClick={onOpenStreakCard}
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-rose-600 hover:opacity-90 text-white font-medium flex items-center gap-1.5 shadow-sm transition-all"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Share Streak Card</span>
            </button>
          )}

          <button
            type="button"
            onClick={onGenerateDailyNote}
            className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white font-medium flex items-center gap-1.5 shadow-sm transition-all"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export to Daily Note</span>
          </button>
        </div>
      </div>

      {/* Primary 3-Card Summary Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Today's Goal Card with Native <progress> Ring (modern-web-guidance progress-ring) */}
        <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[var(--text-faint)] uppercase tracking-wider">
              Today’s Unified Goal
            </div>
            <div className="text-2xl font-bold text-[var(--text-normal)]">
              {stats.todayMinutes}{' '}
              <span className="text-xs font-normal text-[var(--text-muted)]">/ {goal.dailyMinutesGoal} min</span>
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              📖 {stats.todayReadingMinutes || 0}m • ✍️ {stats.todayWritingMinutes || 0}m ({stats.todayWordsWritten || 0}w)
            </div>
            <div className="text-xs text-purple-400 font-medium">
              {stats.todayCompleted
                ? '🎉 Daily Goal Achieved!'
                : `${Math.max(0, goal.dailyMinutesGoal - stats.todayMinutes)} min remaining`}
            </div>
          </div>

          <div
            className="mwg-progress-ring-wrap"
            style={{
              ['--ring-size' as string]: '68px',
              ['--ring-value' as string]: progressPercent,
            }}
          >
            <progress
              className="mwg-progress-ring"
              value={progressPercent}
              max={100}
              aria-label={`Today's unified habit goal progress: ${progressPercent}%`}
              aria-valuetext={`${progressPercent}% of daily goal`}
              style={{
                ['--ring-value' as string]: progressPercent,
                ['--ring-fill' as string]: progressPercent >= 100 ? '#10b981' : 'var(--accent)',
              }}
            />
            <span className="mwg-progress-ring-label text-xs font-bold font-mono" aria-hidden="true">
              {progressPercent}%
            </span>
          </div>
        </div>

        {/* Current Streak */}
        <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[var(--text-faint)] uppercase tracking-wider">
              Combined Streak
            </div>
            <div className="text-2xl font-bold text-amber-400 flex items-center gap-1.5">
              <span>{stats.currentStreak}</span>
              <span className="text-xs font-normal text-[var(--text-muted)]">Days</span>
            </div>
            <div className="text-xs text-[var(--text-faint)]">
              Longest Streak: <strong className="text-amber-300">{stats.longestStreak} days</strong>
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-950/40 border border-amber-800/40 flex items-center justify-center text-amber-400">
            <Flame className="w-6 h-6" />
          </div>
        </div>

        {/* Total Time & Lifetime Writing Words */}
        <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[var(--text-faint)] uppercase tracking-wider">
              Lifetime Volume
            </div>
            <div className="text-2xl font-bold text-emerald-400">
              {(stats.totalMinutesAllTime / 60).toFixed(1)}{' '}
              <span className="text-xs font-normal text-[var(--text-muted)]">Hours</span>
            </div>
            <div className="text-xs text-[var(--text-faint)]">
              <strong className="text-[var(--text-normal)]">{stats.totalDaysRead} active days</strong> •{' '}
              {(stats.totalWordsWrittenAllTime || 0).toLocaleString()} words written
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-950/40 border border-emerald-800/40 flex items-center justify-center text-emerald-400">
            <Trophy className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Focus Session Pomodoro Timer Card */}
      <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-purple-400" />
            <span className="font-bold text-sm text-[var(--text-normal)]">Deep Reading Sprint Timer</span>
          </div>
          {loggedSuccess && (
            <div className="text-emerald-400 text-xs flex items-center gap-1" role="status">
              <Check className="w-3.5 h-3.5" />
              <span>Logged to unified daily habits!</span>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
          <div className="font-mono text-3xl font-bold text-[var(--text-normal)] tracking-widest">
            {Math.floor(timerSeconds / 60).toString().padStart(2, '0')}:
            {(timerSeconds % 60).toString().padStart(2, '0')}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsTimerRunning(!isTimerRunning)}
              className={`px-4 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-all shadow-md ${
                isTimerRunning
                  ? 'bg-amber-600 hover:bg-amber-500 text-white'
                  : 'bg-[var(--accent)] hover:opacity-90 text-white'
              }`}
            >
              {isTimerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isTimerRunning ? 'Pause Sprint' : 'Start Reading Sprint'}</span>
            </button>

            {timerSeconds > 0 && (
              <button
                type="button"
                onClick={handleFinishTimer}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Log Session</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onLogMinutes(15)}
              className="px-3 py-2 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)] text-xs"
              title="Add 15 minutes manually"
            >
              +15m
            </button>
          </div>
        </div>
      </div>

      {/* Unified 30-Day Reading & Writing Heatmap (Temporal local PlainDate keys) */}
      <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-purple-400" />
            <span className="font-bold text-sm text-[var(--text-normal)]">30-Day Reading &amp; Writing Heatmap</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-[var(--text-faint)]">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-purple-600 inline-block" /> Read
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" /> Write
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" /> Both
            </span>
          </div>
        </div>

        <div className="grid grid-cols-10 sm:grid-cols-15 gap-1.5 p-3 rounded-xl bg-[var(--bg-primary)]">
          {last30Days.map((d) => {
            const hasRead = d.readMins > 0;
            const hasWrite = d.writeMins > 0 || d.words > 0;
            let bgClass = 'bg-[#272732]';
            if (hasRead && hasWrite) bgClass = 'bg-emerald-500 text-black font-bold shadow-sm shadow-emerald-500/40';
            else if (hasWrite) bgClass = 'bg-amber-500 text-black font-bold';
            else if (d.readMins >= 20) bgClass = 'bg-purple-500 text-white';
            else if (hasRead) bgClass = 'bg-purple-900/70 text-purple-200';

            return (
              <div
                key={d.date}
                title={`${d.displayLabel} (${d.date}): ${d.readMins}m read, ${d.writeMins}m written (${d.words} words)${d.completed ? ' • Goal met' : ''}`}
                className={`aspect-square rounded-md transition-transform hover:scale-125 flex items-center justify-center text-[10px] font-mono ${bgClass} ${
                  d.isToday ? 'ring-2 ring-white/80' : ''
                }`}
              >
                {d.completed ? '◈' : ''}
              </div>
            );
          })}
        </div>
      </div>

      {/* Daily Goal Settings */}
      <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-bold text-sm text-[var(--text-normal)]">Daily Target Minutes</div>
          <div className="text-xs text-[var(--text-faint)]">Applies to combined reading + writing focus time</div>
        </div>

        <div className="flex items-center gap-1.5">
          {[15, 20, 30, 45, 60].map(mins => (
            <button
              type="button"
              key={mins}
              onClick={() => onUpdateGoal({ ...goal, dailyMinutesGoal: mins })}
              className={`px-3 py-1.5 rounded-lg font-mono text-xs transition-colors ${
                goal.dailyMinutesGoal === mins
                  ? 'bg-[var(--accent)] text-white font-bold'
                  : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              {mins}m
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
