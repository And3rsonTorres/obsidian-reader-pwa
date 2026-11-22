'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

export type OverflowMenuItem =
  | {
      type: 'separator';
      id: string;
    }
  | {
      type: 'item';
      id: string;
      label: string;
      icon?: React.ReactNode;
      hint?: string;
      badge?: string;
      danger?: boolean;
      accent?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    };

interface OverflowMenuProps {
  label?: string;
  items: OverflowMenuItem[];
  statusDot?: 'synced' | 'none';
  buttonClassName?: string;
}

/**
 * Accessible native Popover + Invoker Commands + focusgroup="menu nomemory" overflow menu.
 * Follows modern-web-guidance `menu` and `declarative-dialog-popover-control`:
 * - Uses `commandfor` + `command="toggle-popover"` (never combined with `popovertarget`).
 * - Places `[popover="auto"]` immediately after trigger (no implicit aria-details).
 * - Nests `focusgroup="menu nomemory"` inside the popover (never on `[popover]` itself).
 * - Falls back cleanly for browsers without CSS Anchor Positioning or native focusgroup.
 */
export const OverflowMenu: React.FC<OverflowMenuProps> = ({
  label = 'More actions',
  items,
  statusDot = 'none',
  buttonClassName = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const triggerId = `overflow-trigger-${uid}`;
  const menuId = `overflow-menu-${uid}`;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const groupRef = useRef<HTMLDivElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const enterOnOpenRef = useRef(false);
  const pointerActionRef = useRef(false);

  // Sync native toggle event, fallback anchor positioning, focus entry, and focusgroup fallback
  useEffect(() => {
    const popover = popoverRef.current;
    const trigger = triggerRef.current;
    const group = groupRef.current;
    if (!popover || !trigger || !group) return;

    const getEnabledItems = () =>
      Array.from(group.querySelectorAll<HTMLButtonElement>('button[data-menu-item="true"]')).filter(
        (btn) => !btn.disabled && btn.getAttribute('aria-disabled') !== 'true'
      );

    // Fallback for browsers without native focusgroup support
    const hasNativeFocusGroup = 'focusGroup' in HTMLElement.prototype;
    const handleFallbackKeyDown = (event: KeyboardEvent) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const enabled = getEnabledItems();
      if (enabled.length === 0) return;
      const current = enabled.indexOf(document.activeElement as HTMLButtonElement);
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
          ? enabled.length - 1
          : current < 0
          ? 0
          : (current + (event.key === 'ArrowUp' ? -1 : 1) + enabled.length) % enabled.length;
      event.preventDefault();
      event.stopImmediatePropagation();
      enabled[next].focus({ preventScroll: true });
    };

    if (!hasNativeFocusGroup) {
      group.setAttribute('role', 'menu');
      group.querySelectorAll<HTMLButtonElement>('button[data-menu-item="true"]').forEach((btn) => {
        if (!btn.hasAttribute('role')) btn.setAttribute('role', 'menuitem');
      });
      group.addEventListener('keydown', handleFallbackKeyDown, true);
    }

    const positionFallbackIfNeeded = () => {
      if (typeof CSS !== 'undefined' && CSS.supports('position-area', 'block-end')) {
        return;
      }
      const tr = trigger.getBoundingClientRect();
      const pr = popover.getBoundingClientRect();
      const margin = 8;
      let top = tr.bottom + 6;
      if (top + pr.height > window.innerHeight - margin) {
        top = Math.max(margin, tr.top - pr.height - 6);
      }
      let left = tr.right - pr.width;
      left = Math.max(margin, Math.min(left, window.innerWidth - pr.width - margin));
      popover.style.top = `${Math.round(top)}px`;
      popover.style.left = `${Math.round(left)}px`;
    };

    const handleToggle = (ev: Event) => {
      const toggleEv = ev as Event & { newState?: string };
      const nowOpen =
        toggleEv.newState === 'open' ||
        popover.matches(':popover-open') ||
        popover.classList.contains(':popover-open');
      setIsOpen(nowOpen);
      trigger.setAttribute('aria-expanded', nowOpen ? 'true' : 'false');

      if (nowOpen) {
        positionFallbackIfNeeded();
        if (enterOnOpenRef.current) {
          enterOnOpenRef.current = false;
          const first = getEnabledItems()[0];
          first?.focus({ preventScroll: true });
        }
      }
    };

    const handlePopoverKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        trigger.focus();
        try {
          popover.hidePopover();
        } catch {
          // Ignore if already closed
        }
      } else if (event.key === 'Tab') {
        try {
          popover.hidePopover();
        } catch {
          // Ignore
        }
      }
    };

    popover.addEventListener('toggle', handleToggle);
    popover.addEventListener('keydown', handlePopoverKeyDown);

    return () => {
      popover.removeEventListener('toggle', handleToggle);
      popover.removeEventListener('keydown', handlePopoverKeyDown);
      if (!hasNativeFocusGroup) {
        group.removeEventListener('keydown', handleFallbackKeyDown, true);
      }
    };
  }, [items]);

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      enterOnOpenRef.current = true;
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      enterOnOpenRef.current = true;
      const popover = popoverRef.current;
      if (popover && !isOpen) {
        triggerRef.current?.click();
      } else if (groupRef.current) {
        const first = groupRef.current.querySelector<HTMLButtonElement>(
          'button[data-menu-item="true"]:not([disabled])'
        );
        first?.focus({ preventScroll: true });
      }
    }
  };

  const handleItemClick = (
    event: React.MouseEvent<HTMLButtonElement>,
    onSelect: () => void
  ) => {
    const fromPointer = event.detail !== 0 || pointerActionRef.current;
    pointerActionRef.current = false;
    const popover = popoverRef.current;
    const trigger = triggerRef.current;

    if (trigger) {
      if (fromPointer) {
        try {
          (trigger as HTMLElement & { focus: (opts?: { focusVisible?: boolean }) => void }).focus({
            focusVisible: false,
          });
        } catch {
          trigger.focus();
        }
      } else {
        trigger.focus();
      }
    }
    try {
      popover?.hidePopover();
    } catch {
      // Ignore if already closed
    }
    onSelect();
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={label}
        title={label}
        onPointerDown={() => {
          pointerActionRef.current = true;
        }}
        onKeyDown={handleTriggerKeyDown}
        {...({ commandfor: menuId, command: 'toggle-popover' } as Record<string, string>)}
        className={`relative flex items-center justify-center p-1.5 rounded-lg border transition-colors ${
          isOpen
            ? 'bg-[var(--bg-tertiary)] border-[var(--border-focus)] text-[var(--text-normal)]'
            : 'bg-transparent border-transparent text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
        } ${buttonClassName}`}
      >
        <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
        {statusDot === 'synced' && (
          <span
            className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400 ring-1 ring-[var(--bg-secondary)]"
            aria-hidden="true"
          />
        )}
      </button>

      {/* Immediately after trigger so browsers add no implicit aria-details */}
      <div
        ref={popoverRef}
        id={menuId}
        {...({ popover: 'auto' } as Record<string, string>)}
        className="overflow-menu-popover"
      >
        <div
          ref={groupRef}
          {...({ focusgroup: 'menu nomemory' } as Record<string, string>)}
          aria-labelledby={triggerId}
          className="overflow-menu-list"
        >
          {items.map((item) => {
            if (item.type === 'separator') {
              return <hr key={item.id} className="overflow-menu-sep" />;
            }
            return (
              <button
                key={item.id}
                type="button"
                data-menu-item="true"
                disabled={item.disabled}
                onPointerDown={() => {
                  pointerActionRef.current = true;
                }}
                onClick={(e) => handleItemClick(e, item.onSelect)}
                className={`overflow-menu-item ${
                  item.danger
                    ? 'text-rose-400 hover:bg-rose-950/40'
                    : item.accent
                    ? 'text-emerald-400 hover:bg-emerald-950/40'
                    : 'text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
                }`}
              >
                <span className="overflow-menu-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="flex-1 text-left truncate">{item.label}</span>
                {item.badge && (
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-emerald-950/60 text-emerald-300 border border-emerald-700/40">
                    {item.badge}
                  </span>
                )}
                {item.hint && (
                  <span className="hint text-[10px] font-mono text-[var(--text-faint)]" aria-hidden="true">
                    {item.hint}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
};
