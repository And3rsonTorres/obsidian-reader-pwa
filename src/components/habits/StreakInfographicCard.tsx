'use client';

import React, { useRef, useState } from 'react';
import { 
  Download, 
  Copy, 
  Check, 
  X, 
  Flame, 
  Sparkles, 
  Trophy, 
  Calendar 
} from 'lucide-react';
import { HabitStats, HabitGoal } from '@/types/habit';

interface StreakInfographicCardProps {
  isOpen: boolean;
  onClose: () => void;
  stats: HabitStats;
  goal: HabitGoal;
  topQuote?: string;
  topBookTitle?: string;
}

export const StreakInfographicCard: React.FC<StreakInfographicCardProps> = ({
  isOpen,
  onClose,
  stats,
  goal,
  topQuote = "You do not rise to the level of your goals. You fall to the level of your systems.",
  topBookTitle = "Atomic Habits"
}) => {
  const [copied, setCopied] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  if (!isOpen) return null;

  const handleDownloadSvg = () => {
    const cardEl = cardRef.current;
    if (!cardEl) return;

    // Create an SVG representation and trigger download
    const svgData = `
      <svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
        <defs>
          <linearGradient id="cardBg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#1e1b4b" />
            <stop offset="50%" stop-color="#16161a" />
            <stop offset="100%" stop-color="#0f0e17" />
          </linearGradient>
          <linearGradient id="accentGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#f59e0b" />
            <stop offset="100%" stop-color="#ec4899" />
          </linearGradient>
        </defs>
        <rect width="600" height="400" rx="28" fill="url(#cardBg)" stroke="#3b3b4f" stroke-width="2"/>
        
        <!-- Header -->
        <text x="40" y="55" fill="#a855f7" font-family="sans-serif" font-size="12" font-weight="bold" letter-spacing="2">◈ OBSIDIAN READER • READING STREAK</text>
        <text x="40" y="115" fill="#ffffff" font-family="sans-serif" font-size="48" font-weight="900">${stats.currentStreak} DAYS</text>
        <text x="260" y="110" fill="#f59e0b" font-family="sans-serif" font-size="28">🔥 STREAK</text>
        
        <!-- Stats pills -->
        <rect x="40" y="145" width="160" height="55" rx="12" fill="#20202d" stroke="#2d2d3f"/>
        <text x="55" y="168" fill="#8e8ea0" font-family="sans-serif" font-size="10">LIFETIME VOLUME</text>
        <text x="55" y="188" fill="#38bdf8" font-family="sans-serif" font-size="16" font-weight="bold">${(stats.totalMinutesAllTime / 60).toFixed(1)} Hours</text>

        <rect x="220" y="145" width="160" height="55" rx="12" fill="#20202d" stroke="#2d2d3f"/>
        <text x="235" y="168" fill="#8e8ea0" font-family="sans-serif" font-size="10">LONGEST STREAK</text>
        <text x="235" y="188" fill="#22c55e" font-family="sans-serif" font-size="16" font-weight="bold">${stats.longestStreak} Days</text>

        <!-- Quote block -->
        <rect x="40" y="225" width="520" height="110" rx="16" fill="#1b1b26" stroke="#4c1d95" stroke-width="1.5"/>
        <text x="65" y="255" fill="#c084fc" font-family="sans-serif" font-size="11" font-weight="bold">TOP HIGHLIGHT OF THE WEEK</text>
        <text x="65" y="285" fill="#f3e8ff" font-family="serif" font-style="italic" font-size="14">"${topQuote.length > 65 ? topQuote.substring(0, 65) + '...' : topQuote}"</text>
        <text x="65" y="315" fill="#a855f7" font-family="sans-serif" font-size="11">— [[${topBookTitle}]]</text>

        <!-- Footer -->
        <text x="40" y="370" fill="#626274" font-family="monospace" font-size="10">Verified Obsidian PKM Knowledge Vault • Zero-Knowledge Encrypted</text>
      </svg>
    `;

    const blob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Obsidian-Reading-Streak-${stats.currentStreak}Days.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyText = () => {
    const text = `🔥 Obsidian Reader Streak: ${stats.currentStreak} Days in a row!\n⏱ ${(stats.totalMinutesAllTime / 60).toFixed(1)} reading hours logged in knowledge vault.\n📖 Top quote: "${topQuote}" — [[${topBookTitle}]]`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
        className="w-full max-w-xl bg-[var(--surface-pane)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-bold text-[var(--text-normal)]">Shareable Streak Infographic Card</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Visual Preview */}
        <div className="p-6 space-y-4">
          <div 
            ref={cardRef}
            className="w-full rounded-2xl bg-gradient-to-br from-indigo-950 via-[#16161a] to-purple-950 border border-purple-500/30 p-6 text-white shadow-2xl space-y-4 relative overflow-hidden"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-purple-400 font-bold">◈</span>
                <span className="font-mono text-[10px] tracking-widest text-purple-300 font-bold uppercase">
                  Obsidian Reader • Streak
                </span>
              </div>
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800/40">
                Verified Vault
              </span>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="text-4xl font-extrabold text-white tracking-tight">{stats.currentStreak} DAYS</span>
              <span className="text-xl font-bold text-amber-400 flex items-center gap-1">
                <span>🔥</span> Streak
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
                <div className="text-[10px] text-[var(--text-faint)] uppercase">Lifetime Volume</div>
                <div className="text-base font-bold text-sky-400">{(stats.totalMinutesAllTime / 60).toFixed(1)} Hours</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
                <div className="text-[10px] text-[var(--text-faint)] uppercase">Longest Streak</div>
                <div className="text-base font-bold text-emerald-400">{stats.longestStreak} Days</div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-purple-950/30 border border-purple-500/30 space-y-1">
              <div className="text-[10px] font-mono text-purple-300 font-bold uppercase tracking-wider">
                Weekly Highlight
              </div>
              <p className="font-serif italic text-xs text-purple-100">
                "{topQuote}"
              </p>
              <div className="text-[10px] text-purple-400 font-mono">
                — [[{topBookTitle}]]
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3 pt-2">
            <button
              onClick={handleDownloadSvg}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-medium text-xs flex items-center justify-center gap-2 shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>Download Infographic Image</span>
            </button>

            <button
              onClick={handleCopyText}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-[var(--text-normal)] font-medium text-xs flex items-center justify-center gap-2 border border-[var(--border-subtle)]"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Copied Streak to Clipboard!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copy Stats Text</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
