'use client';

import React, { useState, useEffect } from 'react';
import { 
  X, 
  Palette, 
  Trash2, 
  Download, 
  Check, 
  Database,
  Lock,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  Smartphone,
  KeyRound,
  Sparkles,
  Heart,
  ExternalLink,
  Code2,
  Scale,
  Shield,
  Tag,
  Bell,
  Calendar
} from 'lucide-react';
import { NotificationPreferences, WorkspaceSettings } from '@/types/workspace';
import { isManagedTursoUrl } from '@/lib/turso/tursoClient';
import { checkServerGeminiAvailable } from '@/lib/ai/geminiClient';
import { LunarisLogo, SolisLogo } from '@/components/common/BrandMark';
import {
  buildReminderCalendarIcs,
  getNotificationPermissionState,
  normalizeNotificationPrefs,
  OsPermissionState,
  requestOsNotificationPermission,
} from '@/lib/notifications/notificationEngine';

const CREATOR_GITHUB_URL = 'https://github.com/And3rsonTorres';
const REPO_URL = 'https://github.com/And3rsonTorres/obsidian-reader-pwa';

const OPEN_SOURCE_CREDITS: ReadonlyArray<{ name: string; role: string; url: string }> = [
  { name: 'Next.js', role: 'App Router & Turbopack', url: 'https://nextjs.org' },
  { name: 'React', role: 'UI runtime', url: 'https://react.dev' },
  { name: 'Tailwind CSS', role: 'Styling & theme tokens', url: 'https://tailwindcss.com' },
  { name: 'PDF.js', role: 'Client-side PDF rendering', url: 'https://mozilla.github.io/pdf.js/' },
  { name: 'Turso / libSQL', role: 'Optional BYOK edge sync', url: 'https://turso.tech' },
  { name: 'JSZip', role: 'EPUB, CBZ & ZIP archives', url: 'https://stuk.github.io/jszip/' },
  { name: 'DOMPurify', role: 'HTML sanitizer fallback', url: 'https://github.com/cure53/DOMPurify' },
  { name: 'idb-keyval', role: 'IndexedDB storage wrapper', url: 'https://github.com/jakearchibald/idb-keyval' },
  { name: 'node-qrcode', role: 'Local QR code generator', url: 'https://github.com/soldair/node-qrcode' },
  { name: 'jsQR', role: 'On-device QR decoder fallback', url: 'https://github.com/cozmo/jsQR' },
  { name: 'Lucide', role: 'Open-source iconography', url: 'https://lucide.dev' },
  { name: 'OddBird Popover Polyfill', role: 'Top-layer popover fallback', url: 'https://github.com/oddbird/popover-polyfill' },
  { name: 'Invokers Polyfill', role: 'Declarative commands fallback', url: 'https://github.com/keithamus/invokers-polyfill' },
  { name: 'input-switch-polyfill', role: 'Native HTML switch fallback', url: 'https://github.com/nicolo-ribaudo/input-switch-polyfill' },
  { name: 'temporal-polyfill', role: 'Calendar-safe date API', url: 'https://github.com/fullcalendar/temporal-polyfill' },
];

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: WorkspaceSettings;
  onUpdateSettings: (newSettings: WorkspaceSettings) => void;
  onClearAllData: (options?: { includeCredentials?: boolean }) => void;
  onExportVaultZip: () => void;
  onSyncTurso?: (url: string, token: string, passphrase: string) => Promise<{ success: boolean; message: string }>;
  onPullTurso?: (url: string, token: string, passphrase: string) => Promise<{ success: boolean; message: string }>;
  onOpenDeviceSync?: () => void;
  onOpenWhatsNew?: () => void;
  appMode?: 'lunaris' | 'solis';
  onSendTestNotification?: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onClearAllData,
  onExportVaultZip,
  onSyncTurso,
  onPullTurso,
  onOpenDeviceSync,
  onOpenWhatsNew,
  appMode = 'lunaris',
  onSendTestNotification
}) => {
  const [tursoUrl, setTursoUrl] = useState(settings.tursoUrl || '');
  const [tursoToken, setTursoToken] = useState(settings.tursoAuthToken || '');
  const [passphrase, setPassphrase] = useState(settings.encryptionPassphrase || '');
  const [geminiApiKey, setGeminiApiKey] = useState(settings.geminiApiKey || '');
  const [serverGeminiConfigured, setServerGeminiConfigured] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{ type: 'success' | 'error' | 'loading' | null; message: string }>({ type: null, message: '' });
  const [isRefreshingApp, setIsRefreshingApp] = useState(false);
  const [osPerm, setOsPerm] = useState<OsPermissionState>(() => getNotificationPermissionState());
  const [notifFeedback, setNotifFeedback] = useState<string>('');
  const [clearCredentialsToo, setClearCredentialsToo] = useState(true);

  const settingsSyncKey = `${settings.tursoUrl || ''}\0${settings.tursoAuthToken || ''}\0${settings.encryptionPassphrase || ''}\0${settings.geminiApiKey || ''}`;
  const [prevSettingsSyncKey, setPrevSettingsSyncKey] = useState(settingsSyncKey);
  if (settingsSyncKey !== prevSettingsSyncKey) {
    setPrevSettingsSyncKey(settingsSyncKey);
    setTursoUrl(settings.tursoUrl || '');
    setTursoToken(settings.tursoAuthToken || '');
    setPassphrase(settings.encryptionPassphrase || '');
    setGeminiApiKey(settings.geminiApiKey || '');
  }

  useEffect(() => {
    if (isOpen) {
      checkServerGeminiAvailable().then(setServerGeminiConfigured);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleRefreshApp = async () => {
    setIsRefreshingApp(true);
    try {
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch {} finally {
      window.location.reload();
    }
  };

  const themes: { id: WorkspaceSettings['theme']; label: string; bg: string; accent: string; scheme: 'light' | 'dark' }[] = [
    { id: 'lunaris-dark', label: 'Lunaris Dark Moon', bg: '#111119', accent: '#8b5cf6', scheme: 'dark' },
    { id: 'solis-light', label: 'Solis Sunlit Ivory', bg: '#fcfaf4', accent: '#c26a0a', scheme: 'light' },
    { id: 'obsidian-dark', label: 'Obsidian Classic', bg: '#16161a', accent: '#7c3aed', scheme: 'dark' },
    { id: 'obsidian-oled', label: 'Obsidian OLED', bg: '#000000', accent: '#9333ea', scheme: 'dark' },
    { id: 'nord', label: 'Nord Polar', bg: '#2e3440', accent: '#88c0d0', scheme: 'dark' },
    { id: 'dracula', label: 'Dracula', bg: '#282a36', accent: '#ff79c6', scheme: 'dark' },
    { id: 'paper', label: 'Warm Sepia', bg: '#f6efe0', accent: '#b45309', scheme: 'light' },
    { id: 'light', label: 'Clean Light', bg: '#f8f9fa', accent: '#6d28d9', scheme: 'light' }
  ];

  const handleThemeSelect = (themeId: WorkspaceSettings['theme']) => {
    document.documentElement.setAttribute('data-theme', themeId);
    const matched = themes.find(t => t.id === themeId);
    const scheme = matched?.scheme || 'dark';
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', scheme);
    try {
      localStorage.setItem('color-scheme', scheme);
      const storageKey = process.env.NEXT_PUBLIC_APP_MODE === 'writer' ? 'solis-theme' : 'lunaris-theme';
      localStorage.setItem(storageKey, themeId);
    } catch {}
    onUpdateSettings({ ...settings, theme: themeId });
  };

  const handleSaveTursoConfig = () => {
    onUpdateSettings({
      ...settings,
      tursoUrl,
      tursoAuthToken: tursoToken,
      encryptionPassphrase: passphrase
    });
  };

  const handleTriggerSync = async () => {
    if (!tursoUrl || !tursoToken || !passphrase) {
      setSyncStatus({ type: 'error', message: 'Please provide your Encryption Passphrase (and Turso credentials if using custom DB)' });
      return;
    }
    handleSaveTursoConfig();
    if (onSyncTurso) {
      setSyncStatus({ type: 'loading', message: 'Encrypting vault & syncing to Turso...' });
      const res = await onSyncTurso(tursoUrl, tursoToken, passphrase);
      setSyncStatus({ type: res.success ? 'success' : 'error', message: res.message });
    }
  };

  const handleTriggerPull = async () => {
    if (!tursoUrl || !tursoToken || !passphrase) {
      setSyncStatus({ type: 'error', message: 'Please provide your Encryption Passphrase (and Turso credentials if using custom DB)' });
      return;
    }
    handleSaveTursoConfig();
    if (onPullTurso) {
      setSyncStatus({ type: 'loading', message: 'Pulling from Turso & decrypting client-side...' });
      const res = await onPullTurso(tursoUrl, tursoToken, passphrase);
      setSyncStatus({ type: res.success ? 'success' : 'error', message: res.message });
    }
  };

  return (
    <div 
      className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div 
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[92dvh] bg-[var(--surface-pane)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Palette className="w-4 h-4 text-purple-400 shrink-0" />
            <h2 className="text-base font-bold text-[var(--text-normal)] truncate">Preferences &amp; Database Settings</h2>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-muted)] shrink-0">
              v{process.env.NEXT_PUBLIC_APP_VERSION || '0.6.0'}
            </span>
          </div>
          <button
            onClick={onClose}
            aria-label="Close settings"
            className="touch-target p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 space-y-6 text-xs flex-1 overflow-y-auto safe-bottom">
          {/* THEMES */}
          <div className="space-y-3">
            <div className="font-semibold text-xs text-[var(--text-faint)] uppercase tracking-wider">
              Color Scheme &amp; Theme
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {themes.map(t => {
                const isSelected = settings.theme === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => handleThemeSelect(t.id)}
                    className={`p-3 rounded-xl border flex flex-col gap-2 text-left transition-all relative overflow-hidden ${
                      isSelected
                        ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/40 bg-[var(--bg-tertiary)]'
                        : 'border-[var(--border-subtle)] hover:border-[var(--border-focus)] bg-[var(--bg-primary)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div 
                        className="w-4 h-4 rounded-full border border-white/20"
                        style={{ backgroundColor: t.accent }}
                      />
                      {isSelected && <Check className="w-3.5 h-3.5 text-[var(--accent)]" />}
                    </div>
                    <span className="font-medium text-[var(--text-normal)]">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* TURSO EDGE DATABASE & ZERO-KNOWLEDGE ENCRYPTION */}
          <div className="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-cyan-400" />
                <span className="font-bold text-sm text-[var(--text-normal)]">Turso Edge Database &amp; Encryption</span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950/60 text-cyan-300 border border-cyan-800/40">
                AES-GCM-256 E2EE
              </span>
            </div>

            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              All books, literature notes, highlights, and habit logs are encrypted client-side using authenticated <strong>AES-256-GCM</strong> with PBKDF2 before syncing to Turso. The remote database stores only zero-knowledge ciphertext.
            </p>

            <div className="space-y-2.5 p-3.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
              <div className="p-2.5 rounded-lg bg-cyan-950/30 border border-cyan-800/40 flex items-center gap-2 text-cyan-200 text-[11px]">
                <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>
                  <strong>Pure BYOK Sync:</strong> Your browser connects directly to your own Turso database—no shared server keys are ever stored or used.
                </span>
              </div>

              <div>
                <label className="text-[10px] font-semibold text-[var(--text-faint)] uppercase block mb-1">
                  Turso Database URL
                </label>
                <input
                  type="text"
                  value={isManagedTursoUrl(tursoUrl) ? '' : tursoUrl}
                  onChange={(e) => setTursoUrl(e.target.value)}
                  placeholder="libsql://your-database-name.turso.io"
                  className="w-full bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] rounded-lg px-3 py-1.5 font-mono text-base sm:text-xs focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="text-[10px] font-semibold text-[var(--text-faint)] uppercase block mb-1">
                  Turso Auth Token
                </label>
                <input
                  type="password"
                  value={isManagedTursoUrl(tursoUrl) ? '' : tursoToken}
                  onChange={(e) => setTursoToken(e.target.value)}
                  placeholder="eyJhbGciOi..."
                  className="w-full bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] rounded-lg px-3 py-1.5 font-mono text-base sm:text-xs focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="text-[10px] font-semibold text-[var(--text-faint)] uppercase block mb-1 flex items-center gap-1">
                  <Lock className="w-3 h-3 text-purple-400" />
                  <span>Vault Encryption Passphrase</span>
                </label>
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Your secret passphrase (never leaves browser)"
                  className="w-full bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] rounded-lg px-3 py-1.5 font-mono text-base sm:text-xs focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              {syncStatus.message && (
                <div className={`p-2 rounded-lg text-xs flex items-center gap-2 ${
                  syncStatus.type === 'success' ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/40' :
                  syncStatus.type === 'error' ? 'bg-rose-950/60 text-rose-300 border border-rose-800/40' :
                  'bg-purple-950/60 text-purple-300 border border-purple-800/40'
                }`}>
                  {syncStatus.type === 'success' && <ShieldCheck className="w-4 h-4 text-emerald-400" />}
                  {syncStatus.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400" />}
                  {syncStatus.type === 'loading' && <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />}
                  <span>{syncStatus.message}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <button
                  onClick={handleTriggerSync}
                  className="flex-1 py-2 px-3 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white font-medium text-xs flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Encrypt & Push to Turso</span>
                </button>

                <button
                  onClick={handleTriggerPull}
                  className="flex-1 py-2 px-3 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-[var(--text-normal)] font-medium text-xs flex items-center justify-center gap-1.5 border border-[var(--border-subtle)]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Pull & Decrypt from Turso</span>
                </button>
              </div>
            </div>
          </div>

          {/* AI & EXECUTIVE SUMMARIZATION ENGINE */}
          <div className="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span className="font-bold text-sm text-[var(--text-normal)]">Gemini AI Engine</span>
              </div>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                  serverGeminiConfigured || geminiApiKey
                    ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50'
                    : 'bg-amber-950/60 text-amber-300 border-amber-800/40'
                }`}
              >
                {serverGeminiConfigured && !geminiApiKey
                  ? '☁️ Cloud Gemini Connected'
                  : geminiApiKey
                  ? 'Custom Key Active'
                  : 'Local / Offline AI'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              {serverGeminiConfigured
                ? 'Server-secured Google Gemini Flash is pre-configured for Ask this Book, Executive Summaries, and Solis AI Craft Coaching (your key stays encrypted on the server). You may optionally override it below.'
                : 'Lunaris & Solis use on-device Built-in AI (window.ai) and offline synthesis by default. Provide an optional Google Gemini API key below to unlock Cloud Gemini Flash.'}
            </p>
            <div className="p-3.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-2">
              <label className="text-[10px] font-semibold text-[var(--text-faint)] uppercase block">
                {serverGeminiConfigured ? 'Personal Gemini Key Override (Optional)' : 'Gemini API Key (Optional)'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={geminiApiKey}
                  onChange={(e) => {
                    setGeminiApiKey(e.target.value);
                    onUpdateSettings({ ...settings, geminiApiKey: e.target.value });
                  }}
                  placeholder={serverGeminiConfigured ? 'Using managed server key...' : 'AQ... or AIza...'}
                  className="flex-1 bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] rounded-lg px-3 py-1.5 font-mono text-xs focus:outline-none focus:border-[var(--accent)]"
                />
                {geminiApiKey && (
                  <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1 shrink-0">
                    <Check className="w-3.5 h-3.5" />
                    <span>Saved</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* CROSS-DEVICE VAULT SYNC (ENCRYPTED QR PAIRING) */}
          <div className="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-purple-400" />
                <span className="font-bold text-sm text-[var(--text-normal)]">Cross-Device Vault Pairing</span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-950/60 text-purple-300 border border-purple-800/40">
                Encrypted QR
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Generate a self-contained AES-256-GCM encrypted QR code and expiring <code>#sync=</code> link protected by a 16-character key, custom passphrase, or 6-digit PIN—then scan it right inside the app camera or upload a QR screenshot.
            </p>
            <button
              onClick={() => {
                onClose();
                onOpenDeviceSync?.();
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-purple-950/40 hover:bg-purple-900/40 border border-purple-500/40 flex items-center justify-between text-purple-200 transition-colors"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-purple-400" />
                <span className="font-semibold">Open Device Sync / Pair with QR</span>
              </div>
              <span className="text-xs">↗</span>
            </button>
          </div>

          {/* NOTIFICATIONS & GENTLE REMINDERS */}
          <div className="space-y-3 pt-4 border-t border-[var(--border-subtle)]" data-settings-notifications="true">
            {(() => {
              const notifPrefs = normalizeNotificationPrefs(settings.notifications);
              const updateNotif = (patch: Partial<NotificationPreferences>) => {
                onUpdateSettings({
                  ...settings,
                  notifications: { ...notifPrefs, ...patch },
                });
              };
              const handleToggleOsAlerts = async () => {
                if (osPerm === 'granted') {
                  updateNotif({ osNotificationsEnabled: !notifPrefs.osNotificationsEnabled });
                  return;
                }
                const nextPerm = await requestOsNotificationPermission();
                setOsPerm(nextPerm);
                if (nextPerm === 'granted') {
                  updateNotif({ enabled: true, osNotificationsEnabled: true });
                  setNotifFeedback('OS/PWA alerts enabled!');
                } else if (nextPerm === 'denied') {
                  updateNotif({ osNotificationsEnabled: false });
                  setNotifFeedback('Browser notifications are blocked in site settings — in-app Bell & .ics export still work.');
                } else {
                  setNotifFeedback('Browser notifications not enabled.');
                }
              };
              const handleDownloadIcs = () => {
                const { filename, content } = buildReminderCalendarIcs(notifPrefs, appMode);
                const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                a.remove();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                setNotifFeedback(`Downloaded ${filename} — open it to add recurring lock-screen reminders on iOS/Android/Desktop.`);
              };

              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-amber-400" aria-hidden="true" />
                      <span className="font-bold text-sm text-[var(--text-normal)]">
                        Notifications &amp; Gentle Reminders
                      </span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg-primary)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
                      100% Local
                    </span>
                  </div>

                  <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                    Calm, opt-in local reminders with zero external push server. Max one gentle nudge per category per day, respecting your Quiet Hours.
                  </p>

                  <div className="p-3.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-3">
                    {/* Master switch */}
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="font-semibold text-[var(--text-normal)]">Enable gentle reminders</div>
                        <div className="text-[10px] text-[var(--text-faint)]">Powers the Bell inbox and scheduled alerts</div>
                      </div>
                      <input
                        type="checkbox"
                        {...({ switch: '' } as Record<string, string>)}
                        checked={notifPrefs.enabled}
                        onChange={(e) => updateNotif({ enabled: e.target.checked })}
                      />
                    </label>

                    {/* Opt-in OS / PWA Notifications */}
                    <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[var(--text-normal)]">OS / PWA System Alerts</div>
                        <div className="text-[10px] text-[var(--text-faint)]">
                          {osPerm === 'granted'
                            ? notifPrefs.osNotificationsEnabled
                              ? 'Allowed & active when app is open or revisited'
                              : 'Permission granted (currently paused)'
                            : osPerm === 'denied'
                            ? 'Blocked in browser site settings'
                            : osPerm === 'unsupported'
                            ? 'Browser Notification API unavailable here'
                            : 'Optional — never prompted unless you tap Enable'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={osPerm === 'unsupported' || osPerm === 'denied'}
                        onClick={() => void handleToggleOsAlerts()}
                        className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-semibold text-[11px] transition-colors disabled:opacity-50"
                      >
                        {osPerm === 'granted'
                          ? notifPrefs.osNotificationsEnabled
                            ? 'Pause OS Alerts'
                            : 'Resume OS Alerts'
                          : 'Enable OS Alerts'}
                      </button>
                    </div>

                    {/* Individual Category Switches */}
                    <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2.5">
                      <label className="flex items-center justify-between gap-3 cursor-pointer">
                        <div>
                          <div className="font-medium text-[var(--text-normal)]">Daily Highlight &amp; AI Wisdom Digest</div>
                          <div className="text-[10px] text-[var(--text-faint)]">Surfaces a daily quote or distilled book insight</div>
                        </div>
                        <input
                          type="checkbox"
                          {...({ switch: '' } as Record<string, string>)}
                          disabled={!notifPrefs.enabled}
                          checked={notifPrefs.dailyDigest}
                          onChange={(e) => updateNotif({ dailyDigest: e.target.checked })}
                        />
                      </label>

                      <label className="flex items-center justify-between gap-3 cursor-pointer">
                        <div>
                          <div className="font-medium text-[var(--text-normal)]">Reading &amp; Writing Streak Nudge</div>
                          <div className="text-[10px] text-[var(--text-faint)]">Evening reminder if your streak is active and unlogged today</div>
                        </div>
                        <input
                          type="checkbox"
                          {...({ switch: '' } as Record<string, string>)}
                          disabled={!notifPrefs.enabled}
                          checked={notifPrefs.streakNudge}
                          onChange={(e) => updateNotif({ streakNudge: e.target.checked })}
                        />
                      </label>

                      <label className="flex items-center justify-between gap-3 cursor-pointer">
                        <div>
                          <div className="font-medium text-[var(--text-normal)]">Flashcards Due for Review</div>
                          <div className="text-[10px] text-[var(--text-faint)]">Alerts when SM-2 highlight cards are ready</div>
                        </div>
                        <input
                          type="checkbox"
                          {...({ switch: '' } as Record<string, string>)}
                          disabled={!notifPrefs.enabled}
                          checked={notifPrefs.flashcardsDue}
                          onChange={(e) => updateNotif({ flashcardsDue: e.target.checked })}
                        />
                      </label>

                      <label className="flex items-center justify-between gap-3 cursor-pointer">
                        <div>
                          <div className="font-medium text-[var(--text-normal)]">Live Sprint &amp; Sleep Timers</div>
                          <div className="text-[10px] text-[var(--text-faint)]">Alerts when a Solis Writing Sprint or Audiobook Sleep Timer ends</div>
                        </div>
                        <input
                          type="checkbox"
                          {...({ switch: '' } as Record<string, string>)}
                          disabled={!notifPrefs.enabled}
                          checked={notifPrefs.timerCompletions}
                          onChange={(e) => updateNotif({ timerCompletions: e.target.checked })}
                        />
                      </label>
                    </div>

                    {/* Schedule & Quiet Hours */}
                    <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                          <span className="text-[10px] font-mono uppercase text-[var(--text-faint)] block mb-1">
                            Daily Digest Time
                          </span>
                          <input
                            type="time"
                            value={notifPrefs.reminderTime}
                            onChange={(e) => updateNotif({ reminderTime: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-normal)]"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10px] font-mono uppercase text-[var(--text-faint)] block mb-1">
                            Streak Check Time
                          </span>
                          <input
                            type="time"
                            value={notifPrefs.eveningStreakTime}
                            onChange={(e) => updateNotif({ eveningStreakTime: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-normal)]"
                          />
                        </label>
                      </div>

                      <label className="flex items-center justify-between gap-3 cursor-pointer">
                        <div>
                          <div className="font-medium text-[var(--text-normal)]">Quiet Hours</div>
                          <div className="text-[10px] text-[var(--text-faint)]">Suppress scheduled reminders overnight</div>
                        </div>
                        <input
                          type="checkbox"
                          {...({ switch: '' } as Record<string, string>)}
                          checked={notifPrefs.quietHoursEnabled}
                          onChange={(e) => updateNotif({ quietHoursEnabled: e.target.checked })}
                        />
                      </label>

                      {notifPrefs.quietHoursEnabled && (
                        <div className="grid grid-cols-2 gap-2">
                          <label className="block">
                            <span className="text-[10px] font-mono uppercase text-[var(--text-faint)] block mb-1">
                              Quiet Start
                            </span>
                            <input
                              type="time"
                              value={notifPrefs.quietStart}
                              onChange={(e) => updateNotif({ quietStart: e.target.value })}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-normal)]"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[10px] font-mono uppercase text-[var(--text-faint)] block mb-1">
                              Quiet End
                            </span>
                            <input
                              type="time"
                              value={notifPrefs.quietEnd}
                              onChange={(e) => updateNotif({ quietEnd: e.target.value })}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-normal)]"
                            />
                          </label>
                        </div>
                      )}
                    </div>

                    {/* Test & .ics Calendar Export */}
                    <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap gap-2">
                      {onSendTestNotification && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onSendTestNotification();
                            setNotifFeedback('Sent a test notification to your Bell inbox (and OS alerts if granted).');
                          }}
                          className="touch-target sm:min-w-0 sm:min-h-0 flex-1 py-2 px-3 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-semibold text-[11px] flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Bell className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                          <span>Send Test Notification</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleDownloadIcs}
                        className="touch-target sm:min-w-0 sm:min-h-0 flex-1 py-2 px-3 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-semibold text-[11px] flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Calendar className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                        <span>Calendar Reminder (.ics)</span>
                      </button>
                    </div>

                    {notifFeedback && (
                      <p role="status" className="text-[11px] text-emerald-400 leading-snug">
                        {notifFeedback}
                      </p>
                    )}
                  </div>
                </>
              );
            })()}
          </div>

          {/* STORAGE & DATA */}
          <div className="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
            <div className="font-semibold text-xs text-[var(--text-faint)] uppercase tracking-wider">
              Backup & Reset
            </div>

            <div className="flex flex-col gap-2">
              <button
                onClick={onExportVaultZip}
                className="w-full py-2.5 px-4 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] flex items-center justify-between text-[var(--text-normal)] transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-purple-400" />
                  <span>Backup Vault Notes to ZIP</span>
                </div>
                <span className="text-[11px] text-[var(--text-faint)]">Export .zip</span>
              </button>

              {appMode === 'lunaris' && (
                <label className="w-full py-2.5 px-4 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--text-normal)]">Online cover &amp; metadata lookup</div>
                    <div className="text-[10px] text-[var(--text-faint)]">
                      Off by default. When on, book titles/authors are sent to iTunes &amp; Open Library to fetch covers.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    {...({ switch: '' } as Record<string, string>)}
                    checked={settings.allowExternalMetadataLookup === true}
                    onChange={(e) => onUpdateSettings({ ...settings, allowExternalMetadataLookup: e.target.checked })}
                    data-testid="external-metadata-toggle"
                  />
                </label>
              )}

              <div className="rounded-xl bg-rose-950/20 border border-rose-900/30 p-3 space-y-2.5">
                <label className="flex items-center justify-between gap-3 cursor-pointer text-rose-200">
                  <div>
                    <div className="font-medium">Also clear Gemini key &amp; Turso credentials</div>
                    <div className="text-[10px] opacity-70">Recommended on shared devices — resets all settings too</div>
                  </div>
                  <input
                    type="checkbox"
                    {...({ switch: '' } as Record<string, string>)}
                    checked={clearCredentialsToo}
                    onChange={(e) => setClearCredentialsToo(e.target.checked)}
                    data-testid="clear-credentials-toggle"
                  />
                </label>
                <button
                  onClick={() => {
                    const scope = clearCredentialsToo
                      ? 'books (incl. stored files), highlights, bookmarks, transcripts, notes, writing, wisdom, notifications AND your saved Gemini key / Turso credentials'
                      : 'books (incl. stored files), highlights, bookmarks, transcripts, notes, writing, wisdom and notifications (your saved keys stay)';
                    if (confirm(`Permanently delete all local ${scope} on this device?`)) {
                      onClearAllData({ includeCredentials: clearCredentialsToo });
                      onClose();
                    }
                  }}
                  data-testid="clear-all-data"
                  className="w-full py-2.5 px-4 rounded-xl bg-rose-950/30 hover:bg-rose-950/50 border border-rose-900/30 flex items-center justify-between text-rose-300 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Trash2 className="w-4 h-4 text-rose-400" />
                    <span>Clear All Local Data</span>
                  </div>
                  <span className="text-[11px] opacity-70">Clean Slate</span>
                </button>
              </div>
            </div>
          </div>

          {/* APP VERSION & PWA UPDATES */}
          <div className="space-y-2.5 pt-4 border-t border-[var(--border-subtle)]">
            <div className="font-semibold text-xs text-[var(--text-faint)] uppercase tracking-wider">
              App Version &amp; Updates
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[var(--text-normal)]">
                  <span>v{process.env.NEXT_PUBLIC_APP_VERSION || '0.6.0'}</span>
                  <span className="text-[10px] font-normal px-1.5 py-0.5 rounded bg-[var(--bg-tertiary)] text-[var(--text-muted)]">
                    build {process.env.NEXT_PUBLIC_APP_BUILD || 'local'}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-[var(--text-faint)]">
                  Cache {process.env.NEXT_PUBLIC_SW_CACHE || 'lunaris-solis-v0.6.0'}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {onOpenWhatsNew && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenWhatsNew();
                    }}
                    className="touch-target sm:min-w-0 sm:min-h-0 px-3 py-1.5 rounded-lg bg-purple-950/40 hover:bg-purple-900/50 border border-purple-500/40 text-purple-200 font-medium flex items-center gap-1.5 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-purple-300" aria-hidden="true" />
                    <span>What&apos;s New</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isRefreshingApp}
                  onClick={handleRefreshApp}
                  className="touch-target sm:min-w-0 sm:min-h-0 px-3 py-1.5 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-purple-400 ${isRefreshingApp ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{isRefreshingApp ? 'Refreshing...' : 'Refresh App'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* CREATOR & ACKNOWLEDGMENTS */}
          <div className="space-y-3 pt-4 border-t border-[var(--border-subtle)]" data-settings-credits="true">
            <div className="flex items-center gap-1.5 font-semibold text-xs text-[var(--text-faint)] uppercase tracking-wider">
              <Heart className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
              <span>Creator &amp; Acknowledgments</span>
            </div>

            <div className="p-3.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-3">
              <div className="flex items-start gap-3">
                <div className="flex items-center -space-x-2 shrink-0 pt-0.5" aria-hidden="true">
                  <LunarisLogo className="w-7 h-7 rounded-full ring-2 ring-[var(--bg-primary)]" />
                  <SolisLogo className="w-7 h-7 rounded-full ring-2 ring-[var(--bg-primary)]" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-bold text-[var(--text-normal)]">
                    Lunaris &amp; Solis
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                    Created by{' '}
                    <a
                      href={CREATOR_GITHUB_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--accent)] hover:underline"
                    >
                      Anderson Torres (@And3rsonTorres)
                    </a>
                    . Built for a calm, local-first reading-to-writing loop where your books, highlights, and keys always stay yours.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Code2 className="w-3 h-3 text-[var(--accent)]" aria-hidden="true" />
                  <span>Source Code</span>
                  <ExternalLink className="w-2.5 h-2.5 opacity-60" aria-hidden="true" />
                </a>
                <a
                  href={`${REPO_URL}/releases`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Tag className="w-3 h-3 text-[var(--accent)]" aria-hidden="true" />
                  <span>Releases</span>
                  <ExternalLink className="w-2.5 h-2.5 opacity-60" aria-hidden="true" />
                </a>
                <a
                  href={`${REPO_URL}/blob/main/SECURITY.md`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Shield className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                  <span>Security</span>
                  <ExternalLink className="w-2.5 h-2.5 opacity-60" aria-hidden="true" />
                </a>
                <a
                  href={`${REPO_URL}/blob/main/LICENSE`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Scale className="w-3 h-3 text-[var(--text-muted)]" aria-hidden="true" />
                  <span>MIT License</span>
                  <ExternalLink className="w-2.5 h-2.5 opacity-60" aria-hidden="true" />
                </a>
              </div>

              <p className="text-[11px] text-[var(--text-faint)] leading-relaxed">
                Inspired by{' '}
                <a
                  href="https://obsidian.md"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--text-muted)] hover:text-[var(--text-normal)] underline decoration-dotted underline-offset-2"
                >
                  Obsidian
                </a>
                &apos;s plain-text <code className="font-mono">[[wikilink]]</code> vault workflow, with optional cover metadata enriched via Open Library and the iTunes Search API.
              </p>

              <details className="mwg-details pt-2 border-t border-[var(--border-subtle)]">
                <summary className="py-1 text-[11px] font-semibold text-[var(--text-normal)] hover:text-[var(--accent)] transition-colors select-none">
                  <span>Open-Source Libraries ({OPEN_SOURCE_CREDITS.length})</span>
                </summary>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2">
                  {OPEN_SOURCE_CREDITS.map((lib) => (
                    <li key={lib.name}>
                      <a
                        href={lib.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] transition-colors group"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-[var(--text-normal)] group-hover:text-[var(--accent)] truncate">
                            {lib.name}
                          </div>
                          <div className="text-[10px] text-[var(--text-faint)] truncate">
                            {lib.role}
                          </div>
                        </div>
                        <ExternalLink className="w-3 h-3 text-[var(--text-faint)] shrink-0 opacity-60 group-hover:opacity-100" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
