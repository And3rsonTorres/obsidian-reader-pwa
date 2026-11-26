'use client';

import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';

interface ConfirmDeleteButtonProps {
  onConfirm: () => void;
  ariaLabel?: string;
  label?: string;
  confirmLabel?: string;
  compact?: boolean;
  className?: string;
}

/**
 * Reusable 2-tap inline confirmation delete primitive (touch-safe, zero blocking confirm()).
 * Reused across MarkdownEditor, LeftSidebar notes list, and Solis Draft Archive.
 */
export const ConfirmDeleteButton: React.FC<ConfirmDeleteButtonProps> = ({
  onConfirm,
  ariaLabel = 'Delete item',
  label,
  confirmLabel = 'Delete?',
  compact = false,
  className = '',
}) => {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);

  if (armed) {
    return (
      <span
        className="inline-flex items-center gap-1 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setArmed(false);
            onConfirm();
          }}
          className="touch-target sm:min-w-0 sm:min-h-0 px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold transition-colors"
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setArmed(false);
          }}
          aria-label="Cancel delete"
          className="touch-target sm:min-w-0 sm:min-h-0 p-1 rounded-lg bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)] flex items-center justify-center transition-colors"
        >
          <X className="w-3 h-3" aria-hidden="true" />
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setArmed(true);
      }}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`touch-target sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center gap-1 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-950/35 transition-colors shrink-0 ${
        compact ? 'p-1' : 'px-2 py-1.5 text-xs'
      } ${className}`}
    >
      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
      {label && <span>{label}</span>}
    </button>
  );
};
