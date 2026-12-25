'use client';

import React, { useId, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCheck,
  Trash2,
  Settings,
  Moon,
  Sparkles,
  Flame,
  Brain,
  Clock,
} from 'lucide-react';
import { NotificationPreferences } from '@/types/workspace';
import {
  AppNotificationItem,
  getNotificationDiagnostics,
  getNotificationPermissionState,
  isWithinQuietHours,
  normalizeNotificationPrefs,
  OsPermissionState,
} from '@/lib/notifications/notificationEngine';

interface NotificationBellProps {
  appName: 'Lunaris' | 'Solis';
  items: AppNotificationItem[];
  prefs?: NotificationPreferences;
  onSelectItem: (item: AppNotificationItem) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onEnableOsAlerts: () => Promise<OsPermissionState>;
  onOpenSettings: () => void;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function categoryIcon(category: AppNotificationItem['category']) {
  switch (category) {
    case 'daily-digest':
      return <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />;
    case 'streak-nudge':
      return <Flame className="w-3.5 h-3.5 text-orange-400 shrink-0" aria-hidden="true" />;
    case 'flashcards-due':
      return <Brain className="w-3.5 h-3.5 text-indigo-400 shrink-0" aria-hidden="true" />;
    case 'timer-complete':
      return <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />;
    default:
      return <BellRing className="w-3.5 h-3.5 text-purple-400 shrink-0" aria-hidden="true" />;
  }
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  appName,
  items,
  prefs,
  onSelectItem,
  onMarkAllRead,
  onClearAll,
  onEnableOsAlerts,
  onOpenSettings,
}) => {
  const popoverId = useId();
  const popoverRef = useRef<HTMLDivElement>(null);
  const [osPerm, setOsPerm] = useState<OsPermissionState>(() => getNotificationPermissionState());
  const [enablingOs, setEnablingOs] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  React.useEffect(() => {
    const el = popoverRef.current;
    if (!el) return;
    const onToggle = () => {
      setOsPerm(getNotificationPermissionState());
      setNowTick(Date.now());
    };
    el.addEventListener('toggle', onToggle);
    return () => el.removeEventListener('toggle', onToggle);
  }, []);

  const normalizedPrefs = normalizeNotificationPrefs(prefs);
  const quietNow = isWithinQuietHours(new Date(nowTick), normalizedPrefs);
  const unreadCount = items.filter((item) => !item.read).length;

  const hidePopover = () => {
    const el = popoverRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    try {
      el?.hidePopover?.();
    } catch {
      // Ignore if already hidden
    }
  };

  const handleEnableOsClick = async () => {
    setEnablingOs(true);
    try {
      const next = await onEnableOsAlerts();
      setOsPerm(next);
    } finally {
      setEnablingOs(false);
    }
  };

  return (
    <div className="relative inline-flex items-center">
      {/* Plain button-revealing-popover trigger (no aria-haspopup / role="menu" per viewport-aware-dropdowns) */}
      <button
        type="button"
        popoverTarget={popoverId}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        title="Notifications & gentle reminders"
        data-notification-bell="true"
        className="touch-target sm:min-w-0 sm:min-h-0 relative p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors flex items-center justify-center"
      >
        <Bell className="w-4 h-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            data-notification-badge="true"
            className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold font-mono flex items-center justify-center shadow-sm"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      <div
        id={popoverId}
        ref={popoverRef}
        popover="auto"
        data-notification-popover="true"
        className="mwg-notif-popover text-xs"
      >
        {/* Header */}
        <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <BellRing className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
            <span className="font-bold text-[var(--text-normal)] truncate">
              {appName} Notifications
            </span>
            {quietNow && (
              <span
                className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-faint)] inline-flex items-center gap-1"
                title={`Quiet Hours (${normalizedPrefs.quietStart}–${normalizedPrefs.quietEnd})`}
              >
                <Moon className="w-2.5 h-2.5" aria-hidden="true" />
                <span>Quiet</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                aria-label="Mark all notifications as read"
                title="Mark all read"
                className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                aria-label="Clear all notifications"
                title="Clear inbox"
                className="p-1 rounded-md text-[var(--text-muted)] hover:text-rose-400 hover:bg-[var(--bg-tertiary)] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                hidePopover();
                onOpenSettings();
              }}
              aria-label="Notification settings"
              title="Notification settings"
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
            >
              <Settings className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Live Notification Health Status */}
        {(() => {
          const diag = getNotificationDiagnostics(normalizedPrefs, new Date(nowTick));
          return (
            <div
              data-testid="notification-health-strip"
              className="px-3.5 py-2 bg-[var(--bg-primary)]/70 border-b border-[var(--border-subtle)] text-[10.5px] leading-snug text-[var(--text-muted)] flex items-center gap-2 shrink-0"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  diag.osAlertsActive
                    ? 'bg-emerald-400'
                    : diag.inQuietHours
                      ? 'bg-indigo-400'
                      : 'bg-amber-400'
                }`}
                aria-hidden="true"
              />
              <span>{diag.summary}</span>
            </div>
          );
        })()}

        {/* Opt-in Browser Notification Banner (when permission is 'default' or OS toggle is off) */}
        {normalizedPrefs.enabled && (osPerm === 'default' || (osPerm === 'granted' && !normalizedPrefs.osNotificationsEnabled)) && (
          <div className="px-3.5 py-2.5 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] text-[var(--text-muted)] leading-snug">
              Want OS/PWA alerts for daily quotes &amp; timers?
            </span>
            <button
              type="button"
              disabled={enablingOs}
              onClick={() => void handleEnableOsClick()}
              className="px-2.5 py-1 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white text-[11px] font-semibold shrink-0 transition-opacity disabled:opacity-50"
            >
              {enablingOs ? 'Asking…' : 'Enable'}
            </button>
          </div>
        )}

        {/* Inbox List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/70">
          {items.length > 0 ? (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  hidePopover();
                  onSelectItem(item);
                }}
                className={`w-full text-left px-3.5 py-3 hover:bg-[var(--bg-tertiary)]/70 transition-colors flex items-start gap-2.5 ${
                  item.read ? 'opacity-75' : 'bg-[var(--bg-primary)]/40'
                }`}
              >
                <div className="mt-0.5">{categoryIcon(item.category)}</div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-normal)] leading-snug truncate">
                      {item.title}
                    </span>
                    <span className="text-[10px] font-mono text-[var(--text-faint)] shrink-0">
                      {formatRelativeTime(item.createdAt)}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] leading-relaxed line-clamp-2">
                    {item.body}
                  </p>
                  {item.badgeLabel && (
                    <span className="inline-block text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-faint)]">
                      {item.badgeLabel}
                    </span>
                  )}
                </div>
                {!item.read && (
                  <span
                    className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0 mt-1.5"
                    aria-label="Unread"
                  />
                )}
              </button>
            ))
          ) : (
            <div className="px-4 py-8 text-center space-y-2">
              <Bell className="w-6 h-6 text-[var(--text-faint)] mx-auto opacity-60" aria-hidden="true" />
              <p className="text-xs font-semibold text-[var(--text-normal)]">
                All caught up
              </p>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                Daily highlight digests, streak nudges, flashcards due, and live timer completions will appear here gently.
              </p>
              <button
                type="button"
                onClick={() => {
                  hidePopover();
                  onOpenSettings();
                }}
                className="mt-1 px-3 py-1.5 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] text-[11px] font-medium"
              >
                Configure Reminders &amp; .ics Export
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
