/**
 * Modern Web Platform Polyfill Loader & Temporal Time/Date Awareness Utilities
 *
 * Uses native Temporal, Popover, and Invoker Commands when available and
 * conditionally loads polyfills only in browsers lacking native support.
 */

export type TimeOfDayPhase = 'morning' | 'afternoon' | 'evening' | 'late-night';

export interface TemporalContext {
  timeZone: string;
  todayIso: string; // YYYY-MM-DD (Temporal.PlainDate)
  weekdayName: string; // e.g., "Saturday"
  weekdayIndex: number; // 1 (Mon) .. 7 (Sun)
  dayOfMonth: number;
  monthName: string;
  year: number;
  hour: number;
  minute: number;
  formattedDate: string; // e.g., "Sat, Nov 21, 2026"
  formattedTime: string; // e.g., "12:25 PM"
  phase: TimeOfDayPhase;
  greeting: string;
  isWeekend: boolean;
  isWeeklyRitualDay: boolean; // Sunday or overdue >= 7 days
  nextWeeklyRitualLabel: string;
  nextWeeklyRitualZdtIso: string;
  timeUntilResetLabel: string;
}

let polyfillsInitialized = false;
let polyfillPromise: Promise<void> | null = null;

/**
 * Conditionally loads Temporal, Popover, and Invoker Commands polyfills
 * strictly when native browser support is absent.
 */
export function ensureModernWebPolyfills(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (polyfillsInitialized) return Promise.resolve();
  if (polyfillPromise) return polyfillPromise;

  polyfillPromise = (async () => {
    const tasks: Promise<unknown>[] = [];

    // 1. Temporal API polyfill (only when missing)
    if (typeof (globalThis as Record<string, unknown>).Temporal === 'undefined') {
      tasks.push(
        import('temporal-polyfill')
          .then((mod) => {
            (globalThis as Record<string, unknown>).Temporal = mod.Temporal;
            if (typeof (Date.prototype as unknown as Record<string, unknown>).toTemporalInstant !== 'function') {
              (Date.prototype as unknown as Record<string, unknown>).toTemporalInstant = mod.toTemporalInstant;
            }
          })
          .catch((err) => console.warn('Temporal polyfill failed to load:', err))
      );
    }

    // 2. Popover API polyfill (MANDATORY feature detect on HTMLElement.prototype)
    if (typeof HTMLElement !== 'undefined' && !Object.hasOwn(HTMLElement.prototype, 'popover')) {
      tasks.push(
        import('@oddbird/popover-polyfill').catch((err) =>
          console.warn('Popover polyfill failed to load:', err)
        )
      );
    }

    // 3. Invoker Commands polyfill (MANDATORY feature detect on HTMLButtonElement.prototype)
    if (typeof HTMLButtonElement !== 'undefined' && !('commandForElement' in HTMLButtonElement.prototype)) {
      tasks.push(
        import('invokers-polyfill').catch((err) =>
          console.warn('Invokers polyfill failed to load:', err)
        )
      );
    }

    // 4. HTML <input type="checkbox" switch> polyfill (MANDATORY feature detect on HTMLInputElement.prototype).
    // Loaded as a native same-origin ES module so `import.meta.resolve('./input-switch-polyfill.css')`
    // resolves cleanly in Chrome/Edge/Firefox without bundler rewriting and under strict CSP (`script-src 'self'`).
    if (
      typeof HTMLInputElement !== 'undefined' &&
      !('switch' in HTMLInputElement.prototype) &&
      typeof document !== 'undefined' &&
      !document.querySelector('script[data-input-switch-polyfill="true"]')
    ) {
      tasks.push(
        new Promise<void>((resolve) => {
          const script = document.createElement('script');
          script.type = 'module';
          script.src = '/vendor/input-switch-polyfill/input-switch-polyfill.js';
          script.dataset.inputSwitchPolyfill = 'true';
          script.onload = () => resolve();
          script.onerror = (err) => {
            console.warn('Input switch polyfill failed to load:', err);
            resolve();
          };
          document.head.appendChild(script);
        })
      );
    }

    await Promise.allSettled(tasks);
    polyfillsInitialized = true;
  })();

  return polyfillPromise;
}

/**
 * Helper to access Temporal safely (native or polyfilled)
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getTemporal(): any | null {
  return (globalThis as Record<string, unknown>).Temporal || null;
}

/**
 * Yields back to the browser main thread using `scheduler.yield()` when available,
 * falling back to a macrotask `setTimeout(..., 0)` so long loops never degrade INP.
 */
export async function yieldToMain(): Promise<void> {
  if (typeof window !== 'undefined') {
    const sched = (window as unknown as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    if (sched && typeof sched.yield === 'function') {
      await sched.yield();
      return;
    }
  }
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

export function getUserTimeZone(): string {
  try {
    const T = getTemporal();
    if (T?.Now?.timeZoneId) {
      return T.Now.timeZoneId();
    }
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * Returns a deterministic initial TemporalContext placeholder for Next.js SSR / Cache Components
 * prerender so `new Date()` / `Temporal.Now` is only evaluated inside client `useEffect`.
 */
export function createInitialTemporalContext(): TemporalContext {
  return {
    timeZone: 'Local',
    todayIso: '',
    weekdayName: 'Today',
    weekdayIndex: 1,
    dayOfMonth: 1,
    monthName: '',
    year: 0,
    hour: 9,
    minute: 0,
    formattedDate: 'Loading date...',
    formattedTime: '--:--',
    phase: 'morning',
    greeting: 'Writing Studio',
    isWeekend: false,
    isWeeklyRitualDay: false,
    nextWeeklyRitualLabel: 'Scheduled Sunday',
    nextWeeklyRitualZdtIso: '',
    timeUntilResetLabel: '--',
  };
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in the user's local IANA time zone
 * using Temporal.PlainDate so dates never drift across UTC midnight boundaries.
 */
export function getLocalTodayIso(timeZone?: string): string {
  if (typeof window === 'undefined') {
    return '';
  }
  const tz = timeZone || getUserTimeZone();
  const T = getTemporal();
  if (T?.Now?.plainDateISO) {
    return T.Now.plainDateISO(tz).toString();
  }
  // Safe local calendar extraction fallback before async polyfill resolves
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const ISO_PLAIN_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Adds or subtracts calendar days from a YYYY-MM-DD PlainDate string without UTC drift.
 */
export function shiftPlainDate(isoDate: string, deltaDays: number): string {
  if (!isoDate || !ISO_PLAIN_DATE_RE.test(isoDate)) {
    return '';
  }
  const T = getTemporal();
  if (T?.PlainDate) {
    try {
      const pd = T.PlainDate.from(isoDate);
      return (deltaDays >= 0 ? pd.add({ days: deltaDays }) : pd.subtract({ days: Math.abs(deltaDays) })).toString();
    } catch {
      // Fall through to safe local calendar arithmetic
    }
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/**
 * Computes exact signed calendar days between two YYYY-MM-DD PlainDate strings.
 */
export function daysBetweenPlainDates(startIso: string, endIso: string): number {
  if (!startIso || !endIso || !ISO_PLAIN_DATE_RE.test(startIso) || !ISO_PLAIN_DATE_RE.test(endIso)) {
    return 0;
  }
  const T = getTemporal();
  if (T?.PlainDate) {
    try {
      const a = T.PlainDate.from(startIso);
      const b = T.PlainDate.from(endIso);
      return a.until(b, { largestUnit: 'day' }).days;
    } catch {
      // Fall through to safe UTC midnight arithmetic
    }
  }
  const [y1, m1, d1] = startIso.split('-').map(Number);
  const [y2, m2, d2] = endIso.split('-').map(Number);
  const utc1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const utc2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((utc2 - utc1) / 86400000);
}

/**
 * Formats seconds or minutes as a localized human-readable duration via
 * Temporal.Duration + Intl.DurationFormat.
 */
export function formatLocalizedDuration(totalSeconds: number, style: 'short' | 'long' | 'narrow' = 'short'): string {
  const safeSec = Math.max(0, Math.round(totalSeconds));
  const T = getTemporal();
  if (T?.Duration) {
    try {
      const dur = T.Duration.from({ seconds: safeSec }).round({
        largestUnit: safeSec >= 3600 ? 'hour' : 'minute',
        smallestUnit: safeSec >= 60 ? 'minute' : 'second',
      });
      if (typeof dur.toLocaleString === 'function') {
        return dur.toLocaleString(undefined, { style });
      }
    } catch {
      // fall through
    }
  }
  const IntlAny = Intl as unknown as {
    DurationFormat?: new (
      locale?: string,
      opts?: { style: string }
    ) => { format: (d: { hours?: number; minutes?: number; seconds?: number }) => string };
  };
  const hours = Math.floor(safeSec / 3600);
  const minutes = Math.floor((safeSec % 3600) / 60);
  const seconds = safeSec % 60;
  if (IntlAny.DurationFormat) {
    try {
      const df = new IntlAny.DurationFormat(undefined, { style });
      if (hours > 0) return df.format({ hours, minutes });
      if (minutes > 0) return df.format({ minutes });
      return df.format({ seconds });
    } catch {
      // fall through
    }
  }
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${seconds}s`;
}

/**
 * Formats an epoch timestamp or ZonedDateTime in the user's locale without manual padding.
 */
export function formatLocalTimeFromEpoch(epochMs: number, timeZone?: string): string {
  if (!Number.isFinite(epochMs)) return '--:--';
  const tz = timeZone || getUserTimeZone();
  const T = getTemporal();
  if (T?.Instant) {
    try {
      const zdt = T.Instant.fromEpochMilliseconds(Math.trunc(epochMs)).toZonedDateTimeISO(tz);
      return zdt.toLocaleString(undefined, { hour: 'numeric', minute: '2-digit' });
    } catch {
      // Fall through to Date formatting
    }
  }
  return new Date(epochMs).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: tz,
  });
}

/**
 * Formats a YYYY-MM-DD PlainDate for user display without UTC drift.
 */
export function formatPlainDateDisplay(
  isoDate: string,
  options: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }
): string {
  if (!isoDate || !ISO_PLAIN_DATE_RE.test(isoDate)) {
    return '';
  }
  const T = getTemporal();
  if (T?.PlainDate) {
    try {
      return T.PlainDate.from(isoDate).toLocaleString(undefined, options);
    } catch {
      // Fall through to safe local Date formatting
    }
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(undefined, options);
}

/**
 * Computes full live time/date awareness context for Writing Studio,
 * Habit Meter, Daily Quest reset countdown, and DST-safe Sunday Weekly Assessment scheduling.
 */
export function getTemporalContext(lastWeeklyAssessmentDate?: string): TemporalContext {
  if (typeof window === 'undefined') {
    return createInitialTemporalContext();
  }
  const timeZone = getUserTimeZone();
  const T = getTemporal();

  if (T?.Now?.zonedDateTimeISO) {
    try {
      const nowZdt = T.Now.zonedDateTimeISO(timeZone);
      const todayPd = nowZdt.toPlainDate();
      const todayIso = todayPd.toString();
      const hour: number = nowZdt.hour;
      const minute: number = nowZdt.minute;
      const weekdayIndex: number = todayPd.dayOfWeek; // 1 = Mon ... 7 = Sun

      const phase: TimeOfDayPhase =
        hour >= 5 && hour < 12
          ? 'morning'
          : hour >= 12 && hour < 17
          ? 'afternoon'
          : hour >= 17 && hour < 22
          ? 'evening'
          : 'late-night';

      const greeting =
        phase === 'morning'
          ? 'Morning Writing Desk'
          : phase === 'afternoon'
          ? 'Afternoon Focus Session'
          : phase === 'evening'
          ? 'Evening Reflection Studio'
          : 'Late-Night Quiet Drafts';

      // DST-safe countdown until tomorrow 00:00 in the user's IANA time zone
      const nextMidnight = todayPd.add({ days: 1 }).toZonedDateTime({
        timeZone,
        plainTime: T.PlainTime.from('00:00'),
      });
      const untilMidnight = nowZdt.until(nextMidnight, { largestUnit: 'hour', smallestUnit: 'minute' });
      const timeUntilResetLabel =
        typeof untilMidnight.toLocaleString === 'function'
          ? untilMidnight.toLocaleString(undefined, { style: 'short' })
          : `${untilMidnight.hours}h ${untilMidnight.minutes}m`;

      // Next Sunday 09:00 in user's IANA time zone (DST-safe via compatible disambiguation)
      const daysToSunday = weekdayIndex === 7 ? 0 : 7 - weekdayIndex;
      let nextSundayPd = todayPd.add({ days: daysToSunday });
      let nextSundayZdt = nextSundayPd.toZonedDateTime({
        timeZone,
        plainTime: T.PlainTime.from('09:00'),
      });
      if (T.ZonedDateTime.compare(nextSundayZdt, nowZdt) <= 0) {
        nextSundayPd = nextSundayPd.add({ days: 7 });
        nextSundayZdt = nextSundayPd.toZonedDateTime({
          timeZone,
          plainTime: T.PlainTime.from('09:00'),
        });
      }

      const untilWeekly = nowZdt.until(nextSundayZdt, { largestUnit: 'day', smallestUnit: 'hour' });
      const nextWeeklyRitualLabel =
        typeof untilWeekly.toLocaleString === 'function'
          ? `In ${untilWeekly.toLocaleString(undefined, { style: 'short' })}`
          : `In ${untilWeekly.days}d ${untilWeekly.hours}h`;

      const daysSinceLastWeekly = lastWeeklyAssessmentDate
        ? daysBetweenPlainDates(lastWeeklyAssessmentDate, todayIso)
        : 99;
      const isWeeklyRitualDay = weekdayIndex === 7 || daysSinceLastWeekly >= 7;

      return {
        timeZone,
        todayIso,
        weekdayName: todayPd.toLocaleString(undefined, { weekday: 'long' }),
        weekdayIndex,
        dayOfMonth: todayPd.day,
        monthName: todayPd.toLocaleString(undefined, { month: 'long' }),
        year: todayPd.year,
        hour,
        minute,
        formattedDate: todayPd.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
        formattedTime: nowZdt.toLocaleString(undefined, { hour: 'numeric', minute: '2-digit' }),
        phase,
        greeting,
        isWeekend: weekdayIndex === 6 || weekdayIndex === 7,
        isWeeklyRitualDay,
        nextWeeklyRitualLabel,
        nextWeeklyRitualZdtIso: nextSundayZdt.toString(),
        timeUntilResetLabel,
      };
    } catch (err) {
      console.warn('Temporal context fallback:', err);
    }
  }

  // Initial synchronous fallback (while temporal-polyfill initializes on unsupported browsers)
  const now = new Date();
  const hour = now.getHours();
  const minute = now.getMinutes();
  const jsDay = now.getDay(); // 0 = Sun
  const weekdayIndex = jsDay === 0 ? 7 : jsDay;
  const todayIso = getLocalTodayIso(timeZone);
  const phase: TimeOfDayPhase =
    hour >= 5 && hour < 12
      ? 'morning'
      : hour >= 12 && hour < 17
      ? 'afternoon'
      : hour >= 17 && hour < 22
      ? 'evening'
      : 'late-night';

  const greeting =
    phase === 'morning'
      ? 'Morning Writing Desk'
      : phase === 'afternoon'
      ? 'Afternoon Focus Session'
      : phase === 'evening'
      ? 'Evening Reflection Studio'
      : 'Late-Night Quiet Drafts';

  const minsLeftToday = Math.max(1, 24 * 60 - (hour * 60 + minute));
  const hrsLeft = Math.floor(minsLeftToday / 60);
  const remMins = minsLeftToday % 60;
  const daysToSunday = weekdayIndex === 7 ? 7 : 7 - weekdayIndex;
  const daysSinceLastWeekly = lastWeeklyAssessmentDate
    ? daysBetweenPlainDates(lastWeeklyAssessmentDate, todayIso)
    : 99;

  return {
    timeZone,
    todayIso,
    weekdayName: now.toLocaleDateString(undefined, { weekday: 'long' }),
    weekdayIndex,
    dayOfMonth: now.getDate(),
    monthName: now.toLocaleDateString(undefined, { month: 'long' }),
    year: now.getFullYear(),
    hour,
    minute,
    formattedDate: now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
    formattedTime: now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
    phase,
    greeting,
    isWeekend: weekdayIndex === 6 || weekdayIndex === 7,
    isWeeklyRitualDay: weekdayIndex === 7 || daysSinceLastWeekly >= 7,
    nextWeeklyRitualLabel: `In ${daysToSunday}d`,
    nextWeeklyRitualZdtIso: '',
    timeUntilResetLabel: `${hrsLeft}h ${remMins}m`,
  };
}

/**
 * Generates an array of the last N PlainDate ISO keys ending today in local time zone.
 */
export function getLastNDaysPlainDates(count: number, timeZone?: string): Array<{
  dateKey: string;
  weekdayNarrow: string;
  displayLabel: string;
  isToday: boolean;
}> {
  const todayIso = getLocalTodayIso(timeZone);
  if (!todayIso) {
    return [];
  }
  const result = [];
  for (let i = count - 1; i >= 0; i--) {
    const dateKey = shiftPlainDate(todayIso, -i);
    if (!dateKey) continue;
    result.push({
      dateKey,
      weekdayNarrow: formatPlainDateDisplay(dateKey, { weekday: 'narrow' }),
      displayLabel: formatPlainDateDisplay(dateKey, { weekday: 'short', month: 'short', day: 'numeric' }),
      isToday: i === 0,
    });
  }
  return result;
}
