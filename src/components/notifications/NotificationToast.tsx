'use client';

import React, { useEffect, useState } from 'react';
import { BellRing, Clock, Flame, Brain, Sparkles, X } from 'lucide-react';
import { AppNotificationItem } from '@/lib/notifications/notificationEngine';

interface NotificationToastProps {
  item: AppNotificationItem | null;
  onSelect: (item: AppNotificationItem) => void;
  onDismiss: () => void;
  autoDismissMs?: number;
}

function toastIcon(category: AppNotificationItem['category']) {
  switch (category) {
    case 'daily-digest':
      return <Sparkles className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />;
    case 'streak-nudge':
      return <Flame className="w-4 h-4 text-orange-400 shrink-0" aria-hidden="true" />;
    case 'flashcards-due':
      return <Brain className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />;
    case 'timer-complete':
      return <Clock className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />;
    default:
      return <BellRing className="w-4 h-4 text-purple-400 shrink-0" aria-hidden="true" />;
  }
}

/**
 * Live in-app toast banner so scheduled reminders, timer completions, and test alerts
 * are always visible even when OS Do Not Disturb or browser notification blocks are active.
 */
export const NotificationToast: React.FC<NotificationToastProps> = ({
  item,
  onSelect,
  onDismiss,
  autoDismissMs = 9000,
}) => {
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (!item || hovered) return;
    const id = window.setTimeout(onDismiss, autoDismissMs);
    return () => window.clearTimeout(id);
  }, [item, hovered, onDismiss, autoDismissMs]);

  if (!item) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="notification-toast"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="fixed top-4 right-4 z-[60] max-w-sm w-[calc(100vw-2rem)] rounded-2xl bg-[var(--surface-pane)]/95 backdrop-blur-md border border-[var(--accent)]/40 shadow-2xl p-3.5 flex items-start gap-3 text-xs animate-in fade-in slide-in-from-top-2 duration-200"
    >
      <div className="w-8 h-8 rounded-xl bg-[var(--accent)]/15 border border-[var(--accent)]/30 flex items-center justify-center shrink-0 mt-0.5">
        {toastIcon(item.category)}
      </div>

      <button
        type="button"
        onClick={() => {
          onSelect(item);
          onDismiss();
        }}
        className="flex-1 min-w-0 text-left space-y-0.5 group"
      >
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-[var(--text-normal)] group-hover:text-[var(--accent)] truncate">
            {item.title}
          </span>
          {item.badgeLabel && (
            <span className="px-1.5 py-0.2 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] text-[10px] font-medium shrink-0">
              {item.badgeLabel}
            </span>
          )}
        </div>
        <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 leading-relaxed">
          {item.body}
        </p>
      </button>

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="p-1 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] shrink-0"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};
