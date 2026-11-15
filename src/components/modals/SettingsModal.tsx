'use client';

import React from 'react';
import { 
  X, 
  Palette, 
  Type, 
  Trash2, 
  Download, 
  Check, 
  Moon, 
  Sun,
  HardDrive
} from 'lucide-react';
import { WorkspaceSettings } from '@/types/workspace';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: WorkspaceSettings;
  onUpdateSettings: (newSettings: WorkspaceSettings) => void;
  onClearAllData: () => void;
  onExportVaultZip: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onClearAllData,
  onExportVaultZip
}) => {
  if (!isOpen) return null;

  const themes: { id: WorkspaceSettings['theme']; label: string; bg: string; accent: string }[] = [
    { id: 'obsidian-dark', label: 'Obsidian Dark', bg: '#16161a', accent: '#7c3aed' },
    { id: 'obsidian-oled', label: 'Obsidian OLED', bg: '#000000', accent: '#9333ea' },
    { id: 'nord', label: 'Nord Polar', bg: '#2e3440', accent: '#88c0d0' },
    { id: 'dracula', label: 'Dracula', bg: '#282a36', accent: '#ff79c6' },
    { id: 'paper', label: 'Warm Sepia', bg: '#f6efe0', accent: '#b45309' },
    { id: 'light', label: 'Clean Light', bg: '#f8f9fa', accent: '#6d28d9' }
  ];

  const handleThemeSelect = (themeId: WorkspaceSettings['theme']) => {
    document.documentElement.setAttribute('data-theme', themeId);
    onUpdateSettings({ ...settings, theme: themeId });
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
        className="w-full max-w-lg bg-[var(--surface-pane)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-purple-400" />
            <h2 className="text-base font-bold text-[var(--text-normal)]">Preferences & Vault Settings</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6 text-xs max-h-[75vh] overflow-y-auto">
          {/* THEMES */}
          <div className="space-y-3">
            <div className="font-semibold text-xs text-[var(--text-faint)] uppercase tracking-wider">
              Color Scheme & Theme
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

          {/* STORAGE & DATA */}
          <div className="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
            <div className="font-semibold text-xs text-[var(--text-faint)] uppercase tracking-wider">
              Vault & Storage Management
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

              <button
                onClick={() => {
                  if (confirm("Are you sure you want to clear all local library books and vault notes?")) {
                    onClearAllData();
                    onClose();
                  }
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-950/20 hover:bg-rose-950/40 border border-rose-900/30 flex items-center justify-between text-rose-300 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-rose-400" />
                  <span>Clear All Local Library Data</span>
                </div>
                <span className="text-[11px] opacity-70">Reset Library</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
