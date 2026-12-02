import { get, set } from 'idb-keyval';
import { HabitDayLog, HabitGoal, HabitStats } from '@/types/habit';
import {
  daysBetweenPlainDates,
  getLocalTodayIso,
  shiftPlainDate,
} from '@/lib/modernWeb';

const HABIT_KEY = 'obsidian_habit_logs';
const GOAL_KEY = 'obsidian_habit_goal';

export const defaultGoal: HabitGoal = {
  dailyMinutesGoal: 20,
  dailyPagesGoal: 15,
  dailyWordsGoal: 250,
  targetDaysPerWeek: 5
};

export function getTodayKey(): string {
  return getLocalTodayIso();
}

export async function getHabitLogs(): Promise<Record<string, HabitDayLog>> {
  const logs = await get<Record<string, HabitDayLog>>(HABIT_KEY);
  return logs || {};
}

export async function saveHabitLogs(logs: Record<string, HabitDayLog>): Promise<void> {
  await set(HABIT_KEY, logs);
}

export async function getHabitGoal(): Promise<HabitGoal> {
  const goal = await get<HabitGoal>(GOAL_KEY);
  return { ...defaultGoal, ...(goal || {}) };
}

export async function saveHabitGoal(goal: HabitGoal): Promise<void> {
  await set(GOAL_KEY, goal);
}

export async function logReadingSession(
  minutes: number,
  pages: number = 0,
  bookTitle?: string
): Promise<HabitDayLog> {
  const todayKey = getTodayKey();
  const logs = await getHabitLogs();
  const goal = await getHabitGoal();

  const current = logs[todayKey] || {
    id: todayKey,
    date: todayKey,
    minutesRead: 0,
    pagesRead: 0,
    booksInteracted: [],
    minutesWritten: 0,
    wordsWritten: 0,
    writingXpEarned: 0,
    writingEntries: [],
    completedDailyGoal: false
  };

  const updatedMinutes = current.minutesRead + minutes;
  const updatedPages = current.pagesRead + pages;
  const totalCombinedMins = updatedMinutes + (current.minutesWritten || 0);
  const books = bookTitle && !current.booksInteracted.includes(bookTitle)
    ? [...current.booksInteracted, bookTitle]
    : current.booksInteracted;

  const completed =
    totalCombinedMins >= goal.dailyMinutesGoal ||
    (goal.dailyPagesGoal > 0 && updatedPages >= goal.dailyPagesGoal) ||
    ((goal.dailyWordsGoal || 250) > 0 && (current.wordsWritten || 0) >= (goal.dailyWordsGoal || 250));

  const updatedLog: HabitDayLog = {
    ...current,
    minutesRead: updatedMinutes,
    pagesRead: updatedPages,
    booksInteracted: books,
    completedDailyGoal: completed
  };

  logs[todayKey] = updatedLog;
  await set(HABIT_KEY, logs);
  return updatedLog;
}

export async function logWritingSession(
  minutes: number,
  words: number,
  xpEarned: number,
  entryTitle?: string,
  dateKeyOverride?: string
): Promise<HabitDayLog> {
  const dateKey = dateKeyOverride || getTodayKey();
  const logs = await getHabitLogs();
  const goal = await getHabitGoal();

  const current = logs[dateKey] || {
    id: dateKey,
    date: dateKey,
    minutesRead: 0,
    pagesRead: 0,
    booksInteracted: [],
    minutesWritten: 0,
    wordsWritten: 0,
    writingXpEarned: 0,
    writingEntries: [],
    completedDailyGoal: false
  };

  const updatedWriteMins = (current.minutesWritten || 0) + Math.max(1, minutes);
  const updatedWords = (current.wordsWritten || 0) + Math.max(0, words);
  const updatedXp = (current.writingXpEarned || 0) + Math.max(0, xpEarned);
  const existingEntries = current.writingEntries || [];
  const entries = entryTitle && !existingEntries.includes(entryTitle)
    ? [...existingEntries, entryTitle]
    : existingEntries;

  const totalCombinedMins = current.minutesRead + updatedWriteMins;
  const completed =
    totalCombinedMins >= goal.dailyMinutesGoal ||
    (goal.dailyPagesGoal > 0 && current.pagesRead >= goal.dailyPagesGoal) ||
    updatedWords >= (goal.dailyWordsGoal || 250);

  const updatedLog: HabitDayLog = {
    ...current,
    minutesWritten: updatedWriteMins,
    wordsWritten: updatedWords,
    writingXpEarned: updatedXp,
    writingEntries: entries,
    completedDailyGoal: completed
  };

  logs[dateKey] = updatedLog;
  await set(HABIT_KEY, logs);
  return updatedLog;
}

export function computeHabitStats(logs: Record<string, HabitDayLog>, goal: HabitGoal): HabitStats {
  const todayKey = getTodayKey();
  const todayLog = logs[todayKey] || {
    id: todayKey,
    date: todayKey,
    minutesRead: 0,
    pagesRead: 0,
    booksInteracted: [],
    minutesWritten: 0,
    wordsWritten: 0,
    writingXpEarned: 0,
    writingEntries: [],
    completedDailyGoal: false
  };

  let totalMinutes = 0;
  let totalWritingMinutes = 0;
  let totalWordsWritten = 0;
  let totalDays = 0;

  for (const log of Object.values(logs)) {
    const wMins = log.minutesWritten || 0;
    const words = log.wordsWritten || 0;
    totalMinutes += log.minutesRead + wMins;
    totalWritingMinutes += wMins;
    totalWordsWritten += words;
    if (log.minutesRead > 0 || log.pagesRead > 0 || wMins > 0 || words > 0) {
      totalDays++;
    }
  }

  // Calculate current streak backwards using timezone-safe PlainDate arithmetic
  let streak = 0;
  if (logs[todayKey]?.completedDailyGoal) {
    streak++;
  }

  let cursorDate = shiftPlainDate(todayKey, -1);
  while (true) {
    const log = logs[cursorDate];
    if (log && log.completedDailyGoal) {
      streak++;
      cursorDate = shiftPlainDate(cursorDate, -1);
    } else {
      break;
    }
  }

  // Calculate longest streak via exact calendar day deltas
  const sortedDates = Object.keys(logs).filter(k => logs[k].completedDailyGoal).sort();
  let longestStreak = 0;
  let currentRun = 0;
  let prevDateStr: string | null = null;

  for (const dateStr of sortedDates) {
    if (!prevDateStr) {
      currentRun = 1;
    } else {
      const diffDays = daysBetweenPlainDates(prevDateStr, dateStr);
      if (diffDays === 1) {
        currentRun++;
      } else {
        currentRun = 1;
      }
    }
    prevDateStr = dateStr;
    if (currentRun > longestStreak) {
      longestStreak = currentRun;
    }
  }

  if (streak > longestStreak) longestStreak = streak;

  const todayReadingMinutes = todayLog.minutesRead || 0;
  const todayWritingMinutes = todayLog.minutesWritten || 0;

  return {
    currentStreak: streak,
    longestStreak,
    totalMinutesAllTime: totalMinutes,
    totalWritingMinutesAllTime: totalWritingMinutes,
    totalWordsWrittenAllTime: totalWordsWritten,
    totalDaysRead: totalDays,
    todayMinutes: todayReadingMinutes + todayWritingMinutes,
    todayReadingMinutes,
    todayWritingMinutes,
    todayWordsWritten: todayLog.wordsWritten || 0,
    todayPages: todayLog.pagesRead,
    todayCompleted: todayLog.completedDailyGoal,
    history: logs
  };
}

export function generateDailyReadingMarkdownNote(stats: HabitStats, goal: HabitGoal): string {
  const todayKey = getTodayKey();
  const log = stats.history[todayKey];
  const percent = Math.min(100, Math.round((stats.todayMinutes / Math.max(1, goal.dailyMinutesGoal)) * 100));

  return `# Daily Reading & Writing Log - ${todayKey}

> [!NOTE] Unified Habit Meter Summary
> **Daily Goal:** ${goal.dailyMinutesGoal} minutes • **Achieved:** ${stats.todayMinutes} mins (${percent}%)
> **Reading:** ${stats.todayReadingMinutes || 0}m • **Writing:** ${stats.todayWritingMinutes || 0}m (${stats.todayWordsWritten || 0} words)
> **Current Streak:** 🔥 ${stats.currentStreak} Days • **Lifetime Volume:** ${(stats.totalMinutesAllTime / 60).toFixed(1)} hrs

## Books Read Today
${log?.booksInteracted.map(b => `- [[${b}]]`).join('\n') || '- Continued active reading in knowledge vault'}

## Atelier Writing Drafts Today
${log?.writingEntries?.length ? log.writingEntries.map(w => `- [[${w}]]`).join('\n') : '- No rated drafts logged yet today'}

## Notes & Reflections
- [x] Maintained daily reading & writing ritual
- Synthesized quotes and reflections into [[Obsidian Vault]]

Tags: #reading-log #writing-studio #habits #daily-notes
`;
}
