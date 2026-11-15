export interface HabitDayLog {
  id: string; // YYYY-MM-DD
  date: string;
  minutesRead: number;
  pagesRead: number;
  booksInteracted: string[];
  completedDailyGoal: boolean;
}

export interface HabitGoal {
  dailyMinutesGoal: number;
  dailyPagesGoal: number;
  targetDaysPerWeek: number;
}

export interface HabitStats {
  currentStreak: number;
  longestStreak: number;
  totalMinutesAllTime: number;
  totalDaysRead: number;
  todayMinutes: number;
  todayPages: number;
  todayCompleted: boolean;
  history: Record<string, HabitDayLog>;
}
