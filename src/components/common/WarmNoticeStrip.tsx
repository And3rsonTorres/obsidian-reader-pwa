'use client';

import React from 'react';
import { X } from 'lucide-react';

export type WarmTone = 'amber' | 'emerald' | 'purple' | 'neutral';

export interface StripAction {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
  solid?: boolean;
}

interface WarmNoticeStripProps {
  tone?: WarmTone;
  variant?: 'bar' | 'pill';
  icon?: React.ReactNode;
  children: React.ReactNode;
  action?: StripAction;
  secondaryAction?: StripAction;
  onDismiss?: () => void;
  dismissLabel?: string;
  live?: boolean;
  className?: string;
}

const TONE_BOX: Record<WarmTone, string> = {
  amber: 'bg-amber-950/40 border-amber-700/40',
  emerald: 'bg-emerald-950/35 border-emerald-700/40',
  purple: 'bg-purple-950/35 border-purple-700/40',
  neutral: 'bg-[var(--bg-secondary)] border-[var(--border-subtle)]',
};

const TONE_SOLID_BTN: Record<WarmTone, string> = {
  amber: 'bg-amber-600 hover:bg-amber-500 text-white',
  emerald: 'bg-emerald-600 hover:bg-emerald-500 text-white',
  purple: 'bg-purple-600 hover:bg-purple-500 text-white',
  neutral: 'bg-[var(--accent)] hover:opacity-95 text-white',
};

const ACTION_BASE =
  'touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors shrink-0';

const SUBTLE_BTN =
  'bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-normal)]';

export const WarmNoticeStrip: React.FC<WarmNoticeStripProps> = ({
  tone = 'amber',
  variant = 'pill',
  icon,
  children,
  action,
  secondaryAction,
  onDismiss,
  dismissLabel = 'Dismiss notice',
  live = false,
  className = '',
}) => {
  const shape =
    variant === 'bar'
      ? 'border-b px-3 sm:px-4 py-1.5 shrink-0 z-10'
      : 'rounded-xl border px-3 py-2';

  const renderBtn = (a: StripAction) => (
    <button
      type="button"
      onClick={a.onClick}
      className={`${ACTION_BASE} ${a.solid ? TONE_SOLID_BTN[tone] : SUBTLE_BTN}`}
    >
      <span>{a.label}</span>
      {a.icon}
    </button>
  );

  return (
    <div
      role={live ? 'status' : undefined}
      aria-live={live ? 'polite' : undefined}
      className={`lunaris-warm-card flex items-center justify-between gap-2 text-xs ${shape} ${TONE_BOX[tone]} ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {icon && <span className="shrink-0" aria-hidden="true">{icon}</span>}
        <div className="min-w-0 text-[var(--text-normal)] leading-snug">{children}</div>
      </div>

      {(action || secondaryAction || onDismiss) && (
        <div className="flex items-center gap-1.5 shrink-0">
          {action && renderBtn(action)}
          {secondaryAction && renderBtn(secondaryAction)}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={dismissLabel}
              className="touch-target sm:min-w-0 sm:min-h-0 p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] flex items-center justify-center transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
