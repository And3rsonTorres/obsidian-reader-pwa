import { NotificationPreferences } from '@/types/workspace';
import { Book, BookHighlight } from '@/types/book';
import { Flashcard, HeadwayInspiration } from '@/types/flashcard';
import { HabitDayLog, HabitStats } from '@/types/habit';
import { SolisReflectionPayload, READER_APP_URL, WRITER_APP_URL } from '@/lib/appLinks';
import { pickDailyResurfaceHighlights } from '@/lib/notes/commonplaceExport';

export type AppNotificationCategory =
  | 'daily-digest'
  | 'streak-nudge'
  | 'flashcards-due'
  | 'timer-complete'
  | 'test';

export type AppNotificationAction =
  | { kind: 'highlights' }
  | { kind: 'wisdom' }
  | { kind: 'flashcards' }
  | { kind: 'habits' }
  | { kind: 'book'; bookId: string }
  | { kind: 'solis-reflect'; reflection: SolisReflectionPayload }
  | { kind: 'studio' };

export interface AppNotificationItem {
  id: string;
  category: AppNotificationCategory;
  app: 'lunaris' | 'solis';
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
  badgeLabel?: string;
  action?: AppNotificationAction;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  enabled: true,
  osNotificationsEnabled: false,
  dailyDigest: true,
  streakNudge: true,
  flashcardsDue: true,
  timerCompletions: true,
  reminderTime: '09:00',
  eveningStreakTime: '20:00',
  quietHoursEnabled: true,
  quietStart: '22:00',
  quietEnd: '08:00',
};

const FIRED_LEDGER_KEY = 'lunaris_solis_notif_fired_v1';
const MAX_INBOX_ITEMS = 40;

export function normalizeNotificationPrefs(
  prefs?: Partial<NotificationPreferences>
): NotificationPreferences {
  return {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...(prefs || {}),
  };
}

function parseMinutes(hhmm: string, fallbackMinutes: number): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return fallbackMinutes;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return fallbackMinutes;
  return h * 60 + min;
}

/**
 * Returns true when `now` falls inside the user's configured Quiet Hours (supports overnight ranges like 22:00-08:00).
 */
export function isWithinQuietHours(now: Date, prefs: NotificationPreferences): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = parseMinutes(prefs.quietStart, 22 * 60);
  const end = parseMinutes(prefs.quietEnd, 8 * 60);
  if (start === end) return false;
  if (start < end) {
    return cur >= start && cur < end;
  }
  // Overnight quiet window (e.g. 22:00 -> 08:00)
  return cur >= start || cur < end;
}

export function hasReachedScheduledTime(now: Date, hhmm: string): boolean {
  const cur = now.getHours() * 60 + now.getMinutes();
  const target = parseMinutes(hhmm, 9 * 60);
  return cur >= target;
}

export type OsPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function getNotificationPermissionState(): OsPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

/**
 * Requests browser Notification permission strictly from an explicit user click.
 */
export async function requestOsNotificationPermission(): Promise<OsPermissionState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission || 'denied';
  }
}

export interface NotificationDiagnostics {
  permission: OsPermissionState;
  inQuietHours: boolean;
  osAlertsActive: boolean;
  summary: string;
}

/**
 * Computes a human-readable health summary so users immediately know why OS alerts
 * may be quiet (e.g., Quiet Hours, blocked browser permission, or OS toggle off).
 */
export function getNotificationDiagnostics(
  rawPrefs?: Partial<NotificationPreferences>,
  now: Date = new Date()
): NotificationDiagnostics {
  const prefs = normalizeNotificationPrefs(rawPrefs);
  const permission = getNotificationPermissionState();
  const inQuietHours = isWithinQuietHours(now, prefs);

  if (!prefs.enabled) {
    return {
      permission,
      inQuietHours,
      osAlertsActive: false,
      summary: 'Reminders are paused in Settings.',
    };
  }
  if (inQuietHours) {
    return {
      permission,
      inQuietHours,
      osAlertsActive: false,
      summary: `Quiet Hours active (${prefs.quietStart}–${prefs.quietEnd}) — scheduled alerts wait until morning.`,
    };
  }
  if (permission === 'unsupported') {
    return {
      permission,
      inQuietHours,
      osAlertsActive: false,
      summary: 'Browser OS notifications unsupported — in-app toast banners are active.',
    };
  }
  if (permission === 'denied') {
    return {
      permission,
      inQuietHours,
      osAlertsActive: false,
      summary: 'Browser notifications blocked — in-app toast banners remain active.',
    };
  }
  if (permission === 'granted' && prefs.osNotificationsEnabled) {
    return {
      permission,
      inQuietHours,
      osAlertsActive: true,
      summary: 'OS alerts + in-app banners active. Local PWA alerts fire while open or on next visit (use .ics export for closed-app alarms).',
    };
  }
  return {
    permission,
    inQuietHours,
    osAlertsActive: false,
    summary: 'In-app toast banners active. Enable OS alerts below for desktop/mobile banners.',
  };
}

async function getReadyServiceWorker(timeoutMs = 2000): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing?.active) return existing;
    const ready = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), timeoutMs)),
    ]);
    return ready || existing || null;
  } catch {
    return null;
  }
}

/**
 * Delivers an OS-level notification via the active Service Worker (awaiting SW readiness
 * with a bounded timeout and renotify: true so updated tags are never silently swallowed),
 * with graceful fallback to the Window Notification constructor.
 */
export async function deliverOsNotification(
  title: string,
  body: string,
  options: { tag?: string; url?: string; icon?: string } = {}
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;

  const icon = options.icon || '/icons/lunaris-icon.svg';
  const url = options.url || '/';
  const tag = options.tag || `lunaris-solis-${Date.now()}`;

  try {
    const reg = await getReadyServiceWorker(2000);
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, {
        body,
        icon,
        badge: icon,
        tag,
        renotify: true,
        silent: false,
        data: { url },
      } as NotificationOptions);
      return true;
    }
  } catch {
    // Fall back to Window Notification below
  }

  try {
    const notif = new Notification(title, {
      body,
      icon,
      tag,
      silent: false,
    });
    notif.onclick = () => {
      window.focus();
      if (url && url.startsWith('/')) {
        window.location.assign(url);
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

function readFiredLedger(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FIRED_LEDGER_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function markCategoryFiredToday(app: 'lunaris' | 'solis', category: AppNotificationCategory, todayIso: string): void {
  if (typeof window === 'undefined') return;
  try {
    const ledger = readFiredLedger();
    ledger[`${app}:${category}`] = todayIso;
    window.localStorage.setItem(FIRED_LEDGER_KEY, JSON.stringify(ledger));
  } catch {
    // Ignore storage errors
  }
}

function hasFiredToday(app: 'lunaris' | 'solis', category: AppNotificationCategory, todayIso: string): boolean {
  const ledger = readFiredLedger();
  return ledger[`${app}:${category}`] === todayIso;
}

export function trimNotificationInbox(items: AppNotificationItem[]): AppNotificationItem[] {
  return [...items]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_INBOX_ITEMS);
}

export interface EvaluateNotificationsInput {
  app: 'lunaris' | 'solis';
  prefs: NotificationPreferences;
  books: Book[];
  highlights: BookHighlight[];
  wisdomItems: HeadwayInspiration[];
  cards: Flashcard[];
  habitLogs: Record<string, HabitDayLog>;
  habitStats: HabitStats;
  now?: Date;
}

/**
 * Evaluates local scheduled reminders (max 1 per category per day, respecting Quiet Hours)
 * and returns newly triggered inbox notifications plus optional OS alert dispatch descriptors.
 */
export function evaluateScheduledNotifications(input: EvaluateNotificationsInput): {
  created: AppNotificationItem[];
  osPayloads: Array<{ title: string; body: string; tag: string; url: string; icon: string }>;
} {
  const now = input.now || new Date();
  const prefs = normalizeNotificationPrefs(input.prefs);
  if (!prefs.enabled) return { created: [], osPayloads: [] };

  const pad2 = (n: number) => String(n).padStart(2, '0');
  const todayIso = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const inQuiet = isWithinQuietHours(now, prefs);
  const created: AppNotificationItem[] = [];
  const osPayloads: Array<{ title: string; body: string; tag: string; url: string; icon: string }> = [];
  const icon = input.app === 'solis' ? '/icons/solis-icon.svg' : '/icons/lunaris-icon.svg';

  // 1. Daily Highlight & AI Wisdom Digest
  if (
    prefs.dailyDigest &&
    !inQuiet &&
    hasReachedScheduledTime(now, prefs.reminderTime) &&
    !hasFiredToday(input.app, 'daily-digest', todayIso)
  ) {
    const picked = pickDailyResurfaceHighlights(input.books, input.highlights, todayIso, 0, 1)[0];
    const topWisdom = input.wisdomItems[0];

    if (picked) {
      const snippet = picked.text.length > 130 ? `${picked.text.slice(0, 128).trimEnd()}…` : picked.text;
      const item: AppNotificationItem = {
        id: `notif-${input.app}-digest-${todayIso}`,
        category: 'daily-digest',
        app: input.app,
        title:
          input.app === 'solis'
            ? `Daily Spark from ${picked.bookTitle}`
            : `Daily Highlight — ${picked.bookTitle}`,
        body: `“${snippet}”`,
        createdAt: now.getTime(),
        read: false,
        badgeLabel: 'Daily Quote',
        action:
          input.app === 'solis'
            ? {
                kind: 'solis-reflect',
                reflection: {
                  bookId: picked.bookId,
                  bookTitle: picked.bookTitle,
                  bookAuthor: picked.bookAuthor,
                  quoteText: picked.text,
                  quoteLocation: picked.locationLabel,
                  source: 'home',
                },
              }
            : { kind: 'highlights' },
      };
      created.push(item);
      osPayloads.push({
        title: item.title,
        body: item.body,
        tag: `daily-digest-${todayIso}`,
        url: input.app === 'solis' ? '/writer' : '/?view=highlights',
        icon,
      });
      markCategoryFiredToday(input.app, 'daily-digest', todayIso);
    } else if (topWisdom) {
      const item: AppNotificationItem = {
        id: `notif-${input.app}-digest-${todayIso}`,
        category: 'daily-digest',
        app: input.app,
        title: `Daily Wisdom — ${topWisdom.headline}`,
        body: `${topWisdom.bookTitle}: ${topWisdom.actionableStep}`,
        createdAt: now.getTime(),
        read: false,
        badgeLabel: 'AI Wisdom',
        action: input.app === 'solis' ? { kind: 'studio' } : { kind: 'wisdom' },
      };
      created.push(item);
      osPayloads.push({
        title: item.title,
        body: item.body,
        tag: `daily-digest-${todayIso}`,
        url: input.app === 'solis' ? '/writer' : '/?view=inspirations',
        icon,
      });
      markCategoryFiredToday(input.app, 'daily-digest', todayIso);
    }
  }

  // 2. Reading & Writing Streak Protection Nudge
  if (
    prefs.streakNudge &&
    !inQuiet &&
    hasReachedScheduledTime(now, prefs.eveningStreakTime) &&
    !hasFiredToday(input.app, 'streak-nudge', todayIso)
  ) {
    const todayLog = input.habitLogs[todayIso];
    const loggedToday = Boolean(
      todayLog &&
        ((todayLog.minutesRead || 0) > 0 ||
          (todayLog.pagesRead || 0) > 0 ||
          (todayLog.minutesWritten || 0) > 0 ||
          (todayLog.wordsWritten || 0) > 0 ||
          (todayLog.writingEntries?.length || 0) > 0)
    );
    if (!loggedToday && input.habitStats.currentStreak > 0) {
      const item: AppNotificationItem = {
        id: `notif-${input.app}-streak-${todayIso}`,
        category: 'streak-nudge',
        app: input.app,
        title: `Keep your ${input.habitStats.currentStreak}-day streak gentle & alive`,
        body:
          input.app === 'solis'
            ? 'Even a 3-minute, 50-word reflection in Solis keeps your rhythm going today.'
            : 'Read a couple of pages or revisit a highlight to keep your calm streak going today.',
        createdAt: now.getTime() + 1,
        read: false,
        badgeLabel: 'Streak',
        action: input.app === 'solis' ? { kind: 'studio' } : { kind: 'habits' },
      };
      created.push(item);
      osPayloads.push({
        title: item.title,
        body: item.body,
        tag: `streak-nudge-${todayIso}`,
        url: input.app === 'solis' ? '/writer' : '/?view=habits',
        icon,
      });
      markCategoryFiredToday(input.app, 'streak-nudge', todayIso);
    }
  }

  // 3. Flashcards Due for Review (Lunaris)
  if (
    input.app === 'lunaris' &&
    prefs.flashcardsDue &&
    !inQuiet &&
    hasReachedScheduledTime(now, prefs.reminderTime) &&
    !hasFiredToday(input.app, 'flashcards-due', todayIso)
  ) {
    const dueCount = input.cards.filter((c) => !c.nextReviewDate || c.nextReviewDate <= todayIso).length;
    if (dueCount > 0) {
      const item: AppNotificationItem = {
        id: `notif-lunaris-cards-${todayIso}`,
        category: 'flashcards-due',
        app: 'lunaris',
        title: `${dueCount} ${dueCount === 1 ? 'flashcard is' : 'flashcards are'} ready for review`,
        body: 'A quick 2-minute spaced-repetition review locks in your favorite book highlights.',
        createdAt: now.getTime() + 2,
        read: false,
        badgeLabel: 'Review',
        action: { kind: 'flashcards' },
      };
      created.push(item);
      osPayloads.push({
        title: item.title,
        body: item.body,
        tag: `flashcards-due-${todayIso}`,
        url: '/?view=flashcards',
        icon,
      });
      markCategoryFiredToday('lunaris', 'flashcards-due', todayIso);
    }
  }

  return { created, osPayloads };
}

/**
 * Escapes RFC 5545 TEXT values (\, ;, , and newlines).
 */
function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Folds an RFC 5545 content line so no single physical line exceeds 75 UTF-8 octets.
 */
function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const out: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > limit && current.length > 0) {
      out.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
      limit = 75;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current) out.push(current);
  return out.join('\r\n');
}

/**
 * Generates an RFC 5545 recurring daily `.ics` calendar reminder file so iOS, Android,
 * macOS, and Windows deliver guaranteed lock-screen reminders even when the PWA is closed.
 */
export function buildReminderCalendarIcs(
  prefs: NotificationPreferences,
  appMode: 'lunaris' | 'solis'
): { filename: string; content: string } {
  const clean = normalizeNotificationPrefs(prefs);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = now.getFullYear();
  const m = pad(now.getMonth() + 1);
  const d = pad(now.getDate());
  const dtStamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;

  let tzId = '';
  try {
    tzId = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    tzId = '';
  }
  const dtStartProp = (hh: string, mm: string) =>
    tzId ? `DTSTART;TZID=${tzId}:${y}${m}${d}T${hh}${mm}00` : `DTSTART:${y}${m}${d}T${hh}${mm}00`;

  const [remH, remM] = clean.reminderTime.split(':').map((n) => pad(Number(n) || 0));
  const [strH, strM] = clean.eveningStreakTime.split(':').map((n) => pad(Number(n) || 0));
  const targetUrl =
    appMode === 'solis'
      ? WRITER_APP_URL
      : `${READER_APP_URL}/?view=highlights`;

  const eventLines: string[] = [];

  if (clean.dailyDigest) {
    eventLines.push(
      'BEGIN:VEVENT',
      `UID:lunaris-solis-daily-digest-${appMode}@local`,
      `DTSTAMP:${dtStamp}`,
      dtStartProp(remH, remM),
      'DURATION:PT15M',
      'RRULE:FREQ=DAILY',
      `SUMMARY:${escapeIcsText(appMode === 'solis' ? 'Solis — Daily Reflection & Writing Spark' : 'Lunaris — Daily Highlights & Book Wisdom')}`,
      `DESCRIPTION:${escapeIcsText(`Open your calm reading & writing studio: ${targetUrl}`)}`,
      `URL:${targetUrl}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT0M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(appMode === 'solis' ? 'Time for a gentle reflection in Solis.' : 'Revisit today’s 3 book highlights & AI wisdom in Lunaris.')}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  if (clean.streakNudge) {
    const streakUrl = appMode === 'solis' ? WRITER_APP_URL : `${READER_APP_URL}/?view=habits`;
    eventLines.push(
      'BEGIN:VEVENT',
      `UID:lunaris-solis-streak-${appMode}@local`,
      `DTSTAMP:${dtStamp}`,
      dtStartProp(strH, strM),
      'DURATION:PT15M',
      'RRULE:FREQ=DAILY',
      `SUMMARY:${escapeIcsText(appMode === 'solis' ? 'Solis — Gentle Evening Writing Check-in' : 'Lunaris — Calm Evening Reading Check-in')}`,
      `DESCRIPTION:${escapeIcsText(`Log a few quiet minutes to keep your streak alive: ${streakUrl}`)}`,
      `URL:${streakUrl}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT0M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText('Take 5 calm minutes for your reading & writing rhythm tonight.')}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  if (eventLines.length === 0) {
    eventLines.push(
      'BEGIN:VEVENT',
      `UID:lunaris-solis-reminder-${appMode}@local`,
      `DTSTAMP:${dtStamp}`,
      dtStartProp(remH, remM),
      'DURATION:PT15M',
      'RRULE:FREQ=DAILY',
      `SUMMARY:${escapeIcsText('Lunaris & Solis — Calm Reading & Writing Time')}`,
      `DESCRIPTION:${escapeIcsText(`Open your local-first reader & studio: ${targetUrl}`)}`,
      `URL:${targetUrl}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT0M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText('Your book and writing studio are ready whenever you are.')}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  const rawLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lunaris & Solis//Local-First Reminders//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...(tzId ? [`X-WR-TIMEZONE:${tzId}`] : []),
    ...eventLines,
    'END:VCALENDAR',
  ];

  const content = `${rawLines.map(foldIcsLine).join('\r\n')}\r\n`;

  return {
    filename: `${appMode}-daily-reminders.ics`,
    content,
  };
}
