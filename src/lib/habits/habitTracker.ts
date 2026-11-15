import { get, set } from 'idb-keyval';
import { HabitDayLog, HabitGoal, HabitStats } from '@/types/habit';

const HABIT_KEY = 'obsidian_habit_logs';
const GOAL_KEY = 'obsidian_habit_goal';

export const defaultGoal: HabitGoal = {
  dailyMinutesGoal: 20,
  dailyPagesGoal: 15,
  targetDaysPerWeek: 5
};

export function getTodayKey(): string {
  const now = new Date();
  return now.toISOString().split('T')[0];
}

export async function getHabitLogs(): Promise<Record<string, HabitDayLog>> {
  const logs = await get<Record<string, HabitDayLog>>(HABIT_KEY);
  return logs || {};
}

export async function getHabitGoal(): Promise<HabitGoal> {
  const goal = await get<HabitGoal>(GOAL_KEY);
  return goal || defaultGoal;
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
    completedDailyGoal: false
  };

  const updatedMinutes = current.minutesRead + minutes;
  const updatedPages = current.pagesRead + pages;
  const books = bookTitle && !current.booksInteracted.includes(bookTitle)
    ? [...current.booksInteracted, bookTitle]
    : current.booksInteracted;

  const completed = updatedMinutes >= goal.dailyMinutesGoal || (goal.dailyPagesGoal > 0 && updatedPages >= goal.dailyPagesGoal);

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

export function computeHabitStats(logs: Record<string, HabitDayLog>, goal: HabitGoal): HabitStats {
  const todayKey = getTodayKey();
  const todayLog = logs[todayKey] || {
    id: todayKey,
    date: todayKey,
    minutesRead: 0,
    pagesRead: 0,
    booksInteracted: [],
    completedDailyGoal: false
  };

  let totalMinutes = 0;
  let totalDays = 0;

  for (const log of Object.values(logs)) {
    totalMinutes += log.minutesRead;
    if (log.minutesRead > 0 || log.pagesRead > 0) {
      totalDays++;
    }
  }

  // Calculate current streak backwards from today or yesterday
  let streak = 0;
  let d = new Date();
  
  // If not completed today, check if yesterday was part of streak
  const todayFormatted = d.toISOString().split('T')[0];
  if (logs[todayFormatted]?.completedDailyGoal) {
    streak++;
  }

  d.setDate(d.getDate() - 1);

  while (true) {
    const key = d.toISOString().split('T')[0];
    const log = logs[key];
    if (log && log.completedDailyGoal) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else {
      break;
    }
  }

  // Calculate longest streak
  const sortedDates = Object.keys(logs).filter(k => logs[k].completedDailyGoal).sort();
  let longestStreak = 0;
  let currentRun = 0;
  let prevDate: Date | null = null;

  for (const dateStr of sortedDates) {
    const curDate = new Date(dateStr);
    if (!prevDate) {
      currentRun = 1;
    } else {
      const diffDays = Math.round((curDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays === 1) {
        currentRun++;
      } else {
        currentRun = 1;
      }
    }
    prevDate = curDate;
    if (currentRun > longestStreak) {
      longestStreak = currentRun;
    }
  }

  if (streak > longestStreak) longestStreak = streak;

  return {
    currentStreak: streak,
    longestStreak,
    totalMinutesAllTime: totalMinutes,
    totalDaysRead: totalDays,
    todayMinutes: todayLog.minutesRead,
    todayPages: todayLog.pagesRead,
    todayCompleted: todayLog.completedDailyGoal,
    history: logs
  };
}

export function generateDailyReadingMarkdownNote(stats: HabitStats, goal: HabitGoal): string {
  const todayKey = getTodayKey();
  const log = stats.history[todayKey];
  const percent = Math.min(100, Math.round((stats.todayMinutes / goal.dailyMinutesGoal) * 100));

  return `# Daily Reading Log - ${todayKey}

> [!NOTE] Habit Meter Summary
> **Daily Goal:** ${goal.dailyMinutesGoal} minutes • **Achieved:** ${stats.todayMinutes} mins (${percent}%)
> **Current Streak:** 🔥 ${stats.currentStreak} Days • **Total Time:** ${(stats.totalMinutesAllTime / 60).toFixed(1)} hrs

## Books Read Today
${log?.booksInteracted.map(b => `- [[${b}]]`).join('\n') || '- Continued active reading in knowledge vault'}

## Notes & Reflections
- [x] Completed daily reading ritual
- Synthesized quotes and concepts into [[Knowledge Graph]]

Tags: #reading-log #habits #daily-notes
`;
}
