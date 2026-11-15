'use client';

import React, { useState, useEffect } from 'react';
import { 
  Flame, 
  Clock, 
  Target, 
  Trophy, 
  Calendar, 
  Play, 
  Pause, 
  Plus, 
  Check, 
  Sparkles,
  FileText
} from 'lucide-react';
import { HabitGoal, HabitStats } from '@/types/habit';

interface HabitMeterProps {
  stats: HabitStats;
  goal: HabitGoal;
  onUpdateGoal: (newGoal: HabitGoal) => void;
  onLogMinutes: (minutes: number) => void;
  onGenerateDailyNote: () => void;
  onOpenStreakCard?: () => void;
}

export const HabitMeter: React.FC<HabitMeterProps> = ({
  stats,
  goal,
  onUpdateGoal,
  onLogMinutes,
  onGenerateDailyNote,
  onOpenStreakCard
}) => {
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [loggedSuccess, setLoggedSuccess] = useState(false);

  // Focus sprint timer
  useEffect(() => {
    let interval: NodeJS.Timeout;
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

  const progressPercent = Math.min(100, Math.round((stats.todayMinutes / goal.dailyMinutesGoal) * 100));

  // Build last 30 days on client mount
  const [last30Days, setLast30Days] = useState<{ date: string; dayName: string; minutes: number; completed: boolean }[]>([]);

  useEffect(() => {
    const days = Array.from({ length: 30 }).map((_, idx) => {
      const d = new Date();
      d.setDate(d.getDate() - (29 - idx));
      const dateKey = d.toISOString().split('T')[0];
      const log = stats.history[dateKey];
      return {
        date: dateKey,
        dayName: d.toLocaleDateString('en-US', { weekday: 'narrow' }),
        minutes: log?.minutesRead || 0,
        completed: log?.completedDailyGoal || false
      };
    });
    setLast30Days(days);
  }, [stats.history]);

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6 text-xs text-[var(--text-normal)] select-none">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-700 flex items-center justify-center text-white shadow-lg shadow-orange-950/40">
            <Flame className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[var(--text-normal)]">Reading Habit Meter</h1>
            <p className="text-[11px] text-[var(--text-muted)]">Track daily consistency, focus sprints, and reading streaks</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onOpenStreakCard && (
            <button
              onClick={onOpenStreakCard}
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-rose-600 hover:opacity-90 text-white font-medium flex items-center gap-1.5 shadow-sm transition-all"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Share Streak Card</span>
            </button>
          )}

          <button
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
        {/* Today's Goal Card with Progress Ring */}
        <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-[var(--text-faint)] uppercase tracking-wider">
              Today's Goal
            </div>
            <div className="text-2xl font-bold text-white">
              {stats.todayMinutes} <span className="text-xs font-normal text-[var(--text-muted)]">/ {goal.dailyMinutesGoal} min</span>
            </div>
            <div className="text-[11px] text-purple-400 font-medium">
              {stats.todayCompleted ? "🎉 Goal Achieved!" : `${Math.max(0, goal.dailyMinutesGoal - stats.todayMinutes)} min remaining`}
            </div>
          </div>

          {/* Circular Progress Ring */}
          <div className="relative w-16 h-16 flex items-center justify-center">
            <svg className="w-full h-full transform -rotate-90">
              <circle
                cx="32"
                cy="32"
                r="26"
                stroke="currentColor"
                strokeWidth="5"
                className="text-[var(--bg-tertiary)]"
                fill="transparent"
              />
              <circle
                cx="32"
                cy="32"
                r="26"
                stroke="currentColor"
                strokeWidth="5"
                strokeDasharray={2 * Math.PI * 26}
                strokeDashoffset={2 * Math.PI * 26 * (1 - progressPercent / 100)}
                className="text-[var(--accent)] transition-all duration-500 ease-out"
                strokeLinecap="round"
                fill="transparent"
              />
            </svg>
            <span className="absolute text-[11px] font-bold font-mono">{progressPercent}%</span>
          </div>
        </div>

        {/* Current Streak */}
        <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-[var(--text-faint)] uppercase tracking-wider">
              Current Streak
            </div>
            <div className="text-2xl font-bold text-amber-400 flex items-center gap-1.5">
              <span>{stats.currentStreak}</span>
              <span className="text-xs font-normal text-[var(--text-muted)]">Days</span>
            </div>
            <div className="text-[11px] text-[var(--text-faint)]">
              Longest Streak: <strong className="text-amber-300">{stats.longestStreak} days</strong>
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-950/40 border border-amber-800/40 flex items-center justify-center text-amber-400">
            <Flame className="w-6 h-6 animate-bounce" />
          </div>
        </div>

        {/* Total Time & Lifetime Volume */}
        <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-[var(--text-faint)] uppercase tracking-wider">
              Lifetime Volume
            </div>
            <div className="text-2xl font-bold text-emerald-400">
              {(stats.totalMinutesAllTime / 60).toFixed(1)} <span className="text-xs font-normal text-[var(--text-muted)]">Hours</span>
            </div>
            <div className="text-[11px] text-[var(--text-faint)]">
              Across <strong className="text-white">{stats.totalDaysRead} active days</strong>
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
            <div className="text-emerald-400 text-xs flex items-center gap-1 animate-in fade-in">
              <Check className="w-3.5 h-3.5" />
              <span>Logged to daily habits!</span>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
          <div className="font-mono text-3xl font-bold text-white tracking-widest">
            {Math.floor(timerSeconds / 60).toString().padStart(2, '0')}:
            {(timerSeconds % 60).toString().padStart(2, '0')}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsTimerRunning(!isTimerRunning)}
              className={`px-4 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-all shadow-md ${
                isTimerRunning
                  ? 'bg-amber-600 hover:bg-amber-500 text-white'
                  : 'bg-[var(--accent)] hover:opacity-90 text-white'
              }`}
            >
              {isTimerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isTimerRunning ? "Pause Sprint" : "Start Reading Sprint"}</span>
            </button>

            {timerSeconds > 0 && (
              <button
                onClick={handleFinishTimer}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Log Session</span>
              </button>
            )}

            {/* Quick manual minute adder */}
            <button
              onClick={() => onLogMinutes(15)}
              className="px-3 py-2 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-[var(--text-muted)] hover:text-white text-xs"
              title="Add 15 minutes manually"
            >
              +15m
            </button>
          </div>
        </div>
      </div>

      {/* Obsidian-Style 30-Day Activity Heatmap */}
      <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-purple-400" />
            <span className="font-bold text-sm text-[var(--text-normal)]">30-Day Reading Heatmap</span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-[var(--text-faint)]">
            <span>Less</span>
            <div className="w-2.5 h-2.5 rounded-xs bg-[#272732]"></div>
            <div className="w-2.5 h-2.5 rounded-xs bg-purple-900/60"></div>
            <div className="w-2.5 h-2.5 rounded-xs bg-purple-600"></div>
            <div className="w-2.5 h-2.5 rounded-xs bg-purple-400"></div>
            <span>More</span>
          </div>
        </div>

        <div className="grid grid-cols-10 sm:grid-cols-15 gap-1.5 p-3 rounded-xl bg-[var(--bg-primary)]">
          {last30Days.map((d, i) => {
            let bgClass = 'bg-[#272732]';
            if (d.minutes > 30) bgClass = 'bg-purple-400 shadow-sm shadow-purple-500/50';
            else if (d.minutes >= 20) bgClass = 'bg-purple-600';
            else if (d.minutes > 0) bgClass = 'bg-purple-900/60 text-purple-200';

            return (
              <div
                key={i}
                title={`${d.date}: ${d.minutes} minutes read ${d.completed ? '(Goal achieved)' : ''}`}
                className={`aspect-square rounded-md cursor-pointer transition-transform hover:scale-125 flex items-center justify-center text-[9px] font-mono ${bgClass}`}
              >
                {d.completed && <span className="text-[7px]">◈</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Daily Goal Settings */}
      <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-between">
        <div>
          <div className="font-bold text-sm text-[var(--text-normal)]">Daily Target Minutes</div>
          <div className="text-[11px] text-[var(--text-faint)]">Adjust your daily reading milestone</div>
        </div>

        <div className="flex items-center gap-1.5">
          {[15, 20, 30, 45, 60].map(mins => (
            <button
              key={mins}
              onClick={() => onUpdateGoal({ ...goal, dailyMinutesGoal: mins })}
              className={`px-3 py-1.5 rounded-lg font-mono text-xs transition-colors ${
                goal.dailyMinutesGoal === mins
                  ? 'bg-[var(--accent)] text-white font-bold'
                  : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-white'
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
