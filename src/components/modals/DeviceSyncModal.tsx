'use client';

import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  X,
  QrCode,
  Copy,
  Check,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Download,
  Upload,
  Lock,
  KeyRound,
  Link2,
  Share2,
  FileDown,
  FileUp,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Camera,
  ImageUp,
  Eye,
  EyeOff,
} from 'lucide-react';
import { WorkspaceSettings } from '@/types/workspace';
import { SyncCodePayload } from '@/types/sync';
import {
  encodeEncryptedSyncCode,
  decodeEncryptedSyncCode,
  decodeDirectSyncCode,
  isEncryptedSyncToken,
  extractSyncTokenFromInput,
  isManagedTursoUrl,
} from '@/lib/turso/tursoClient';
import { QrScannerModal, decodeQrFromImageFile } from '@/components/modals/QrScannerModal';

interface DeviceSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: WorkspaceSettings;
  onUpdateSettings: (newSettings: WorkspaceSettings) => Promise<void> | void;
  onSyncComplete: () => Promise<void>;
  onPushBeforeSync?: (url: string, token: string, passphrase: string) => Promise<{ success: boolean; message: string }>;
  onExportVaultFile?: (passphrase: string) => Promise<void>;
  onImportVaultFile?: (file: File, passphrase: string) => Promise<{ success: boolean; message: string }>;
  booksCount?: number;
  notesCount?: number;
  initialCode?: string;
}

type UnlockMode = 'strong16' | 'custom' | 'pin6';

const PAIRING_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32 chars (power of 2 -> zero modulo bias)
const PAIRING_TTL_SEC = 10 * 60;
const MIN_CUSTOM_LENGTH = 12;

function generateStrong16Code(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < 16; i++) {
    raw += PAIRING_ALPHABET[bytes[i] & 31];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
}

function generateNumericPin6(): string {
  // Rejection sampling avoids modulo bias across 0..999,999
  const maxValid = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  const arr = new Uint32Array(1);
  let num = 0;
  do {
    globalThis.crypto.getRandomValues(arr);
    num = arr[0];
  } while (num >= maxValid);
  const digits = String(num % 1_000_000).padStart(6, '0');
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}

function normalizeAutoSecret(value: string): string {
  return value.replace(/[\s-]+/g, '').toUpperCase().trim();
}

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const DeviceSyncModal: React.FC<DeviceSyncModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onSyncComplete,
  onPushBeforeSync,
  onExportVaultFile,
  onImportVaultFile,
  booksCount = 0,
  notesCount = 0,
  initialCode = '',
}) => {
  const [activeTab, setActiveTab] = useState<'share' | 'receive'>(initialCode ? 'receive' : 'share');

  // Share (OBSYNC2_ AES-256-GCM encrypted QR/Magic Link) state
  const [unlockMode, setUnlockMode] = useState<UnlockMode>('strong16');
  const [generatedSecret, setGeneratedSecret] = useState<string>(() =>
    typeof crypto !== 'undefined' ? generateStrong16Code() : ''
  );
  const [customSecret, setCustomSecret] = useState<string>('');
  const [showCustomSecret, setShowCustomSecret] = useState(false);
  const [includeExtras, setIncludeExtras] = useState(false);
  const [activeUnlockDisplay, setActiveUnlockDisplay] = useState<string>('');
  const [encryptedToken, setEncryptedToken] = useState<string>('');
  const [magicLinkUrl, setMagicLinkUrl] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [expiresIn, setExpiresIn] = useState<number>(PAIRING_TTL_SEC);
  const [copiedField, setCopiedField] = useState<'secret' | 'link' | 'token' | null>(null);

  // Inline Pure BYOK Turso config state
  const [showTursoConfig, setShowTursoConfig] = useState<boolean>(false);
  const [quickTursoUrl, setQuickTursoUrl] = useState<string>(
    isManagedTursoUrl(settings.tursoUrl) ? '' : settings.tursoUrl || ''
  );
  const [quickTursoToken, setQuickTursoToken] = useState<string>(
    isManagedTursoUrl(settings.tursoUrl) ? '' : settings.tursoAuthToken || ''
  );
  const [quickPassphrase, setQuickPassphrase] = useState<string>(settings.encryptionPassphrase || '');

  // Receive & Scanner state
  const [inputCode, setInputCode] = useState<string>(initialCode);
  const [unlockInput, setUnlockInput] = useState<string>('');
  const [showUnlockInput, setShowUnlockInput] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  // Offline .vaultsync state
  const [filePassphrase, setFilePassphrase] = useState<string>(settings.encryptionPassphrase || '');
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info' | null;
    message: string;
  }>(() =>
    initialCode && isEncryptedSyncToken(initialCode)
      ? {
          type: 'info',
          message:
            'Encrypted QR / Sync Key detected — enter the unlock code from your primary device to decrypt and pair.',
        }
      : { type: null, message: '' }
  );

  const settingsSyncKey = `${settings.tursoUrl || ''}\0${settings.tursoAuthToken || ''}\0${settings.encryptionPassphrase || ''}`;
  const [prevSettingsSyncKey, setPrevSettingsSyncKey] = useState(settingsSyncKey);
  if (settingsSyncKey !== prevSettingsSyncKey) {
    setPrevSettingsSyncKey(settingsSyncKey);
    const cleanUrl = isManagedTursoUrl(settings.tursoUrl) ? '' : settings.tursoUrl || '';
    const cleanTok = isManagedTursoUrl(settings.tursoUrl) ? '' : settings.tursoAuthToken || '';
    setQuickTursoUrl(cleanUrl);
    setQuickTursoToken(cleanTok);
    setQuickPassphrase(settings.encryptionPassphrase || '');
    if (settings.encryptionPassphrase && !filePassphrase) {
      setFilePassphrase(settings.encryptionPassphrase);
    }
  }

  const incomingSyncKey = isOpen ? initialCode : '';
  const [prevIncomingSyncKey, setPrevIncomingSyncKey] = useState(incomingSyncKey);
  if (incomingSyncKey !== prevIncomingSyncKey) {
    setPrevIncomingSyncKey(incomingSyncKey);
    if (incomingSyncKey) {
      setInputCode(incomingSyncKey);
      setActiveTab('receive');
      if (isEncryptedSyncToken(incomingSyncKey)) {
        setStatusMessage({
          type: 'info',
          message:
            'Encrypted QR / Sync Key detected — enter the unlock code from your primary device to decrypt and pair.',
        });
      }
    }
  }

  const vaultFileInputRef = useRef<HTMLInputElement>(null);
  const qrImageInputRef = useRef<HTMLInputElement>(null);
  const unlockInputRef = useRef<HTMLInputElement>(null);

  const hasTursoEndpoint = Boolean(
    settings.tursoUrl?.trim() &&
      !isManagedTursoUrl(settings.tursoUrl) &&
      settings.tursoAuthToken?.trim()
  );
  const hasTursoConfig = Boolean(hasTursoEndpoint && settings.encryptionPassphrase?.trim());

  // Move focus to the unlock field when opened directly from an encrypted #sync= link
  useEffect(() => {
    if (!isOpen || !initialCode || !isEncryptedSyncToken(initialCode)) return;
    const timer = window.setTimeout(() => unlockInputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [initialCode, isOpen]);

  // Expiration countdown for generated QR / Magic Link
  useEffect(() => {
    if (!encryptedToken || expiresIn <= 0) return;
    const timer = window.setInterval(() => {
      setExpiresIn((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [encryptedToken, expiresIn]);

  if (!isOpen) return null;

  const handleSelectUnlockMode = (mode: UnlockMode) => {
    setUnlockMode(mode);
    setEncryptedToken('');
    setQrDataUrl('');
    setMagicLinkUrl('');
    setActiveUnlockDisplay('');
    setStatusMessage({ type: null, message: '' });
    if (mode === 'strong16') {
      setGeneratedSecret(generateStrong16Code());
    } else if (mode === 'pin6') {
      setGeneratedSecret(generateNumericPin6());
    }
  };

  const handleRegenerateSecret = () => {
    const next = unlockMode === 'pin6' ? generateNumericPin6() : generateStrong16Code();
    setGeneratedSecret(next);
    setEncryptedToken('');
    setQrDataUrl('');
    setMagicLinkUrl('');
    setActiveUnlockDisplay('');
  };

  const handleSaveQuickTurso = async () => {
    const cleanUrl = quickTursoUrl.trim();
    const cleanToken = quickTursoToken.trim();
    const cleanPass = quickPassphrase.trim();
    if (!cleanUrl || !cleanToken || !cleanPass) {
      setStatusMessage({
        type: 'error',
        message: 'Enter your Turso Database URL, Auth Token, and Vault Encryption Passphrase.',
      });
      return;
    }
    if (isManagedTursoUrl(cleanUrl)) {
      setStatusMessage({
        type: 'error',
        message: 'Pure BYOK mode requires your own libsql:// Turso Database URL.',
      });
      return;
    }
    await onUpdateSettings({
      ...settings,
      tursoUrl: cleanUrl,
      tursoAuthToken: cleanToken,
      encryptionPassphrase: cleanPass,
    });
    setShowTursoConfig(false);
    setStatusMessage({
      type: 'success',
      message: 'BYOK Turso vault saved! Choose an unlock mode below to generate your encrypted pairing QR.',
    });
  };

  const handleGenerateEncryptedQr = async () => {
    const activeUrl = (hasTursoConfig ? settings.tursoUrl ?? '' : quickTursoUrl).trim();
    const activeToken = (hasTursoConfig ? settings.tursoAuthToken ?? '' : quickTursoToken).trim();
    const activePass = (hasTursoConfig ? settings.encryptionPassphrase ?? '' : quickPassphrase).trim();

    if (!activeUrl || !activeToken || !activePass || isManagedTursoUrl(activeUrl)) {
      setShowTursoConfig(true);
      setStatusMessage({
        type: 'error',
        message: 'Enter your personal Turso URL, Auth Token, and AES-256-GCM passphrase first (or use offline .vaultsync below).',
      });
      return;
    }

    let displaySecret = generatedSecret;
    let encryptionSecret = '';

    if (unlockMode === 'custom') {
      const trimmed = customSecret.trim();
      if (trimmed.length < MIN_CUSTOM_LENGTH) {
        setStatusMessage({
          type: 'error',
          message: `Custom pairing passphrase must be at least ${MIN_CUSTOM_LENGTH} characters (${trimmed.length}/${MIN_CUSTOM_LENGTH}).`,
        });
        return;
      }
      displaySecret = trimmed;
      encryptionSecret = trimmed;
    } else {
      if (!displaySecret) {
        displaySecret = unlockMode === 'pin6' ? generateNumericPin6() : generateStrong16Code();
        setGeneratedSecret(displaySecret);
      }
      encryptionSecret = normalizeAutoSecret(displaySecret);
    }

    setIsProcessing(true);
    setStatusMessage({ type: 'info', message: 'Syncing vault and encrypting pairing QR with AES-256-GCM (600k PBKDF2)…' });

    try {
      if (
        activeUrl !== settings.tursoUrl ||
        activeToken !== settings.tursoAuthToken ||
        activePass !== settings.encryptionPassphrase
      ) {
        await onUpdateSettings({
          ...settings,
          tursoUrl: activeUrl,
          tursoAuthToken: activeToken,
          encryptionPassphrase: activePass,
        });
        setShowTursoConfig(false);
      }

      if (onPushBeforeSync) {
        const pushRes = await onPushBeforeSync(activeUrl, activeToken, activePass);
        if (!pushRes.success) {
          throw new Error(pushRes.message);
        }
      }

      const now = Date.now();
      const payload: SyncCodePayload = {
        version: 2,
        tursoUrl: activeUrl,
        tursoAuthToken: activeToken,
        encryptionPassphrase: activePass,
        ...(includeExtras && settings.geminiApiKey?.trim()
          ? { geminiApiKey: settings.geminiApiKey.trim() }
          : {}),
        ...(includeExtras && settings.theme ? { theme: settings.theme } : {}),
        createdAt: now,
        expiresAt: now + PAIRING_TTL_SEC * 1000,
        librarySummary: {
          booksCount,
          notesCount,
          flashcardsCount: 0,
        },
      };

      const token = await encodeEncryptedSyncCode(payload, encryptionSecret);
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://lunaris-reader.vercel.app';
      const link = `${origin}/#sync=${token}`;

      const qr = await QRCode.toDataURL(link, {
        width: 260,
        margin: 2,
        errorCorrectionLevel: 'L',
        color: {
          dark: '#14141a',
          light: '#ffffff',
        },
      });

      setActiveUnlockDisplay(displaySecret);
      setEncryptedToken(token);
      setMagicLinkUrl(link);
      setQrDataUrl(qr);
      setExpiresIn(PAIRING_TTL_SEC);

      setStatusMessage({
        type: 'success',
        message: 'Encrypted pairing QR ready! Open “Pair This Device” on your other device, tap “Scan QR with Camera”, and enter the unlock code shown beside it.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to generate encrypted pairing QR.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const copyValue = async (value: string, field: 'secret' | 'link' | 'token') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      setStatusMessage({ type: 'info', message: 'Copy manually if clipboard access is blocked in this browser.' });
    }
  };

  const handleNativeShare = async () => {
    if (!magicLinkUrl || typeof navigator === 'undefined' || !navigator.share) return;
    try {
      // Never embed the unlock secret in the same share message as the encrypted link
      await navigator.share({
        title: 'Lunaris — Encrypted Vault Pairing Link',
        text: 'Open this encrypted pairing link on your other device within 10 minutes, then enter the unlock code shown on the primary device:',
        url: magicLinkUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleQrValueCaptured = (rawValue: string) => {
    const cleaned = rawValue.trim();
    setInputCode(cleaned);
    setActiveTab('receive');
    if (isEncryptedSyncToken(cleaned)) {
      setStatusMessage({
        type: 'success',
        message: 'Encrypted QR scanned! Enter the unlock code shown on your primary device below to pair.',
      });
      window.setTimeout(() => unlockInputRef.current?.focus(), 100);
    } else {
      setStatusMessage({
        type: 'info',
        message: 'QR code captured. Tap “Decrypt & Pair Vault” below to continue.',
      });
    }
  };

  const handleUploadQrImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsProcessing(true);
    try {
      const value = await decodeQrFromImageFile(file);
      if (!value) {
        setStatusMessage({
          type: 'error',
          message: 'No QR code could be detected in that image. Try cropping closer to the QR square.',
        });
        return;
      }
      handleQrValueCaptured(value);
    } catch {
      setStatusMessage({
        type: 'error',
        message: 'Unable to read the selected QR image file.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRedeem = async () => {
    const rawTrimmed = inputCode.trim();
    if (!rawTrimmed) {
      setStatusMessage({
        type: 'error',
        message: 'Scan a pairing QR code, upload a QR screenshot, or paste an encrypted #sync= link first.',
      });
      return;
    }

    setIsProcessing(true);
    setStatusMessage({ type: 'info', message: 'Decrypting pairing payload locally with Web Crypto…' });

    try {
      const extracted = extractSyncTokenFromInput(rawTrimmed);
      let resolved: SyncCodePayload | null = null;

      if (isEncryptedSyncToken(extracted)) {
        const secretRaw = unlockInput.trim();
        if (!secretRaw) {
          unlockInputRef.current?.focus();
          throw new Error('Enter the unlock code or passphrase shown on your primary device to decrypt this QR.');
        }
        const normalized = normalizeAutoSecret(secretRaw);
        try {
          // Try exact entry first (preserves custom 12+ char passphrase casing & symbols)
          resolved = await decodeEncryptedSyncCode(extracted, secretRaw);
        } catch (firstErr) {
          if (normalized && normalized !== secretRaw) {
            // Also accept formatted auto-generated codes/PINs with or without spaces/dashes
            resolved = await decodeEncryptedSyncCode(extracted, normalized);
          } else {
            throw firstErr;
          }
        }
      } else {
        // Legacy unexpired OBSYNC1_ token support (rejects expired or managed://)
        resolved = decodeDirectSyncCode(extracted);
        if (!resolved) {
          throw new Error(
            'Unrecognized or expired pairing code. Short relay codes were retired in v0.3.0 — scan the new encrypted OBSYNC2_ QR code or paste its Magic Link.'
          );
        }
      }

      const nextSettings: WorkspaceSettings = {
        ...settings,
        tursoUrl: resolved.tursoUrl.trim(),
        tursoAuthToken: resolved.tursoAuthToken.trim(),
        encryptionPassphrase: resolved.encryptionPassphrase.trim(),
        ...(resolved.geminiApiKey?.trim() ? { geminiApiKey: resolved.geminiApiKey.trim() } : {}),
        ...(resolved.theme ? { theme: resolved.theme } : {}),
      };

      await onUpdateSettings(nextSettings);

      setStatusMessage({
        type: 'info',
        message: 'Credentials decrypted & saved! Pulling your encrypted books, notes, highlights & Solis drafts…',
      });

      await onSyncComplete();

      setStatusMessage({
        type: 'success',
        message: resolved.geminiApiKey
          ? 'Device paired & synced (including BYOK Gemini key & theme)!'
          : 'Device paired & synced! Your encrypted library is ready.',
      });

      window.setTimeout(() => {
        onClose();
      }, 1600);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to decrypt pairing payload.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExportOfflineFile = async () => {
    if (!onExportVaultFile) return;
    const pass = filePassphrase.trim() || settings.encryptionPassphrase?.trim() || '';
    if (!pass) {
      setStatusMessage({ type: 'error', message: 'Enter an encryption passphrase below before exporting a .vaultsync file.' });
      return;
    }
    setIsProcessing(true);
    try {
      await onExportVaultFile(pass);
      setStatusMessage({
        type: 'success',
        message: 'Encrypted .vaultsync archive downloaded! Transfer it to your other device and import below.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to export encrypted .vaultsync file.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleImportOfflineFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportVaultFile) return;
    const pass = filePassphrase.trim() || settings.encryptionPassphrase?.trim() || '';
    if (!pass) {
      setStatusMessage({ type: 'error', message: 'Enter the passphrase used when exporting the .vaultsync file first.' });
      return;
    }
    setIsProcessing(true);
    try {
      const res = await onImportVaultFile(file, pass);
      setStatusMessage({ type: res.success ? 'success' : 'error', message: res.message });
      if (res.success) {
        window.setTimeout(() => onClose(), 1800);
      }
    } catch (err) {
      setStatusMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not decrypt .vaultsync file. Check passphrase.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const detectedEncrypted = isEncryptedSyncToken(inputCode);
  const customLen = customSecret.trim().length;
  const isExpired = Boolean(encryptedToken && expiresIn <= 0);

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="device-sync-heading"
          className="w-full sm:max-w-lg max-h-[92dvh] bg-[var(--bg-secondary)] border border-[var(--border-focus)] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden text-[var(--text-normal)]"
        >
          {/* Header */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-purple-950/70 border border-purple-600/40 flex items-center justify-center text-purple-300 shrink-0">
                <Smartphone className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 id="device-sync-heading" className="font-bold text-sm truncate">
                  Link Another Device
                </h2>
                <p className="text-[11px] text-[var(--text-muted)] truncate">
                  Serverless AES-256-GCM Encrypted QR • Pure BYOK
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close device sync modal"
              className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Mode Tabs */}
          <div className="px-4 sm:px-5 pt-3 pb-2 bg-[var(--bg-primary)]/50 border-b border-[var(--border-subtle)] flex gap-2 shrink-0">
            <button
              type="button"
              aria-pressed={activeTab === 'share'}
              onClick={() => {
                setActiveTab('share');
                setStatusMessage({ type: null, message: '' });
              }}
              className={`touch-target sm:min-h-0 flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                activeTab === 'share'
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white shadow-sm'
                  : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Share QR Code</span>
            </button>
            <button
              type="button"
              aria-pressed={activeTab === 'receive'}
              onClick={() => {
                setActiveTab('receive');
                setStatusMessage({ type: null, message: '' });
              }}
              className={`touch-target sm:min-h-0 flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                activeTab === 'receive'
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white shadow-sm'
                  : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pair This Device</span>
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
            {statusMessage.type && (
              <div
                role={statusMessage.type === 'error' ? 'alert' : 'status'}
                className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
                  statusMessage.type === 'success'
                    ? 'bg-emerald-950/50 border-emerald-700/50 text-emerald-200'
                    : statusMessage.type === 'error'
                    ? 'bg-rose-950/50 border-rose-700/50 text-rose-200'
                    : 'bg-purple-950/40 border-purple-700/40 text-purple-200'
                }`}
              >
                {statusMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                ) : statusMessage.type === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span className="leading-relaxed">{statusMessage.message}</span>
              </div>
            )}

            {/* TAB 1: SHARE ENCRYPTED OBSYNC2_ QR CODE */}
            {activeTab === 'share' && (
              <div className="space-y-4">
                {hasTursoConfig && !showTursoConfig ? (
                  <div className="px-3 py-2 rounded-xl bg-emerald-950/30 border border-emerald-800/40 flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 text-emerald-200 min-w-0">
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        BYOK Turso vault ready ({booksCount} books · {notesCount} notes)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowTursoConfig(true)}
                      className="text-cyan-300 hover:underline font-mono text-[10px] shrink-0"
                    >
                      Edit DB
                    </button>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[var(--text-normal)]">
                        Personal Turso Cloud Credentials (BYOK)
                      </span>
                      <a
                        href="https://turso.tech"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] text-purple-300 hover:underline font-mono"
                      >
                        Free Turso DB ↗
                      </a>
                    </div>
                    <input
                      type="text"
                      value={quickTursoUrl}
                      onChange={(e) => setQuickTursoUrl(e.target.value)}
                      placeholder="libsql://your-database-name.turso.io"
                      aria-label="Turso Database URL"
                      className="w-full bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-lg px-3 py-2 text-base sm:text-xs font-mono outline-none"
                    />
                    <input
                      type="password"
                      value={quickTursoToken}
                      onChange={(e) => setQuickTursoToken(e.target.value)}
                      placeholder="Turso Auth Token (eyJ…)"
                      aria-label="Turso Auth Token"
                      className="w-full bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-lg px-3 py-2 text-base sm:text-xs font-mono outline-none"
                    />
                    <input
                      type="password"
                      value={quickPassphrase}
                      onChange={(e) => setQuickPassphrase(e.target.value)}
                      placeholder="Vault Encryption Passphrase (AES-256-GCM)"
                      aria-label="Vault Encryption Passphrase"
                      className="w-full bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-lg px-3 py-2 text-base sm:text-xs font-mono outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveQuickTurso()}
                      disabled={isProcessing}
                      className="w-full py-2 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs transition-colors"
                    >
                      Save BYOK Turso Settings
                    </button>
                  </div>
                )}

                {/* Unlock Protection Selector */}
                <div className="p-3.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-faint)] flex items-center gap-1.5">
                      <Lock className="w-3 h-3 text-purple-400" aria-hidden="true" />
                      <span>QR Unlock Secret (AES-256-GCM)</span>
                    </span>
                    <span className="text-[10px] font-mono text-emerald-400">600k PBKDF2</span>
                  </div>

                  <div
                    role="group"
                    aria-label="Pairing unlock key mode"
                    className="grid grid-cols-3 gap-1.5 text-[11px]"
                  >
                    {(
                      [
                        { id: 'strong16', label: 'Strong 16-Char', sub: '~80-bit auto' },
                        { id: 'custom', label: 'Custom 12+', sub: 'Your phrase' },
                        { id: 'pin6', label: '6-Digit PIN', sub: 'Quick scan' },
                      ] as const
                    ).map((opt) => {
                      const active = unlockMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectUnlockMode(opt.id)}
                          className={`touch-target sm:min-h-0 px-2 py-2 rounded-xl border text-center transition-all ${
                            active
                              ? 'bg-purple-950/70 border-purple-500 text-white font-semibold shadow-sm'
                              : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                          }`}
                        >
                          <div className="leading-tight">{opt.label}</div>
                          <div className="text-[10px] font-mono opacity-75 mt-0.5">{opt.sub}</div>
                        </button>
                      );
                    })}
                  </div>

                  {unlockMode === 'custom' ? (
                    <div className="space-y-1">
                      <div className="relative">
                        <input
                          type={showCustomSecret ? 'text' : 'password'}
                          value={customSecret}
                          onChange={(e) => {
                            setCustomSecret(e.target.value);
                            if (encryptedToken) setEncryptedToken('');
                          }}
                          minLength={MIN_CUSTOM_LENGTH}
                          placeholder="Enter at least 12 characters…"
                          aria-label="Custom pairing passphrase (minimum 12 characters)"
                          className="w-full bg-[var(--bg-secondary)] text-[var(--text-normal)] border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-lg pl-3 pr-9 py-2 font-mono text-base sm:text-xs outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCustomSecret((s) => !s)}
                          aria-label={showCustomSecret ? 'Hide custom passphrase' : 'Show custom passphrase'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-normal)]"
                        >
                          {showCustomSecret ? <EyeOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                        </button>
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className={customLen >= MIN_CUSTOM_LENGTH ? 'text-emerald-400' : 'text-amber-300'}>
                          {customLen >= MIN_CUSTOM_LENGTH
                            ? '✓ Strong length requirement met'
                            : `Minimum ${MIN_CUSTOM_LENGTH} characters required`}
                        </span>
                        <span className="text-[var(--text-faint)]">{customLen} chars</span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
                      <span className="font-mono text-sm sm:text-base font-bold tracking-wider text-amber-200 select-all truncate">
                        {generatedSecret}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={handleRegenerateSecret}
                          aria-label="Generate a new random unlock code"
                          title="Generate new random code"
                          className="p-1.5 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)] transition-colors"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyValue(generatedSecret, 'secret')}
                          aria-label="Copy unlock code"
                          title="Copy unlock code"
                          className="p-1.5 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-amber-300 transition-colors"
                        >
                          {copiedField === 'secret' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <label className="flex items-start gap-2 text-[11px] text-[var(--text-muted)] cursor-pointer select-none pt-0.5">
                    <input
                      type="checkbox"
                      checked={includeExtras}
                      onChange={(e) => {
                        setIncludeExtras(e.target.checked);
                        if (encryptedToken) setEncryptedToken('');
                      }}
                      className="mt-0.5 accent-[var(--accent)] rounded"
                    />
                    <span>
                      Also bundle optional <strong className="text-[var(--text-normal)]">BYOK Gemini API key &amp; theme</strong> inside the encrypted QR
                    </span>
                  </label>
                </div>

                {!encryptedToken || isExpired ? (
                  <button
                    type="button"
                    onClick={() => void handleGenerateEncryptedQr()}
                    disabled={isProcessing}
                    className="touch-target sm:min-h-0 w-full py-3 px-4 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-md transition-all disabled:opacity-50"
                  >
                    {isProcessing ? (
                      <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>
                      {isExpired
                        ? 'QR Expired — Generate Fresh Encrypted QR'
                        : 'Push Vault & Generate Encrypted QR'}
                    </span>
                  </button>
                ) : (
                  <div className="space-y-3">
                    <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-950/40 to-indigo-950/40 border border-purple-500/40 flex flex-col items-center gap-3 text-center">
                      {qrDataUrl && (
                        <div className="bg-white p-2.5 rounded-xl shadow-lg">
                          <img
                            src={qrDataUrl}
                            alt="Encrypted OBSYNC2 pairing QR code"
                            width={208}
                            height={208}
                            className="w-48 h-48 sm:w-52 sm:h-52 block"
                          />
                        </div>
                      )}
                      <div className="space-y-1 max-w-full">
                        <div className="text-[10px] font-mono uppercase tracking-widest text-purple-300">
                          Unlock Code (kept off the QR)
                        </div>
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-amber-950/60 border border-amber-600/40 max-w-full">
                          <span className="font-mono text-sm font-bold tracking-wider text-amber-200 select-all break-all">
                            {unlockMode === 'custom' ? '•••••••••••• (your custom phrase)' : activeUnlockDisplay}
                          </span>
                          <button
                            type="button"
                            onClick={() => void copyValue(activeUnlockDisplay, 'secret')}
                            aria-label="Copy unlock secret"
                            className="p-1 text-amber-300 hover:text-amber-100 shrink-0"
                          >
                            {copiedField === 'secret' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                        <p className="text-[11px] font-mono text-amber-300/90">
                          Expires in {formatCountdown(expiresIn)} • Zero server relay (works offline / across regions)
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void copyValue(magicLinkUrl, 'link')}
                        className="touch-target sm:min-h-0 py-2.5 px-3 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-semibold text-xs flex items-center justify-center gap-1.5"
                      >
                        {copiedField === 'link' ? <Check className="w-4 h-4" aria-hidden="true" /> : <Link2 className="w-4 h-4" aria-hidden="true" />}
                        <span>{copiedField === 'link' ? 'Link Copied!' : 'Copy Encrypted Link'}</span>
                      </button>

                      {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                        <button
                          type="button"
                          onClick={() => void handleNativeShare()}
                          className="touch-target sm:min-h-0 py-2.5 px-3 rounded-xl bg-cyan-950/70 hover:bg-cyan-900/70 border border-cyan-700/50 text-cyan-200 font-semibold text-xs flex items-center justify-center gap-1.5"
                        >
                          <Share2 className="w-4 h-4" aria-hidden="true" />
                          <span>Share Link</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void copyValue(encryptedToken, 'token')}
                          className="touch-target sm:min-h-0 py-2.5 px-3 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium text-xs flex items-center justify-center gap-1.5"
                        >
                          {copiedField === 'token' ? (
                            <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                          ) : (
                            <KeyRound className="w-4 h-4" aria-hidden="true" />
                          )}
                          <span>{copiedField === 'token' ? 'Key Copied!' : 'Copy OBSYNC2 Key'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: RECEIVE / IN-APP QR SCANNER */}
            {activeTab === 'receive' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsScannerOpen(true)}
                    className="touch-target sm:min-h-0 py-3 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-md transition-all"
                  >
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    <span>Scan QR with Camera</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => qrImageInputRef.current?.click()}
                    disabled={isProcessing}
                    className="touch-target sm:min-h-0 py-3 px-4 rounded-xl bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-semibold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <ImageUp className="w-4 h-4 text-purple-400" aria-hidden="true" />
                    <span>Upload QR Image</span>
                  </button>
                  <input
                    ref={qrImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleUploadQrImage(e)}
                    className="hidden"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="sync-code-input" className="text-[11px] font-semibold text-[var(--text-faint)] uppercase">
                      Encrypted Pairing Link or OBSYNC2 Key
                    </label>
                    {detectedEncrypted && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-700/50">
                        OBSYNC2 Locked
                      </span>
                    )}
                  </div>
                  <textarea
                    id="sync-code-input"
                    rows={2}
                    value={inputCode}
                    onChange={(e) => setInputCode(e.target.value)}
                    placeholder="Scan a QR above, or paste https://…/#sync=OBSYNC2_…"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full bg-[var(--bg-primary)] text-[var(--text-normal)] border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-xl px-3 py-2 font-mono text-base sm:text-xs outline-none transition-colors resize-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="sync-unlock-input" className="text-[11px] font-semibold text-[var(--text-faint)] uppercase flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-amber-400" aria-hidden="true" />
                    <span>Unlock Code / Passphrase / 6-Digit PIN</span>
                  </label>
                  <div className="relative">
                    <input
                      ref={unlockInputRef}
                      id="sync-unlock-input"
                      type={showUnlockInput ? 'text' : 'password'}
                      value={unlockInput}
                      onChange={(e) => setUnlockInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing && inputCode.trim()) {
                          void handleRedeem();
                        }
                      }}
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="XXXX-XXXX-XXXX-XXXX, custom phrase, or 6-digit PIN"
                      className="w-full bg-[var(--bg-primary)] text-[var(--text-normal)] border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-xl pl-3 pr-9 py-2.5 font-mono text-base sm:text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowUnlockInput((s) => !s)}
                      aria-label={showUnlockInput ? 'Hide unlock code' : 'Show unlock code'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-normal)]"
                    >
                      {showUnlockInput ? <EyeOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleRedeem()}
                  disabled={isProcessing || !inputCode.trim()}
                  className="touch-target sm:min-h-0 w-full py-3 px-4 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg transition-all disabled:opacity-50"
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Decrypting &amp; Pulling Vault…</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" aria-hidden="true" />
                      <span>Decrypt &amp; Pair Vault</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Zero-Server Offline Encrypted Vault File Transfer (.vaultsync) */}
            {(onExportVaultFile || onImportVaultFile) && (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[var(--text-normal)] flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                    <span>Offline Encrypted Archive (No Turso Needed)</span>
                  </span>
                  <span className="text-[10px] font-mono text-[var(--text-faint)]">.vaultsync</span>
                </div>
                <input
                  type="password"
                  value={filePassphrase}
                  onChange={(e) => setFilePassphrase(e.target.value)}
                  placeholder="Passphrase to encrypt/decrypt .vaultsync file"
                  aria-label="Passphrase for offline vaultsync file"
                  className="w-full bg-[var(--bg-primary)] text-[var(--text-normal)] border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-lg px-3 py-2 font-mono text-base sm:text-xs outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  {onExportVaultFile && (
                    <button
                      type="button"
                      onClick={() => void handleExportOfflineFile()}
                      disabled={isProcessing}
                      className="touch-target sm:min-h-0 py-2 px-3 rounded-xl bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      <FileDown className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
                      <span>Export .vaultsync</span>
                    </button>
                  )}
                  {onImportVaultFile && (
                    <>
                      <button
                        type="button"
                        onClick={() => vaultFileInputRef.current?.click()}
                        disabled={isProcessing}
                        className="touch-target sm:min-h-0 py-2 px-3 rounded-xl bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <FileUp className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        <span>Import .vaultsync</span>
                      </button>
                      <input
                        ref={vaultFileInputRef}
                        type="file"
                        accept=".vaultsync,.json"
                        onChange={(e) => void handleImportOfflineFile(e)}
                        className="hidden"
                      />
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <QrScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onDetected={handleQrValueCaptured}
      />
    </>
  );
};
