export interface HabitDayLog {
  id: string; // YYYY-MM-DD
  date: string;
  minutesRead: number;
  pagesRead: number;
  booksInteracted: string[];
  minutesWritten?: number;
  wordsWritten?: number;
  writingXpEarned?: number;
  writingEntries?: string[];
  completedDailyGoal: boolean;
}

export interface HabitGoal {
  dailyMinutesGoal: number;
  dailyPagesGoal: number;
  dailyWordsGoal?: number;
  targetDaysPerWeek: number;
}

export interface HabitStats {
  currentStreak: number;
  longestStreak: number;
  totalMinutesAllTime: number;
  totalWritingMinutesAllTime?: number;
  totalWordsWrittenAllTime?: number;
  totalDaysRead: number;
  todayMinutes: number;
  todayReadingMinutes?: number;
  todayWritingMinutes?: number;
  todayWordsWritten?: number;
  todayPages: number;
  todayCompleted: boolean;
  history: Record<string, HabitDayLog>;
}
