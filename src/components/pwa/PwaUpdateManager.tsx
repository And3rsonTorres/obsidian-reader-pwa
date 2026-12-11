'use client';

import React, { useEffect, useRef, useState, useCallback, useId } from 'react';
import { RefreshCw, Sparkles, X, Check } from 'lucide-react';
import {
  APP_CHANGELOG,
  CURRENT_APP_VERSION,
  CURRENT_SW_CACHE,
  LAST_SEEN_VERSION_KEY,
} from '@/lib/pwa/changelog';

interface PwaUpdateManagerProps {
  appName: 'Lunaris' | 'Solis';
  isChangelogOpen: boolean;
  onOpenChangelog: () => void;
  onCloseChangelog: () => void;
}

function announceNotification(message: string, fallbackEl: HTMLDivElement | null) {
  if (typeof document !== 'undefined' && 'ariaNotify' in document) {
    try {
      (document as Document & { ariaNotify: (text: string) => void }).ariaNotify(message);
      return;
    } catch {
      // Fall through to live region
    }
  }
  if (fallbackEl) {
    fallbackEl.textContent = '';
    requestAnimationFrame(() => {
      fallbackEl.textContent = message;
    });
  }
}

export const PwaUpdateManager: React.FC<PwaUpdateManagerProps> = ({
  appName,
  isChangelogOpen,
  onOpenChangelog,
  onCloseChangelog,
}) => {
  const toastId = useId();
  const toastRef = useRef<HTMLDivElement>(null);
  const liveRegionRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const isReloadingRef = useRef(false);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onOpenRef = useRef(onOpenChangelog);
  const onCloseRef = useRef(onCloseChangelog);

  useEffect(() => {
    onOpenRef.current = onOpenChangelog;
    onCloseRef.current = onCloseChangelog;
  }, [onOpenChangelog, onCloseChangelog]);

  const [updateReady, setUpdateReady] = useState(false);
  const [isApplying, setIsApplying] = useState(false);

  const markVersionSeen = useCallback(() => {
    try {
      window.localStorage.setItem(LAST_SEEN_VERSION_KEY, CURRENT_APP_VERSION);
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  // Show What's New dialog automatically once for returning users upgrading from an older version
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const seen = window.localStorage.getItem(LAST_SEEN_VERSION_KEY);
      if (!seen) {
        window.localStorage.setItem(LAST_SEEN_VERSION_KEY, CURRENT_APP_VERSION);
      } else if (seen !== CURRENT_APP_VERSION) {
        const timer = window.setTimeout(() => {
          onOpenRef.current();
        }, 450);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Controlled Service Worker update lifecycle (never reloads mid-reading without user tap)
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (!window.location.protocol.startsWith('http')) return;

    let active = true;
    let registrationRef: ServiceWorkerRegistration | null = null;
    let lastCheckMs = Date.now();

    const surfaceWaitingWorker = (worker: ServiceWorker) => {
      if (!active) return;
      waitingWorkerRef.current = worker;
      setUpdateReady(true);
    };

    const bindRegistration = (reg: ServiceWorkerRegistration) => {
      registrationRef = reg;
      if (reg.waiting && navigator.serviceWorker.controller) {
        surfaceWaitingWorker(reg.waiting);
      }
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            surfaceWaitingWorker(installing);
          }
        });
      });
    };

    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (reg && active) bindRegistration(reg);
      })
      .catch(() => {});

    const handleControllerChange = () => {
      if (isReloadingRef.current) return;
      isReloadingRef.current = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    // Gently check for deployed updates when user switches back to the PWA (at most every 30 min)
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible' || !registrationRef) return;
      const now = Date.now();
      if (now - lastCheckMs < 30 * 60 * 1000) return;
      lastCheckMs = now;
      registrationRef.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Open or hide manual top-layer popover toast (suppressed while a modal <dialog> is open)
  useEffect(() => {
    const el = toastRef.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null;
    if (!el) return;
    const hasOpenModal = isChangelogOpen || Boolean(document.querySelector('dialog[open]'));
    if (updateReady && !hasOpenModal) {
      try {
        if (!el.matches(':popover-open')) {
          previousFocusRef.current = document.activeElement as HTMLElement | null;
          el.showPopover?.();
          announceNotification(
            `Update ready for ${appName}. Refresh whenever you reach a good stopping point. Actions available.`,
            liveRegionRef.current
          );
        }
      } catch {
        // Ignore if popover already open or polyfill still initializing
      }
    } else {
      try {
        if (el.matches(':popover-open')) {
          el.hidePopover?.();
        }
      } catch {
        // Ignore
      }
    }
  }, [updateReady, isChangelogOpen, appName]);

  // Native modal <dialog> lifecycle + closedby="any" pointer fallback for What's New
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isChangelogOpen) {
      markVersionSeen();
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }

    const handleClose = () => {
      dialog.returnValue = '';
      markVersionSeen();
      onCloseRef.current();
    };
    dialog.addEventListener('close', handleClose);

    const supportsClosedBy = typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    if (!supportsClosedBy) {
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      }
    };
  }, [isChangelogOpen, markVersionSeen]);

  const handleApplyUpdate = () => {
    const waiting = waitingWorkerRef.current;
    setIsApplying(true);
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
      // Fallback reload if controllerchange does not fire quickly
      window.setTimeout(() => {
        if (!isReloadingRef.current) {
          isReloadingRef.current = true;
          window.location.reload();
        }
      }, 2500);
    } else {
      window.location.reload();
    }
  };

  const handleDismissToast = () => {
    const toastEl = toastRef.current;
    const wasFocusedInside = Boolean(toastEl && toastEl.contains(document.activeElement));
    setUpdateReady(false);
    if (wasFocusedInside && previousFocusRef.current?.isConnected) {
      previousFocusRef.current.focus();
    }
  };

  const badgeClass = (badge: 'New' | 'Security' | 'Improved') => {
    if (badge === 'Security') return 'bg-emerald-950/70 text-emerald-300 border-emerald-700/50';
    if (badge === 'New') return 'bg-purple-950/70 text-purple-300 border-purple-700/50';
    return 'bg-amber-950/70 text-amber-300 border-amber-700/50';
  };

  return (
    <>
      {/* Accessible fallback live region for browsers lacking document.ariaNotify() */}
      <p className="sr-only">Application notifications</p>
      <div ref={liveRegionRef} aria-live="polite" className="sr-only" />

      {/* Consistent notification region containing manual top-layer update popover */}
      <div role="region" aria-label="Notifications">
        <div
          id={toastId}
          ref={toastRef}
          popover="manual"
          data-pwa-update-toast="true"
          className="mwg-toast items-center justify-between gap-3 px-4 py-3 text-xs"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-[var(--text-normal)] leading-snug">
                Update ready for {appName}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                Refresh whenever you reach a good stopping point.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleApplyUpdate}
              disabled={isApplying}
              className="touch-target sm:min-h-0 px-2.5 py-1.5 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white font-semibold flex items-center gap-1 transition-opacity disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${isApplying ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{isApplying ? 'Updating…' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              popoverTarget={toastId}
              popoverTargetAction="hide"
              onClick={handleDismissToast}
              aria-label="Dismiss update notification"
              className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Native <dialog> "What's New" release notes modal */}
      <dialog
        ref={dialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby="whats-new-title"
        data-whats-new-dialog="true"
        className="mwg-dialog w-full max-w-lg rounded-2xl"
      >
        <div className="bg-[var(--bg-secondary)] border border-[var(--border-focus)] rounded-2xl overflow-hidden shadow-2xl text-[var(--text-normal)] flex flex-col max-h-[82dvh]">
          <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] flex items-start justify-between gap-3 shrink-0">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-purple-950/60 text-purple-300 border border-purple-700/40">
                <Sparkles className="w-3 h-3 text-amber-400" aria-hidden="true" />
                <span>v{CURRENT_APP_VERSION} · {CURRENT_SW_CACHE}</span>
              </div>
              <h1 id="whats-new-title" className="text-base sm:text-lg font-bold leading-snug">
                What&rsquo;s New in {appName} v{CURRENT_APP_VERSION}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close('close')}
              aria-label="Close What’s New"
              data-close-whats-new="true"
              className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] shrink-0 transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-5 flex-1">
            {APP_CHANGELOG.map((release) => (
              <section key={release.version} className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-normal)]">
                    v{release.version} — {release.headline}
                  </h2>
                  <span className="text-[10px] font-mono text-[var(--text-faint)] shrink-0">
                    {release.date}
                  </span>
                </div>
                <ul className="space-y-2.5">
                  {release.highlights.map((item) => (
                    <li
                      key={item.title}
                      className="p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-1"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border ${badgeClass(item.badge)}`}
                        >
                          {item.badge}
                        </span>
                        <span className="text-xs font-semibold text-[var(--text-normal)]">
                          {item.title}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                        {item.detail}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-primary)] flex items-center justify-end shrink-0">
            <button
              type="button"
              autoFocus
              onClick={() => dialogRef.current?.close('done')}
              className="touch-target sm:min-h-0 px-4 py-2 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white text-xs font-semibold flex items-center gap-1.5 transition-opacity"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Got it</span>
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
};
