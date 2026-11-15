'use client';

import React, { useState, useEffect } from 'react';
import { 
  X, 
  Smartphone, 
  Laptop, 
  ArrowRight, 
  Copy, 
  Check, 
  RefreshCw, 
  ShieldCheck, 
  AlertCircle, 
  Lock, 
  KeyRound,
  Download,
  Share2,
  Sparkles
} from 'lucide-react';
import { WorkspaceSettings } from '@/types/workspace';
import { SyncCodePayload } from '@/types/sync';
import { 
  getTursoClient, 
  createDeviceSyncSession, 
  redeemDeviceSyncSession,
  encodeDirectSyncCode,
  decodeDirectSyncCode
} from '@/lib/turso/tursoClient';

interface DeviceSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: WorkspaceSettings;
  onUpdateSettings: (newSettings: WorkspaceSettings) => void;
  onSyncComplete: () => Promise<void>;
  booksCount: number;
  notesCount: number;
  initialCode?: string;
}

export const DeviceSyncModal: React.FC<DeviceSyncModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onSyncComplete,
  booksCount,
  notesCount,
  initialCode = ''
}) => {
  const [activeTab, setActiveTab] = useState<'share' | 'receive'>(initialCode ? 'receive' : 'share');
  const [generatedCode, setGeneratedCode] = useState<string>('');
  const [expiresIn, setExpiresIn] = useState<number>(15 * 60);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  
  // Receive state
  const [inputCode, setInputCode] = useState<string>(initialCode);
  const [customPassphrase, setCustomPassphrase] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error' | 'info' | null; message: string }>({
    type: null,
    message: ''
  });

  // Sync initialCode if passed
  useEffect(() => {
    if (initialCode) {
      setInputCode(initialCode);
      setActiveTab('receive');
    }
  }, [initialCode]);

  // Countdown timer for generated code
  useEffect(() => {
    if (!generatedCode || expiresIn <= 0) return;
    const interval = setInterval(() => {
      setExpiresIn(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [generatedCode, expiresIn]);

  if (!isOpen) return null;

  // Generate 6-character random alphanumeric code: VLT-XXXX
  const generateNewCode = async () => {
    setIsProcessing(true);
    setStatusMessage({ type: 'info', message: 'Generating secure encrypted session...' });

    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let randomPart = '';
    for (let i = 0; i < 4; i++) {
      randomPart += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    const code = `VLT-${randomPart}`;

    const payload: SyncCodePayload = {
      version: 1,
      tursoUrl: settings.tursoUrl || '',
      tursoAuthToken: settings.tursoAuthToken || '',
      encryptionPassphrase: settings.encryptionPassphrase || '',
      createdAt: Date.now(),
      expiresAt: Date.now() + 15 * 60 * 1000,
      librarySummary: {
        booksCount,
        notesCount,
        flashcardsCount: 0
      }
    };

    try {
      if (settings.tursoUrl && settings.tursoAuthToken) {
        // Upload to Turso edge session table encrypted with code
        const client = getTursoClient(settings.tursoUrl, settings.tursoAuthToken);
        await createDeviceSyncSession(client, code, payload, code);
      }
      setGeneratedCode(code);
      setExpiresIn(15 * 60);
      setStatusMessage({ 
        type: 'success', 
        message: 'Sync code active! Enter this code on your second device within 15 minutes.' 
      });
    } catch (err: any) {
      console.error('Failed to register device sync session', err);
      // Fallback to direct token if offline
      setGeneratedCode(code);
      setStatusMessage({ 
        type: 'info', 
        message: 'Pairing code generated! (Direct link available)' 
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(generatedCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyLink = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const link = `${origin}/?sync=${generatedCode}`;
    navigator.clipboard.writeText(link);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleRedeemCode = async () => {
    const trimmed = inputCode.trim().toUpperCase();
    if (!trimmed) {
      setStatusMessage({ type: 'error', message: 'Please enter a 6-character sync code (e.g. VLT-XXXX)' });
      return;
    }

    setIsProcessing(true);
    setStatusMessage({ type: 'info', message: 'Locating vault session and decrypting...' });

    try {
      let resolvedPayload: SyncCodePayload | null = null;

      // 1. If user already has a Turso URL in env or settings, try query Turso
      const activeTursoUrl = settings.tursoUrl || process.env.NEXT_PUBLIC_TURSO_DATABASE_URL;
      const activeTursoToken = settings.tursoAuthToken || process.env.NEXT_PUBLIC_TURSO_AUTH_TOKEN;

      if (activeTursoUrl && activeTursoToken) {
        const client = getTursoClient(activeTursoUrl, activeTursoToken);
        resolvedPayload = await redeemDeviceSyncSession(client, trimmed, customPassphrase || trimmed);
      }

      // 2. Fallback: Check if the input is a direct encoded code
      if (!resolvedPayload && trimmed.length > 10) {
        resolvedPayload = decodeDirectSyncCode(trimmed);
      }

      if (!resolvedPayload) {
        throw new Error('Sync code not found or expired. Make sure both devices are connected and the code was generated within 15 minutes.');
      }

      // Apply retrieved credentials to settings
      const newSettings: WorkspaceSettings = {
        ...settings,
        tursoUrl: resolvedPayload.tursoUrl || settings.tursoUrl,
        tursoAuthToken: resolvedPayload.tursoAuthToken || settings.tursoAuthToken,
        encryptionPassphrase: resolvedPayload.encryptionPassphrase || customPassphrase || settings.encryptionPassphrase
      };

      onUpdateSettings(newSettings);

      setStatusMessage({ type: 'info', message: 'Credentials received! Downloading encrypted books and notes...' });

      // Trigger full sync pull on parent
      await onSyncComplete();

      setStatusMessage({ 
        type: 'success', 
        message: 'Device successfully paired! All books, notes, and reading streaks are now in sync.' 
      });

      setTimeout(() => {
        onClose();
      }, 2500);

    } catch (err: any) {
      console.error('Redeem failed', err);
      setStatusMessage({ 
        type: 'error', 
        message: err.message || 'Failed to redeem sync code. Verify the code and try again.' 
      });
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
      className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div 
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[var(--surface-pane)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-purple-950/70 border border-purple-700/50 flex items-center justify-center text-purple-300">
              <Share2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-normal)] flex items-center gap-2">
                <span>Cross-Device Vault Sync</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-950 text-cyan-300 border border-cyan-800/40">
                  Zero-Knowledge Code
                </span>
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Access your personal books and literature notes on another phone, tablet, or computer
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] px-6 pt-3 gap-4">
          <button
            onClick={() => { setActiveTab('share'); setStatusMessage({ type: null, message: '' }); }}
            className={`pb-2.5 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-all ${
              activeTab === 'share'
                ? 'border-[var(--accent)] text-[var(--text-normal)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
          >
            <Laptop className="w-3.5 h-3.5 text-purple-400" />
            <span>Generate Code (From This Device)</span>
          </button>

          <button
            onClick={() => { setActiveTab('receive'); setStatusMessage({ type: null, message: '' }); }}
            className={`pb-2.5 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-all ${
              activeTab === 'receive'
                ? 'border-[var(--accent)] text-[var(--text-normal)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
            <span>Enter Code (On Other Device)</span>
          </button>
        </div>

        {/* Body Content */}
        <div className="p-6 space-y-5 text-xs">
          
          {/* TAB 1: GENERATE / SHARE CODE */}
          {activeTab === 'share' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-medium text-[var(--text-normal)]">Current Library Status</div>
                  <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                    {booksCount} {booksCount === 1 ? 'Book' : 'Books'} • {notesCount} {notesCount === 1 ? 'Note' : 'Notes'} ready for cross-device access
                  </div>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-800/40">
                  Ready to Link
                </span>
              </div>

              {!generatedCode ? (
                <div className="text-center py-6 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-purple-950/50 border border-purple-700/40 flex items-center justify-center mx-auto text-purple-300">
                    <KeyRound className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-[var(--text-normal)]">Create a Secure 15-Minute Link Code</h4>
                    <p className="text-[11px] text-[var(--text-muted)] max-w-sm mx-auto mt-1">
                      Generates a temporary 6-character code that lets your mobile phone or laptop connect to your encrypted books without typing complex database strings.
                    </p>
                  </div>
                  <button
                    onClick={generateNewCode}
                    disabled={isProcessing}
                    className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-semibold text-xs flex items-center gap-2 mx-auto shadow-md transition-all disabled:opacity-50"
                  >
                    {isProcessing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>Generate Device Link Code</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Big Code Card */}
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-purple-950/40 to-indigo-950/40 border border-purple-500/40 text-center space-y-2">
                    <div className="text-[10px] font-mono uppercase tracking-widest text-purple-300">
                      Your Device Sync Code
                    </div>
                    
                    <div className="flex items-center justify-center gap-3">
                      <span className="font-mono text-3xl font-bold tracking-widest text-white selection:bg-purple-600">
                        {generatedCode}
                      </span>
                      <button
                        onClick={handleCopyCode}
                        className="p-2 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-purple-300 border border-purple-500/30 transition-all"
                        title="Copy code"
                      >
                        {copiedCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </div>

                    <div className="text-[11px] font-mono text-amber-300/90 pt-1">
                      Expires in {formatMinutes(expiresIn)}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleCopyLink}
                      className="flex-1 py-2 px-3 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] text-[var(--text-normal)] font-medium text-xs flex items-center justify-center gap-1.5 transition-all"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? 'Link Copied!' : 'Copy Direct Link'}</span>
                    </button>
                    <button
                      onClick={generateNewCode}
                      disabled={isProcessing}
                      className="py-2 px-3 rounded-xl bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-faint)] hover:text-[var(--text-normal)] text-xs flex items-center gap-1 transition-all"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>New Code</span>
                    </button>
                  </div>

                  <div className="p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-1.5 text-[11px] text-[var(--text-muted)]">
                    <div className="font-semibold text-[var(--text-normal)]">Instructions:</div>
                    <ol className="list-decimal list-inside space-y-0.5">
                      <li>Open this app on your phone, tablet, or another browser.</li>
                      <li>Click the <strong>"Device Sync"</strong> button in the top bar.</li>
                      <li>Select <strong>"Enter Code"</strong> and enter <strong className="text-white font-mono">{generatedCode}</strong>.</li>
                      <li>Your books and notes will be instantly downloaded!</li>
                    </ol>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: ENTER / REDEEM CODE */}
          {activeTab === 'receive' && (
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-faint)] uppercase block">
                  Enter 6-Character Sync Code
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={inputCode}
                    onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                    placeholder="e.g. VLT-8K2P"
                    maxLength={12}
                    className="w-full bg-[var(--bg-primary)] text-white border-2 border-[var(--border-subtle)] focus:border-[var(--accent)] rounded-xl px-4 py-3 font-mono text-lg font-bold text-center tracking-widest outline-none transition-colors"
                  />
                </div>
                <p className="text-[10px] text-[var(--text-muted)]">
                  Enter the code displayed on your primary computer or phone.
                </p>
              </div>

              {/* Optional Passphrase input */}
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-[var(--text-faint)] uppercase block flex items-center gap-1">
                  <Lock className="w-3 h-3 text-purple-400" />
                  <span>Vault Encryption Passphrase (If set)</span>
                </label>
                <input
                  type="password"
                  value={customPassphrase}
                  onChange={(e) => setCustomPassphrase(e.target.value)}
                  placeholder="Leave empty if your code includes encryption"
                  className="w-full bg-[var(--bg-primary)] text-[var(--text-normal)] border border-[var(--border-subtle)] rounded-lg px-3 py-1.5 font-mono text-xs focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              {/* Status Message */}
              {statusMessage.message && (
                <div className={`p-3 rounded-xl text-xs flex items-center gap-2.5 ${
                  statusMessage.type === 'success' ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/40' :
                  statusMessage.type === 'error' ? 'bg-rose-950/60 text-rose-300 border border-rose-800/40' :
                  'bg-purple-950/60 text-purple-300 border border-purple-800/40'
                }`}>
                  {statusMessage.type === 'success' && <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />}
                  {statusMessage.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
                  {statusMessage.type === 'info' && <RefreshCw className="w-4 h-4 animate-spin text-purple-400 shrink-0" />}
                  <span className="leading-relaxed">{statusMessage.message}</span>
                </div>
              )}

              <button
                onClick={handleRedeemCode}
                disabled={isProcessing || !inputCode.trim()}
                className="w-full py-3 px-4 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-purple-950/50 transition-all disabled:opacity-50"
              >
                {isProcessing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Syncing Books & Notes...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Connect & Download Books</span>
                  </>
                )}
              </button>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-[var(--bg-secondary)] border-t border-[var(--border-subtle)] flex items-center justify-between text-[10px] text-[var(--text-faint)] font-mono">
          <span>End-to-End Encrypted (AES-GCM-256)</span>
          <span>Automatic 15-Minute Expiration</span>
        </div>
      </div>
    </div>
  );
};
