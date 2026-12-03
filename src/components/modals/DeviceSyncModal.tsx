'use client';

import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Smartphone,
  Laptop,
  Copy,
  Check,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  Lock,
  KeyRound,
  Download,
  Share2,
  Sparkles,
  QrCode,
  Database,
  FileDown,
  FileUp,
  Link2
} from 'lucide-react';
import { WorkspaceSettings } from '@/types/workspace';
import { SyncCodePayload } from '@/types/sync';
import {
  getTursoClient,
  createDeviceSyncSession,
  redeemDeviceSyncSession,
  registerRelaySyncSession,
  redeemRelaySyncSession,
  encodeDirectSyncCode,
  decodeDirectSyncCode,
  extractSyncTokenFromInput
} from '@/lib/turso/tursoClient';

interface DeviceSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: WorkspaceSettings;
  onUpdateSettings: (newSettings: WorkspaceSettings) => Promise<void> | void;
  onSyncComplete: () => Promise<void>;
  onPushBeforeSync?: (url: string, token: string, passphrase: string) => Promise<{ success: boolean; message: string }>;
  onExportVaultFile?: (passphrase: string) => Promise<void>;
  onImportVaultFile?: (file: File, passphrase: string) => Promise<{ success: boolean; message: string }>;
  booksCount: number;
  notesCount: number;
  initialCode?: string;
}

const PAIRING_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32 chars (power of 2 -> zero modulo bias)

function generateCryptoToken(length: number): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += PAIRING_ALPHABET[bytes[i] & 31];
  }
  return out;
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
  booksCount,
  notesCount,
  initialCode = ''
}) => {
  const [activeTab, setActiveTab] = useState<'share' | 'receive'>(initialCode ? 'receive' : 'share');
  const [generatedCode, setGeneratedCode] = useState<string>('');
  const [generatedPin, setGeneratedPin] = useState<string>('');
  const [directSyncToken, setDirectSyncToken] = useState<string>('');
  const [magicLinkUrl, setMagicLinkUrl] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [expiresIn, setExpiresIn] = useState<number>(10 * 60);
  const [copiedField, setCopiedField] = useState<'code' | 'pin' | 'link' | 'token' | null>(null);

  // Inline Quick Turso Config state
  const [showTursoConfig, setShowTursoConfig] = useState<boolean>(false);
  const [quickTursoUrl, setQuickTursoUrl] = useState<string>(settings.tursoUrl || '');
  const [quickTursoToken, setQuickTursoToken] = useState<string>(settings.tursoAuthToken || '');
  const [quickPassphrase, setQuickPassphrase] = useState<string>(settings.encryptionPassphrase || '');

  // Receive state
  const [inputCode, setInputCode] = useState<string>(initialCode);
  const [customPassphrase, setCustomPassphrase] = useState<string>('');
  const [filePassphrase, setFilePassphrase] = useState<string>(settings.encryptionPassphrase || '');
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info' | null;
    message: string;
  }>({
    type: null,
    message: ''
  });

  const autoRedeemedCodeRef = useRef<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hasTursoConfig = Boolean(
    settings.tursoUrl?.trim() &&
    settings.tursoAuthToken?.trim() &&
    settings.encryptionPassphrase?.trim()
  );

  // Keep inline fields in sync with settings
  useEffect(() => {
    setQuickTursoUrl(settings.tursoUrl || '');
    setQuickTursoToken(settings.tursoAuthToken || '');
    setQuickPassphrase(settings.encryptionPassphrase || '');
    if (settings.encryptionPassphrase && !filePassphrase) {
      setFilePassphrase(settings.encryptionPassphrase);
    }
  }, [settings.tursoUrl, settings.tursoAuthToken, settings.encryptionPassphrase, filePassphrase]);

  // Sync initialCode if passed (from Magic Link / QR Code scan)
  useEffect(() => {
    if (initialCode && isOpen) {
      setInputCode(initialCode);
      setActiveTab('receive');
      if (autoRedeemedCodeRef.current !== initialCode) {
        autoRedeemedCodeRef.current = initialCode;
        // Auto-redeem direct Magic Link tokens immediately!
        const directCheck = decodeDirectSyncCode(initialCode);
        if (directCheck) {
          void redeemWithInput(initialCode);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode, isOpen]);

  // Countdown timer for generated code
  useEffect(() => {
    if (!generatedCode || expiresIn <= 0) return;
    const interval = setInterval(() => {
      setExpiresIn(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [generatedCode, expiresIn]);

  if (!isOpen) return null;

  const handleSaveQuickTurso = async () => {
    const cleanUrl = quickTursoUrl.trim();
    const cleanToken = quickTursoToken.trim();
    const cleanPass = quickPassphrase.trim();
    if (!cleanUrl || !cleanToken || !cleanPass) {
      setStatusMessage({
        type: 'error',
        message: 'Please fill in Turso Database URL, Auth Token, and Encryption Passphrase.'
      });
      return;
    }

    setIsProcessing(true);
    setStatusMessage({ type: 'info', message: 'Saving Turso E2EE configuration and verifying connection...' });
    try {
      const updated: WorkspaceSettings = {
        ...settings,
        tursoUrl: cleanUrl,
        tursoAuthToken: cleanToken,
        encryptionPassphrase: cleanPass
      };
      await onUpdateSettings(updated);
      setShowTursoConfig(false);
      setStatusMessage({
        type: 'success',
        message: 'Turso E2EE connected! Now tap "Push Library & Generate Sync Code" to pair your devices.'
      });
    } catch (err: any) {
      setStatusMessage({ type: 'error', message: err?.message || 'Could not save Turso configuration.' });
    } finally {
      setIsProcessing(false);
    }
  };

  const hasTursoEndpoint = Boolean(
    (quickTursoUrl || settings.tursoUrl || '').trim() &&
    (quickTursoToken || settings.tursoAuthToken || '').trim()
  );

  // Push latest library to Turso, then generate 6-char Relay Code + Hash Magic Link + QR Code
  const generateNewCode = async () => {
    const activeUrl = (quickTursoUrl || settings.tursoUrl || '').trim();
    const activeToken = (quickTursoToken || settings.tursoAuthToken || '').trim();
    const activePass = (quickPassphrase || settings.encryptionPassphrase || '').trim();

    if (!activeUrl || !activeToken || !activePass) {
      setShowTursoConfig(true);
      setStatusMessage({
        type: 'error',
        message: !activePass && activeUrl && activeToken
          ? 'Turso Edge DB is already connected! Enter a Vault Encryption Passphrase above, then tap Generate.'
          : 'Connect Turso Cloud below first (or use Encrypted File Transfer at the bottom) so your second device has a cloud vault to download from.'
      });
      return;
    }

    setIsProcessing(true);
    setStatusMessage({ type: 'info', message: 'Encrypting & pushing latest books and notes to Turso...' });

    try {
      // Persist credentials/passphrase locally if newly entered
      if (
        activeUrl !== settings.tursoUrl ||
        activeToken !== settings.tursoAuthToken ||
        activePass !== settings.encryptionPassphrase
      ) {
        await onUpdateSettings({
          ...settings,
          tursoUrl: activeUrl,
          tursoAuthToken: activeToken,
          encryptionPassphrase: activePass
        });
        setShowTursoConfig(false);
      }

      // 1. Push latest library metadata + queue encrypted book chunks before pairing
      if (onPushBeforeSync) {
        const pushRes = await onPushBeforeSync(activeUrl, activeToken, activePass);
        if (!pushRes.success) {
          throw new Error(pushRes.message);
        }
      }

      setStatusMessage({ type: 'info', message: 'Generating zero-knowledge pairing code, secret PIN & QR...' });

      // Generate independent CSPRNG lookup code (40-bit) and out-of-band decryption PIN (30-bit)
      const code = `VLT-${generateCryptoToken(4)}-${generateCryptoToken(4)}`;
      const pairingPin = generateCryptoToken(6);

      const payload: SyncCodePayload = {
        version: 1,
        tursoUrl: activeUrl,
        tursoAuthToken: activeToken,
        encryptionPassphrase: activePass,
        createdAt: Date.now(),
        expiresAt: Date.now() + 10 * 60 * 1000,
        librarySummary: {
          booksCount,
          notesCount,
          flashcardsCount: 0
        }
      };

      // 2. Store AES-256-GCM ciphertext encrypted with pairingPin (NEVER with the lookup code)
      const [relayOk, tursoOk] = await Promise.allSettled([
        registerRelaySyncSession(code, payload, pairingPin),
        createDeviceSyncSession(getTursoClient(activeUrl, activeToken), code, payload, pairingPin)
      ]);

      // 3. Build self-contained hash Magic Link (#sync=...) — expires strictly in 10 minutes
      const directToken = encodeDirectSyncCode(payload);
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://lunaris-reader.vercel.app';
      const link = `${origin}/#sync=${directToken}`;

      // 4. Generate offline scannable QR code SVG/DataURL
      const qr = await QRCode.toDataURL(link, {
        width: 220,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#16161a',
          light: '#ffffff'
        }
      });

      setGeneratedCode(code);
      setGeneratedPin(pairingPin);
      setDirectSyncToken(directToken);
      setMagicLinkUrl(link);
      setQrDataUrl(qr);
      setExpiresIn(10 * 60);

      const relayRegistered = relayOk.status === 'fulfilled' && relayOk.value;
      const tursoRegistered = tursoOk.status === 'fulfilled';

      setStatusMessage({
        type: 'success',
        message: relayRegistered || tursoRegistered
          ? 'Library pushed & pairing ready! Scan the QR code, share the Magic Link, or enter both the Sync Code and Pairing PIN.'
          : 'Magic Link & QR Code ready! Scan with your phone camera or copy the Magic Link to pair instantly.'
      });
    } catch (err: any) {
      console.error('Failed to create device sync session', err);
      setStatusMessage({
        type: 'error',
        message: err?.message || 'Failed to push library to Turso. Verify your Turso URL, Auth Token, and Passphrase.'
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const copyValue = async (value: string, field: 'code' | 'pin' | 'link' | 'token') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      setStatusMessage({ type: 'info', message: 'Select and copy the text manually if clipboard access is blocked.' });
    }
  };

  const handleNativeShare = async () => {
    if (!magicLinkUrl || typeof navigator === 'undefined' || !navigator.share) return;
    try {
      await navigator.share({
        title: 'Lunaris — Private Device Sync Link',
        text: 'Open this private link on your other device within 10 minutes to pair your encrypted vault:',
        url: magicLinkUrl
      });
    } catch {
      // User canceled share sheet
    }
  };

  async function redeemWithInput(rawText: string) {
    const rawTrimmed = rawText.trim();
    if (!rawTrimmed) {
      setStatusMessage({
        type: 'error',
        message: 'Paste a Magic Link, a Direct Sync Key, or enter a Sync Code + Pairing PIN.'
      });
      return;
    }

    setIsProcessing(true);
    setStatusMessage({ type: 'info', message: 'Decoding & locating encrypted vault session...' });

    try {
      const extractedToken = extractSyncTokenFromInput(rawTrimmed);
      let resolvedPayload: SyncCodePayload | null = null;

      // 1. First: Try direct self-contained Magic Link / OBSYNC1_ token (checks expiresAt strictly)
      resolvedPayload = decodeDirectSyncCode(extractedToken);

      // 2. Second: Try burn-after-read /api/device-sync relay using separate Pairing PIN
      if (!resolvedPayload) {
        const shortCode = extractedToken.toUpperCase();
        const pairingSecret = customPassphrase.trim().toUpperCase();
        if (!pairingSecret) {
          throw new Error('Enter the 6-character Pairing PIN shown on your other device to decrypt this sync code.');
        }
        try {
          resolvedPayload = await redeemRelaySyncSession(shortCode, pairingSecret);
        } catch {
          // Try exact-case passphrase in case user entered vault passphrase
          try {
            resolvedPayload = await redeemRelaySyncSession(shortCode, customPassphrase.trim());
          } catch {}
        }
      }

      // 3. Third: Try user's personal Turso device_sync_sessions if Turso credentials already exist on this device
      if (!resolvedPayload) {
        const activeTursoUrl = settings.tursoUrl;
        const activeTursoToken = settings.tursoAuthToken;
        if (activeTursoUrl && activeTursoToken && customPassphrase.trim()) {
          const shortCode = extractedToken.toUpperCase();
          const client = getTursoClient(activeTursoUrl, activeTursoToken);
          resolvedPayload = await redeemDeviceSyncSession(client, shortCode, customPassphrase.trim().toUpperCase());
        }
      }

      if (!resolvedPayload || !resolvedPayload.tursoUrl || !resolvedPayload.tursoAuthToken) {
        throw new Error(
          'Sync code not found or expired. Tip: For 100% instant pairing across any network, scan the QR Code or paste the "Magic Link" / "Sync Key" from your primary device.'
        );
      }

      const newSettings: WorkspaceSettings = {
        ...settings,
        tursoUrl: resolvedPayload.tursoUrl.trim(),
        tursoAuthToken: resolvedPayload.tursoAuthToken.trim(),
        encryptionPassphrase:
          resolvedPayload.encryptionPassphrase?.trim() ||
          customPassphrase.trim() ||
          settings.encryptionPassphrase
      };

      await onUpdateSettings(newSettings);

      setStatusMessage({
        type: 'info',
        message: 'Vault credentials paired! Decrypting books, notes, habits & Atelier drafts from Turso...'
      });

      await onSyncComplete();

      setStatusMessage({
        type: 'success',
        message: 'Device paired & synced! Your notes, books, and encrypted cloud files are ready.'
      });

      setTimeout(() => {
        onClose();
      }, 1800);
    } catch (err: any) {
      console.error('Device sync redeem failed:', err);
      setStatusMessage({
        type: 'error',
        message: err?.message || 'Failed to pair device. Try scanning the QR code or pasting the full Magic Link.'
      });
    } finally {
      setIsProcessing(false);
    }
  }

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
        message: 'Encrypted .vaultsync file downloaded! Send it to your phone (AirDrop, WhatsApp, Drive) and import it on the Receive tab.'
      });
    } catch (err: any) {
      setStatusMessage({ type: 'error', message: err?.message || 'Export failed.' });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleImportOfflineFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportVaultFile) return;
    const pass = filePassphrase.trim() || customPassphrase.trim() || settings.encryptionPassphrase?.trim() || '';
    if (!pass) {
      setStatusMessage({ type: 'error', message: 'Enter the passphrase used when exporting the .vaultsync file first.' });
      return;
    }
    setIsProcessing(true);
    try {
      const res = await onImportVaultFile(file, pass);
      setStatusMessage({ type: res.success ? 'success' : 'error', message: res.message });
      if (res.success) {
        setTimeout(() => onClose(), 1800);
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', message: err?.message || 'Could not decrypt .vaultsync file. Check passphrase.' });
    } finally {
      setIsProcessing(false);
    }
  };

  const formatMinutes = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="device-sync-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg bg-[var(--surface-pane)] border-t sm:border border-[var(--border-subtle)] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] animate-in fade-in zoom-in-95"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-purple-950/70 border border-purple-700/50 flex items-center justify-center text-purple-300 shrink-0">
              <Share2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="device-sync-title" className="text-sm sm:text-base font-bold text-[var(--text-normal)] flex items-center gap-2 flex-wrap">
                <span>Cross-Device Sync</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-950 text-cyan-300 border border-cyan-800/40">
                  AES-256 E2EE
                </span>
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                Pair phones, tablets &amp; laptops via QR code, Magic Link, or 6-char code
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Device Sync modal"
            className="p-2 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 sm:px-6 pt-2.5 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('share');
              setStatusMessage({ type: null, message: '' });
            }}
            className={`pb-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-all ${
              activeTab === 'share'
                ? 'border-[var(--accent)] text-[var(--text-normal)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
          >
            <Laptop className="w-3.5 h-3.5 text-purple-400 shrink-0" />
            <span>Share This Device</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('receive');
              setStatusMessage({ type: null, message: '' });
            }}
            className={`pb-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-all ${
              activeTab === 'receive'
                ? 'border-[var(--accent)] text-[var(--text-normal)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>Pair Another Device</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto flex-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {/* Shared Status Banner */}
          {statusMessage.message && (
            <div
              role="status"
              aria-live="polite"
              className={`p-3 rounded-xl text-xs flex items-start gap-2.5 ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/40'
                  : statusMessage.type === 'error'
                  ? 'bg-rose-950/60 text-rose-300 border border-rose-800/40'
                  : 'bg-purple-950/60 text-purple-300 border border-purple-800/40'
              }`}
            >
              {statusMessage.type === 'success' && <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
              {statusMessage.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />}
              {statusMessage.type === 'info' && <RefreshCw className="w-4 h-4 animate-spin text-purple-400 shrink-0 mt-0.5" />}
              <span className="leading-relaxed">{statusMessage.message}</span>
            </div>
          )}

          {/* TAB 1: SHARE THIS DEVICE */}
          {activeTab === 'share' && (
            <div className="space-y-4">
              {/* Cloud Status Bar */}
              <div className="p-3.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-normal)]">
                    {booksCount} {booksCount === 1 ? 'Book' : 'Books'} • {notesCount} {notesCount === 1 ? 'Note' : 'Notes'}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    {hasTursoConfig
                      ? 'Turso Cloud E2EE connected & ready to pair'
                      : hasTursoEndpoint
                      ? 'Turso Cloud DB pre-connected — enter a Vault Encryption Passphrase below'
                      : 'Turso Cloud not connected yet (required for live cloud sync)'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTursoConfig(v => !v)}
                  className={`text-[11px] font-mono px-2.5 py-1 rounded-lg border transition-colors flex items-center gap-1 ${
                    hasTursoConfig
                      ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/40 hover:bg-emerald-900/60'
                      : hasTursoEndpoint
                      ? 'bg-cyan-950/60 text-cyan-300 border-cyan-700/50 hover:bg-cyan-900/60'
                      : 'bg-amber-950/60 text-amber-300 border-amber-700/50 hover:bg-amber-900/60'
                  }`}
                >
                  <Database className="w-3 h-3" />
                  <span>{hasTursoConfig ? 'Turso Ready' : hasTursoEndpoint ? 'Set Passphrase' : 'Configure Turso'}</span>
                </button>
              </div>

              {/* Inline Quick Turso Cloud Setup */}
              {(showTursoConfig || !hasTursoConfig) && (
                <div className="p-4 rounded-xl bg-purple-950/20 border border-purple-700/40 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-purple-200 flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5 text-purple-400" />
                      {hasTursoEndpoint && !showTursoConfig
                        ? 'Set Your Vault Encryption Passphrase'
                        : 'Turso Cloud Vault Credentials'}
                    </span>
                    {hasTursoEndpoint && !showTursoConfig ? (
                      <button
                        type="button"
                        onClick={() => setShowTursoConfig(true)}
                        className="text-[11px] text-cyan-400 hover:underline"
                      >
                        Edit DB Credentials
                      </button>
                    ) : (
                      <a
                        href="https://turso.tech"
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-cyan-400 hover:underline"
                      >
                        Free Turso DB →
                      </a>
                    )}
                  </div>
                  <div className="space-y-2">
                    {(showTursoConfig || !hasTursoEndpoint) && (
                      <>
                        <input
                          type="url"
                          value={quickTursoUrl}
                          onChange={e => setQuickTursoUrl(e.target.value)}
                          placeholder="libsql://your-db-name.turso.io"
                          className="w-full bg-[var(--bg-primary)] text-white border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-lg px-3 py-2 text-base sm:text-xs font-mono outline-none"
                        />
                        <input
                          type="password"
                          value={quickTursoToken}
                          onChange={e => setQuickTursoToken(e.target.value)}
                          placeholder="Turso Auth Token (eyJ...)"
                          className="w-full bg-[var(--bg-primary)] text-white border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-lg px-3 py-2 text-base sm:text-xs font-mono outline-none"
                        />
                      </>
                    )}
                    <input
                      type="password"
                      value={quickPassphrase}
                      onChange={e => setQuickPassphrase(e.target.value)}
                      placeholder="Vault Encryption Passphrase (AES-256-GCM)"
                      className="w-full bg-[var(--bg-primary)] text-white border border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-lg px-3 py-2 text-base sm:text-xs font-mono outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveQuickTurso}
                    disabled={isProcessing}
                    className="w-full py-2.5 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs transition-colors"
                  >
                    {hasTursoEndpoint && !showTursoConfig ? 'Save Vault Passphrase' : 'Save Turso E2EE Settings'}
                  </button>
                </div>
              )}

              {!generatedCode ? (
                <div className="text-center py-4 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-purple-950/50 border border-purple-700/40 flex items-center justify-center mx-auto text-purple-300">
                    <QrCode className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-[var(--text-normal)]">
                      Push Vault &amp; Create Instant Pairing QR / Code
                    </h4>
                    <p className="text-[11px] text-[var(--text-muted)] max-w-sm mx-auto mt-1">
                      Syncs your encrypted books &amp; notes to Turso, then creates a scannable QR code, 1-tap Magic Link, and 6-character code.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={generateNewCode}
                    disabled={isProcessing}
                    className="w-full sm:w-auto px-5 py-3 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-semibold text-xs flex items-center justify-center gap-2 mx-auto shadow-md transition-all disabled:opacity-50"
                  >
                    {isProcessing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>Push Library &amp; Generate Sync Code</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* QR Code + Short Code Card */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-purple-950/40 to-indigo-950/40 border border-purple-500/40 flex flex-col sm:flex-row items-center gap-4">
                    {qrDataUrl && (
                      <div className="bg-white p-2 rounded-xl shadow-lg shrink-0">
                        <img
                          src={qrDataUrl}
                          alt="Scan QR code with your phone camera to sync library"
                          width={148}
                          height={148}
                          className="w-36 h-36 block"
                        />
                      </div>
                    )}

                    <div className="flex-1 text-center sm:text-left space-y-2 min-w-0">
                      <div className="text-[10px] font-mono uppercase tracking-widest text-purple-300">
                        Scan QR or Enter Sync Code + PIN
                      </div>
                      <div className="flex items-center justify-center sm:justify-start gap-2">
                        <span className="font-mono text-lg sm:text-xl font-bold tracking-wider text-white select-all">
                          {generatedCode}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyValue(generatedCode, 'code')}
                          className="p-1.5 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-purple-300 border border-purple-500/30"
                          title="Copy sync code"
                          aria-label="Copy sync code"
                        >
                          {copiedField === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      {generatedPin && (
                        <div className="flex items-center justify-center sm:justify-start gap-2">
                          <span className="text-[10px] font-mono uppercase text-amber-300/90">Secret PIN:</span>
                          <span className="font-mono text-base font-bold tracking-widest text-amber-200 bg-amber-950/50 border border-amber-600/40 px-2 py-0.5 rounded-md select-all">
                            {generatedPin}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyValue(generatedPin, 'pin')}
                            className="p-1.5 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-amber-300 border border-amber-500/30"
                            title="Copy secret pairing PIN"
                            aria-label="Copy secret pairing PIN"
                          >
                            {copiedField === 'pin' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      )}
                      <div className="text-[11px] font-mono text-amber-300/90">
                        Single-use • Expires in {formatMinutes(expiresIn)} (PIN never sent to relay)
                      </div>
                    </div>
                  </div>

                  {/* Primary Share Actions */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => copyValue(magicLinkUrl, 'link')}
                      className="py-2.5 px-3 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-sm"
                    >
                      {copiedField === 'link' ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
                      <span>{copiedField === 'link' ? 'Magic Link Copied!' : 'Copy 1-Tap Magic Link'}</span>
                    </button>

                    {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                      <button
                        type="button"
                        onClick={handleNativeShare}
                        className="py-2.5 px-3 rounded-xl bg-cyan-950/70 hover:bg-cyan-900/70 border border-cyan-700/50 text-cyan-200 font-semibold text-xs flex items-center justify-center gap-1.5"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>Share to Phone</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => copyValue(directSyncToken, 'token')}
                        className="py-2.5 px-3 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium text-xs flex items-center justify-center gap-1.5"
                      >
                        {copiedField === 'token' ? <Check className="w-4 h-4 text-emerald-400" /> : <KeyRound className="w-4 h-4" />}
                        <span>{copiedField === 'token' ? 'Sync Key Copied!' : 'Copy Full Sync Key'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: RECEIVE / PAIR ANOTHER DEVICE */}
          {activeTab === 'receive' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="sync-code-input" className="text-[11px] font-semibold text-[var(--text-faint)] uppercase block">
                  Sync Code, Magic Link, or Direct Sync Key
                </label>
                <textarea
                  id="sync-code-input"
                  rows={2}
                  value={inputCode}
                  onChange={(e) => setInputCode(e.target.value)}
                  placeholder="Enter VLT-XXXX-XXXX, or paste the Magic Link / OBSYNC1_... key"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full bg-[var(--bg-primary)] text-white border-2 border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-xl px-3.5 py-2.5 font-mono text-base sm:text-sm outline-none transition-colors resize-none"
                />
                <p className="text-[11px] text-[var(--text-muted)]">
                  Case-sensitive keys and full <code className="text-purple-300">#sync=</code> links are preserved automatically.
                </p>
              </div>

              <div className="space-y-1">
                <label htmlFor="sync-passphrase-input" className="text-[10px] font-semibold text-[var(--text-faint)] uppercase flex items-center gap-1">
                  <Lock className="w-3 h-3 text-purple-400" />
                  <span>Secret Pairing PIN (Required for Sync Code; optional for Magic Link)</span>
                </label>
                <input
                  id="sync-passphrase-input"
                  type="password"
                  value={customPassphrase}
                  onChange={(e) => setCustomPassphrase(e.target.value)}
                  placeholder="Enter 6-character PIN shown on source device"
                  className="w-full bg-[var(--bg-primary)] text-[var(--text-normal)] border border-[var(--border-subtle)] rounded-lg px-3 py-2 font-mono text-base sm:text-xs focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <button
                type="button"
                onClick={() => redeemWithInput(inputCode)}
                disabled={isProcessing || !inputCode.trim()}
                className="w-full py-3 px-4 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-purple-950/50 transition-all disabled:opacity-50"
              >
                {isProcessing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Pairing &amp; Downloading Library...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Connect &amp; Download Encrypted Library</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Zero-Server Offline Encrypted Vault File Transfer (.vaultsync) */}
          {(onExportVaultFile || onImportVaultFile) && (
            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[var(--text-normal)]">
                  Offline Encrypted File Transfer (No Turso Needed)
                </span>
                <span className="text-[10px] font-mono text-[var(--text-faint)]">.vaultsync</span>
              </div>
              <input
                type="password"
                value={filePassphrase}
                onChange={e => setFilePassphrase(e.target.value)}
                placeholder="Passphrase to encrypt/decrypt .vaultsync file"
                className="w-full bg-[var(--bg-primary)] text-[var(--text-normal)] border border-[var(--border-subtle)] rounded-lg px-3 py-2 font-mono text-base sm:text-xs focus:outline-none focus:border-[var(--accent)]"
              />
              <div className="grid grid-cols-2 gap-2">
                {onExportVaultFile && (
                  <button
                    type="button"
                    onClick={handleExportOfflineFile}
                    disabled={isProcessing}
                    className="py-2.5 px-3 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium text-xs flex items-center justify-center gap-1.5"
                  >
                    <FileDown className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Export File</span>
                  </button>
                )}
                {onImportVaultFile && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".vaultsync,.json"
                      className="hidden"
                      onChange={handleImportOfflineFile}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isProcessing}
                      className="py-2.5 px-3 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium text-xs flex items-center justify-center gap-1.5"
                    >
                      <FileUp className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Import File</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-2.5 bg-[var(--bg-secondary)] border-t border-[var(--border-subtle)] flex items-center justify-between text-[10px] text-[var(--text-faint)] font-mono shrink-0">
          <span>AES-256-GCM Zero-Knowledge</span>
          <span>QR • Magic Link • Relay • File</span>
        </div>
      </div>
    </div>
  );
};
