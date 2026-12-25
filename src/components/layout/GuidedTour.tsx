'use client';

import React, { useEffect, useRef, useState } from 'react';
import { 
  Sparkles, 
  BookOpen, 
  Headphones, 
  FileText, 
  Feather,
  ArrowRight, 
  Check, 
  X,
  Upload,
  HardDrive
} from 'lucide-react';

interface GuidedTourProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadDemoData: () => void;
  onOpenImportModal: () => void;
}

export const GuidedTour: React.FC<GuidedTourProps> = ({
  isOpen,
  onClose,
  onLoadDemoData,
  onOpenImportModal
}) => {
  const [currentStep, setCurrentStep] = useState(0);
  const nextButtonRef = useRef<HTMLButtonElement>(null);

  const steps = [
    {
      title: "Welcome to Lunaris & Solis",
      badge: "Day / Night Loop",
      icon: <Sparkles className="w-5 h-5 text-purple-400" />,
      content: (
        <div className="space-y-2">
          <p>
            A calm, bidirectional reading-and-writing rhythm: <strong>read at night in Lunaris ☾, write in the morning in Solis ☀</strong> — or in whichever order you work.
          </p>
          <ul className="list-disc list-inside text-[var(--text-muted)] space-y-1">
            <li><strong>Multi-Format Reader:</strong> EPUB, PDF, Audiobooks, Comics (CBZ), RSS Podcasts, and plain Markdown.</li>
            <li><strong>Local-First &amp; Offline:</strong> Works 100% offline via Service Worker &amp; IndexedDB, with optional encrypted Turso sync.</li>
            <li><strong>Messy Vault:</strong> Open Markdown notes, <code className="text-purple-300">[[wikilinks]]</code>, and <code className="text-purple-300">#tags</code> in a flat, search-first stream — zero folder anxiety.</li>
          </ul>
        </div>
      )
    },
    {
      title: "Multi-Format Reading Engines",
      badge: "Readers",
      icon: <BookOpen className="w-5 h-5 text-emerald-400" />,
      content: (
        <div className="space-y-2">
          <p>
            Experience tailored reading interfaces designed for each book format:
          </p>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="p-2 rounded bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
              <span className="font-semibold text-emerald-400 block mb-0.5">EPUB Reader</span>
              Reflowable chapters, typography controls (fonts, margins, spacing), and chapter navigation.
            </div>
            <div className="p-2 rounded bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
              <span className="font-semibold text-rose-400 block mb-0.5">PDF Engine</span>
              Vector canvas rendering, page thumbnail navigation, text zoom, and annotations.
            </div>
            <div className="p-2 rounded bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
              <span className="font-semibold text-cyan-400 block mb-0.5">Comic & Manga (CBZ)</span>
              ZIP image extraction, natural page sequencing, and double-page spread mode.
            </div>
            <div className="p-2 rounded bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
              <span className="font-semibold text-purple-400 block mb-0.5">Markdown & Text</span>
              Instant rendering with task lists, math, and code syntax blocks.
            </div>
          </div>
        </div>
      )
    },
    {
      title: "Audiobooks & Synced Transcripts",
      badge: "Deep Dive Audio",
      icon: <Headphones className="w-5 h-5 text-amber-400" />,
      content: (
        <div className="space-y-2">
          <p>
            Audiobooks and RSS podcasts come alive with interactive, synced transcripts:
          </p>
          <ul className="list-disc list-inside text-[var(--text-muted)] space-y-1">
            <li><strong>Interactive Transcripts:</strong> Click any word or cue in the transcript to jump audio playback instantly to that timestamp.</li>
            <li><strong>1-Click Quote Extraction:</strong> Highlight a spoken quote and capture it into your Messy Vault with a <code className="text-purple-300">[[BookTitle#t=mm:ss]]</code> backlink!</li>
            <li><strong>Built-in Text-to-Speech:</strong> Listen to any EPUB or PDF book using browser speech synthesis with word follow-along.</li>
            <li><strong>Media Controls:</strong> Pitch-preserved speeds (0.5x - 2.5x), sleep timers, and MediaSession lockscreen integration.</li>
          </ul>
        </div>
      )
    },
    {
      title: "Split Capture & Messy Vault",
      badge: "Messy Vault",
      icon: <FileText className="w-5 h-5 text-sky-400" />,
      content: (
        <div className="space-y-2">
          <p>
            Capture rough thoughts while you read—no folder trees or rigid taxonomy required:
          </p>
          <ul className="list-disc list-inside text-[var(--text-muted)] space-y-1">
            <li><strong>Split View Mode:</strong> Read on the left pane while jotting quick reflections in the right Markdown editor.</li>
            <li><strong>Open Markdown Links:</strong> Type <code className="text-purple-300">[[Note Title]]</code> to connect ideas across books and rough drafts.</li>
            <li><strong>Callouts &amp; Tags:</strong> Standard <code className="text-purple-300">&gt; [!NOTE]</code>, <code className="text-purple-300">&gt; [!QUOTE]</code>, and <code className="text-purple-300">#tags</code> keep your stream searchable.</li>
            <li><strong>Plain-Text Portability:</strong> Connect a local folder or export anytime as standard <code className="text-purple-300">.md</code> files.</li>
          </ul>
        </div>
      )
    },
    {
      title: "Solis Writing Studio & Reflections",
      badge: "Writing Coach",
      icon: <Feather className="w-5 h-5 text-amber-400" />,
      content: (
        <div className="space-y-2">
          <p>
            Turn everything you read into sharper writing—100% offline and time/date aware:
          </p>
          <ul className="list-disc list-inside text-[var(--text-muted)] space-y-1">
            <li><strong>1-Tap Book Reflections:</strong> Swap straight from any book or highlighted passage in Lunaris into a ready-to-write Solis reflection draft.</li>
            <li><strong>RPG Levels &amp; 4 Craft Pillars:</strong> Earn XP to climb from Novice Scribe to Grand Laureate while leveling Clarity, Cadence, Voice, and Volume individually.</li>
            <li><strong>Vault Sync:</strong> Rated drafts save as Markdown with YAML frontmatter, link to your books via <code className="text-purple-300">[[wikilinks]]</code>, and feed your unified Reading + Writing streak.</li>
          </ul>
        </div>
      )
    },
    {
      title: "Get Started Now!",
      badge: "Ready",
      icon: <Sparkles className="w-5 h-5 text-pink-400" />,
      content: (
        <div className="space-y-3">
          <p>
            You can start with a fresh blank library or load the interactive demo suite to explore all features immediately:
          </p>
          <div className="flex flex-col gap-2 pt-1">
            <button
              onClick={() => {
                onLoadDemoData();
                onClose();
              }}
              className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-medium text-xs flex items-center justify-center gap-2 hover:opacity-95 shadow-md"
            >
              <Sparkles className="w-4 h-4" />
              <span>Load Interactive Examples (EPUB, PDF, Audio + Transcripts)</span>
            </button>
            <button
              onClick={() => {
                onClose();
                onOpenImportModal();
              }}
              className="w-full py-2.5 px-4 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-[var(--text-normal)] font-medium text-xs flex items-center justify-center gap-2 border border-[var(--border-subtle)]"
            >
              <Upload className="w-4 h-4" />
              <span>Import My Own Files (Clean Slate)</span>
            </button>
          </div>
        </div>
      )
    }
  ];

  useEffect(() => {
    if (isOpen) {
      setCurrentStep(0);
      setTimeout(() => {
        nextButtonRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const current = steps[currentStep];
  const isLast = currentStep === steps.length - 1;

  return (
    <div 
      className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div 
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-step-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[var(--surface-pane)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200"
      >
        {/* Top Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
              {current.icon}
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-[var(--accent)] tracking-wider">
                {current.badge} • Step {currentStep + 1} of {steps.length}
              </div>
              <h2 id="tour-step-title" className="text-base font-bold text-[var(--text-normal)]">
                {current.title}
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
            title="Close Tour"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-6 text-xs text-[var(--text-normal)] leading-relaxed min-h-[220px] flex flex-col justify-between">
          {current.content}
        </div>

        {/* Footer Navigation */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
          {/* Step dots */}
          <div className="flex items-center gap-1.5">
            {steps.map((_, idx) => (
              <div
                key={idx}
                onClick={() => setCurrentStep(idx)}
                className={`h-1.5 rounded-full cursor-pointer transition-all ${
                  idx === currentStep ? 'w-5 bg-[var(--accent)]' : 'w-1.5 bg-[var(--border-focus)]'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {currentStep > 0 && (
              <button
                onClick={() => setCurrentStep(prev => prev - 1)}
                className="px-3 py-1.5 rounded-lg text-xs text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]"
              >
                Back
              </button>
            )}

            {!isLast ? (
              <button
                ref={nextButtonRef}
                onClick={() => setCurrentStep(prev => prev + 1)}
                className="px-4 py-1.5 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white font-medium text-xs flex items-center gap-1.5 shadow-sm"
              >
                <span>Next</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                ref={nextButtonRef}
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs flex items-center gap-1.5 shadow-sm"
              >
                <span>Done</span>
                <Check className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
