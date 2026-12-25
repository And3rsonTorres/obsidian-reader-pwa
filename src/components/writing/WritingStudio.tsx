'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback, useDeferredValue } from 'react';
import {
  Feather,
  Sparkles,
  Trophy,
  Flame,
  Calendar,
  BookOpen,
  Compass,
  Clock,
  CheckCircle2,
  RefreshCw,
  Wand2,
  Eye,
  Edit3,
  Download,
  Award,
  Target,
  Link2,
  ChevronRight,
  Star,
  AlertCircle,
  X,
  Timer,
  Maximize2,
  Play,
  Pause,
  RotateCcw,
  Quote,
  Headphones,
  Plus,
  FileText,
  Printer,
  FileCode2,
  Search,
  Sun,
  Heart,
  ArrowLeft
} from 'lucide-react';
import { Book, BookHighlight, BookQuoteSnippet } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { HabitStats } from '@/types/habit';
import { SolisLogo } from '@/components/common/BrandMark';
import { WarmNoticeStrip } from '@/components/common/WarmNoticeStrip';
import { ConfirmDeleteButton } from '@/components/common/ConfirmDeleteButton';
import { SolisEncouragementCard } from '@/components/writing/SolisEncouragementCard';
import { SolisFocusOverlay } from '@/components/writing/SolisFocusOverlay';
import { pickReadingQuoteForSolis } from '@/lib/readers/quoteExtractor';
import { SolisReflectionPayload } from '@/lib/appLinks';
import { escapeHtml } from '@/lib/security/htmlSanitizer';
import {
  getWipDrafts,
  saveWipDraft,
  deleteWipDraft,
  WritingWipDraft
} from '@/lib/storage/idb';
import {
  OracleFormat,
  OracleMood,
  WritingAnalysis,
  WritingBadge,
  WritingEntry,
  WritingPillar,
  WritingProfile,
  WritingQuest,
} from '@/types/writing';
import {
  analyzeWriting,
  buildStyleFingerprint,
  CRAFT_PRESCRIPTIONS,
  extractWikilinksFromDraft,
  generateWeeklyChallenge,
  tokenizeWords,
} from '@/lib/writing/writingEngine';
import {
  applyEntryToProfile,
  calculateDraftXp,
  formatWritingEntryAsVaultMarkdown,
  generateDailyQuests,
  generateOraclePrompt,
  generateWeeklyAssessmentIcs,
  RANK_TITLES,
  WRITING_BADGES,
  XpBreakdown,
} from '@/lib/writing/gamification';
import {
  buildDraftCompletionPraise,
  buildLiveEncouragementWhisper,
  buildPauseReturnNudge,
  buildWelcomeBackNudge,
  DraftCompletionPraise,
  evaluateWritingMilestone,
  getDailyWriterSpark,
  WritingMilestone,
} from '@/lib/writing/encouragement';
import {
  createInitialTemporalContext,
  formatLocalizedDuration,
  formatLocalTimeFromEpoch,
  formatPlainDateDisplay,
  getLocalTodayIso,
  getTemporalContext,
  TemporalContext,
} from '@/lib/modernWeb';
import { callGeminiProxy } from '@/lib/ai/geminiClient';

interface AiCraftFeedback {
  verdict: string;
  strength: string;
  rewrites: Array<{ before: string; after: string; why: string }>;
  model: string;
}

interface WritingStudioProps {
  books: Book[];
  notes: VaultNote[];
  highlights: BookHighlight[];
  writingEntries: WritingEntry[];
  writingProfile: WritingProfile;
  habitStats: HabitStats;
  geminiApiKey?: string;
  incomingReflection?: SolisReflectionPayload | null;
  onConsumeIncomingReflection?: () => void;
  onBackToLunaris?: () => void;
  onSaveWritingDraft: (params: {
    entry: WritingEntry;
    updatedProfile: WritingProfile;
    vaultNote: VaultNote;
    durationMinutes: number;
  }) => Promise<void>;
  onOpenVaultNote: (noteId: string) => void;
  onToggleStarEntry: (entryId: string) => Promise<void>;
  onDeleteEntry?: (entryId: string) => Promise<void> | void;
  onSprintComplete?: (wordCount: number, minutes: number) => void;
  onExpandToPodcast?: (draft: { id: string; title: string; content: string }) => void;
}

const WORD_GOALS = [50, 100, 150, 250, 500, 1000] as const;

const PILLAR_META: Record<WritingPillar, { label: string; color: string; barColor: string; desc: string }> = {
  clarity: {
    label: 'Clarity',
    color: 'text-sky-400',
    barColor: '#38bdf8',
    desc: 'Active verbs, concise sentences, zero fog',
  },
  cadence: {
    label: 'Cadence',
    color: 'text-amber-400',
    barColor: '#f59e0b',
    desc: 'Sentence burstiness, musical rhythm & contrast',
  },
  voice: {
    label: 'Voice',
    color: 'text-purple-400',
    barColor: '#a855f7',
    desc: 'Lexical richness, sensory depth, crutch freedom',
  },
  volume: {
    label: 'Volume',
    color: 'text-emerald-400',
    barColor: '#10b981',
    desc: 'Consistent words written & vault synthesis links',
  },
};

export const WritingStudio: React.FC<WritingStudioProps> = ({
  books,
  notes,
  highlights,
  writingEntries,
  writingProfile,
  habitStats,
  geminiApiKey,
  incomingReflection,
  onConsumeIncomingReflection,
  onBackToLunaris,
  onSaveWritingDraft,
  onOpenVaultNote,
  onToggleStarEntry,
  onDeleteEntry,
  onSprintComplete,
  onExpandToPodcast,
}) => {
  // Live Temporal clock & date awareness (updates on mount + every 30s and tracks day rollover)
  const [temporalCtx, setTemporalCtx] = useState<TemporalContext>(() => createInitialTemporalContext());

  useEffect(() => {
    const syncClock = () => setTemporalCtx(getTemporalContext(writingProfile.lastWeeklyAssessmentDate));
    syncClock();
    const timer = setInterval(syncClock, 30_000);
    return () => clearInterval(timer);
  }, [writingProfile.lastWeeklyAssessmentDate]);

  // Sub-tab inside Studio: Write & Quests | RPG Mastery & Weekly Trial | Draft Archive
  const [studioTab, setStudioTab] = useState<'studio' | 'mastery' | 'archive'>('studio');

  // Editor state (Clean Slate by default)
  const [draftTitle, setDraftTitle] = useState('');
  const [draftText, setDraftText] = useState('');
  const [wordGoal, setWordGoal] = useState<number>(250);
  const [editorMode, setEditorMode] = useState<'write' | 'lens'>('write');
  const [activeQuest, setActiveQuest] = useState<WritingQuest | null>(null);
  const [isWeeklyTrialMode, setIsWeeklyTrialMode] = useState(false);

  // Gemini 2.5 Flash AI Craft Coach state
  const [aiCoachLoading, setAiCoachLoading] = useState(false);
  const [aiCoachError, setAiCoachError] = useState('');
  const [aiCoachFeedback, setAiCoachFeedback] = useState<AiCraftFeedback | null>(null);
  const [weeklyTimerSec, setWeeklyTimerSec] = useState(600);
  const [weeklyTimerRunning, setWeeklyTimerRunning] = useState(false);

  // Automatic keystroke-driven background time tracking
  const [activeSessionSec, setActiveSessionSec] = useState(0);
  const lastKeystrokeRef = useRef<number>(0);

  // Latest rating + XP celebration state
  const [ratedAnalysis, setRatedAnalysis] = useState<WritingAnalysis | null>(null);
  const [lastXpAward, setLastXpAward] = useState<XpBreakdown | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'editing' | 'saved'>('idle');
  const [toastMessage, setToastMessage] = useState<string>('');
  const toastPopoverRef = useRef<HTMLDivElement>(null);
  const liveAnnouncementRef = useRef<HTMLDivElement>(null);

  // Interactive "Ask Me / Suggest Topic" Oracle Modal (<dialog>)
  const oracleDialogRef = useRef<HTMLDialogElement>(null);
  const [oracleMood, setOracleMood] = useState<OracleMood>('analytical');
  const [oracleFormat, setOracleFormat] = useState<OracleFormat>('vault-synthesis');
  const [oracleReroll, setOracleReroll] = useState(0);

  // Critique Lens DOM ref for CSS Custom Highlight API
  const lensArticleRef = useRef<HTMLDivElement>(null);
  const [supportsCustomHighlights] = useState(
    () => typeof CSS !== 'undefined' && 'highlights' in CSS
  );

  // Derived Style Fingerprint & Daily Quests (automatically date-aware via temporalCtx.todayIso)
  const fingerprint = useMemo(() => buildStyleFingerprint(writingEntries), [writingEntries]);

  const dailyQuests = useMemo(
    () =>
      generateDailyQuests({
        books,
        notes,
        highlights,
        fingerprint,
        completedQuestIds: writingProfile.completedQuestIds,
        dateKey: temporalCtx.todayIso,
      }),
    [books, notes, highlights, fingerprint, writingProfile.completedQuestIds, temporalCtx.todayIso]
  );

  const weeklyChallenge = useMemo(() => generateWeeklyChallenge(fingerprint), [fingerprint]);

  const oracleSuggestion = useMemo(
    () =>
      generateOraclePrompt({
        mood: oracleMood,
        format: oracleFormat,
        books,
        notes,
        highlights,
        rerollIndex: oracleReroll,
      }),
    [oracleMood, oracleFormat, books, notes, highlights, oracleReroll]
  );

  // Live lightweight analysis deferred via useDeferredValue so rapid keystrokes stay smooth (low INP)
  const deferredDraftText = useDeferredValue(draftText);
  const liveWordCount = useMemo(() => tokenizeWords(draftText).length, [draftText]);
  const liveAnalysis = useMemo(() => {
    const wordsCount = tokenizeWords(deferredDraftText).length;
    if (wordsCount < 8) return null;
    return analyzeWriting(deferredDraftText, { userFingerprint: fingerprint });
  }, [deferredDraftText, fingerprint]);

  const activeAnalysis = ratedAnalysis || liveAnalysis;
  const wordGoalPct = Math.min(100, Math.round((liveWordCount / Math.max(1, wordGoal)) * 100));

  // Level progress bar calculation
  const levelProgressPct = useMemo(() => {
    const span = Math.max(1, writingProfile.nextLevelXp - writingProfile.currentLevelFloorXp);
    return Math.min(
      100,
      Math.max(0, Math.round(((writingProfile.totalXp - writingProfile.currentLevelFloorXp) / span) * 100))
    );
  }, [writingProfile]);

  // Background active keystroke timer (ticks 1s only if typed within last 30s)
  useEffect(() => {
    const interval = setInterval(() => {
      if (lastKeystrokeRef.current > 0 && Date.now() - lastKeystrokeRef.current < 30_000) {
        setActiveSessionSec((prev) => prev + 1);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Weekly 10-minute trial countdown
  useEffect(() => {
    if (!weeklyTimerRunning) return;
    const interval = setInterval(() => {
      setWeeklyTimerSec((prev) => {
        if (prev <= 1) {
          setWeeklyTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [weeklyTimerRunning]);

  // Helper: Show top-layer manual popover toast + ariaNotify / ARIA live fallback
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editorTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [sparkOffset, setSparkOffset] = useState(0);
  const [isEncourageDismissed, setIsEncourageDismissed] = useState(false);
  const [latestMilestone, setLatestMilestone] = useState<WritingMilestone | null>(null);
  const [pauseReturnWhisper, setPauseReturnWhisper] = useState<string | null>(null);
  const [lastCompletionPraise, setLastCompletionPraise] = useState<DraftCompletionPraise | null>(null);
  const celebratedMilestonesRef = useRef<Map<string, Set<string>>>(new Map());
  const hiddenSinceRef = useRef<number | null>(null);

  const [wipDrafts, setWipDrafts] = useState<WritingWipDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string>(() => `wip-${Date.now()}`);
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<number | null>(null);
  const wipRestoredRef = useRef(false);

  const [isFocusMode, setIsFocusMode] = useState(false);
  const [sprintPresetMin, setSprintPresetMin] = useState<number>(15);
  const [sprintSecondsLeft, setSprintSecondsLeft] = useState<number>(15 * 60);
  const [sprintRunning, setSprintRunning] = useState(false);

  const [isCitationDrawerOpen, setIsCitationDrawerOpen] = useState(false);
  const [citationTab, setCitationTab] = useState<'highlights' | 'books' | 'notes'>('highlights');
  const [citationQuery, setCitationQuery] = useState('');

  // Pre-seed already-passed milestones when opening/restoring an existing draft so toasts only fire on active writing
  const seedMilestonesForDraft = useCallback((draftId: string, text: string, goal: number) => {
    const wc = tokenizeWords(text).length;
    const set = new Set<string>();
    const pre = evaluateWritingMilestone(wc, goal, set);
    if (pre) pre.newlyCrossedIds.forEach((id) => set.add(id));
    celebratedMilestonesRef.current.set(draftId, set);
  }, []);

  const showToast = useCallback((message: string, opts?: { background?: boolean }) => {
    // Per modern-web-guidance: never surface background toasts while a modal dialog is open
    if (opts?.background && (oracleDialogRef.current?.open || isCitationDrawerOpen)) return;
    setToastMessage(message);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const docAny = document as any;
    if (typeof docAny.ariaNotify === 'function') {
      try { docAny.ariaNotify(message); } catch {}
    } else if (liveAnnouncementRef.current) {
      liveAnnouncementRef.current.textContent = message;
    }

    const pop = toastPopoverRef.current;
    if (pop && typeof pop.showPopover === 'function') {
      try {
        if (pop.matches(':popover-open')) pop.hidePopover();
        pop.showPopover();
        if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
        toastTimeoutRef.current = setTimeout(() => {
          try { if (pop.matches(':popover-open')) pop.hidePopover(); } catch {}
        }, 6500);
      } catch {}
    }
  }, [isCitationDrawerOpen]);

  useEffect(() => () => { if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current); }, []);

  // Derived warm welcome-back nudge, daily spark & live whisper
  const dailySpark = useMemo(() => getDailyWriterSpark(temporalCtx.todayIso, sparkOffset), [temporalCtx.todayIso, sparkOffset]);
  const welcomeNudge = useMemo(
    () => buildWelcomeBackNudge({
      temporalCtx,
      writingEntries,
      wipDrafts,
      habitStats,
      writingProfile,
      currentDraftText: saveStatus === 'saved' ? '' : draftText,
      currentDraftTitle: saveStatus === 'saved' ? '' : draftTitle,
    }),
    [temporalCtx, writingEntries, wipDrafts, habitStats, writingProfile, draftText, draftTitle, saveStatus]
  );
  const liveWhisper = useMemo(() => buildLiveEncouragementWhisper(liveWordCount, wordGoal), [liveWordCount, wordGoal]);

  // Live gentle milestone celebrations (once per draft per milestone)
  useEffect(() => {
    if (liveWordCount < 25) return;
    let set = celebratedMilestonesRef.current.get(activeDraftId);
    if (!set) {
      set = new Set<string>();
      celebratedMilestonesRef.current.set(activeDraftId, set);
    }
    const hit = evaluateWritingMilestone(liveWordCount, wordGoal, set);
    if (!hit) return;
    hit.newlyCrossedIds.forEach((id) => set!.add(id));
    setLatestMilestone(hit.milestone);
    showToast(hit.milestone.toastText, { background: true });
  }, [liveWordCount, wordGoal, activeDraftId, showToast]);

  // Gentle welcome-back whisper on tab return (>30s away) or quiet 90s pause mid-draft
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        hiddenSinceRef.current = Date.now();
      } else if (hiddenSinceRef.current && Date.now() - hiddenSinceRef.current >= 30_000) {
        hiddenSinceRef.current = null;
        if (liveWordCount > 0) setPauseReturnWhisper(buildPauseReturnNudge(liveWordCount, draftTitle));
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [liveWordCount, draftTitle]);

  useEffect(() => {
    if (liveWordCount === 0 || saveStatus === 'saved') return;
    const t = setTimeout(() => setPauseReturnWhisper(buildPauseReturnNudge(liveWordCount, draftTitle)), 90_000);
    return () => clearTimeout(t);
  }, [draftText, liveWordCount, draftTitle, saveStatus]);

  const focusEditor = useCallback(() => {
    setEditorMode('write');
    requestAnimationFrame(() => editorTextareaRef.current?.focus());
  }, []);

  const resetToFreshBlankCanvas = useCallback(() => {
    setActiveDraftId(`wip-${Date.now()}`);
    setDraftTitle('');
    setDraftText('');
    setRatedAnalysis(null);
    setLastXpAward(null);
    setLastCompletionPraise(null);
    setLatestMilestone(null);
    setPauseReturnWhisper(null);
    setActiveQuest(null);
    setIsWeeklyTrialMode(false);
    setLastAutoSavedAt(null);
    setSaveStatus('idle');
    setEditorMode('write');
  }, []);

  const handleStartWarmup = useCallback(() => {
    if (saveStatus === 'saved') {
      resetToFreshBlankCanvas();
    }
    setWordGoal(50);
    focusEditor();
    showToast('☀️ 50-word warm-up set — zero pressure, just let a few honest lines land.');
  }, [focusEditor, resetToFreshBlankCanvas, saveStatus, showToast]);

  const handleStartGentleSprint = useCallback(() => {
    if (saveStatus === 'saved') {
      resetToFreshBlankCanvas();
    }
    setSprintPresetMin(5);
    setSprintSecondsLeft(5 * 60);
    setSprintRunning(true);
    focusEditor();
    showToast('☀️ 5-minute gentle sprint started — write freely and let your inner editor rest.');
  }, [focusEditor, resetToFreshBlankCanvas, saveStatus, showToast]);

  // Cleaner, canvas-first workspace defaults (Quests collapsed everywhere; Scorecard collapsed on mobile, persisted locally)
  const [questsOpen, setQuestsOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = JSON.parse(localStorage.getItem('solis_workspace_layout_v1') || 'null');
      return typeof saved?.questsOpen === 'boolean' ? saved.questsOpen : false;
    } catch {
      return false;
    }
  });
  const [showScorecard, setShowScorecard] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = JSON.parse(localStorage.getItem('solis_workspace_layout_v1') || 'null');
      return typeof saved?.showScorecard === 'boolean' ? saved.showScorecard : window.innerWidth >= 768;
    } catch {
      return window.innerWidth >= 768;
    }
  });

  const persistLayout = useCallback((nextQuests: boolean, nextScorecard: boolean) => {
    try {
      localStorage.setItem('solis_workspace_layout_v1', JSON.stringify({ questsOpen: nextQuests, showScorecard: nextScorecard }));
    } catch {}
  }, []);

  // Reading-to-Writing Bridge: pull the latest cached Lunaris quote (or highlight fallback)
  const readingBridge = useMemo(() => pickReadingQuoteForSolis(books, highlights), [books, highlights]);

  // Incoming Lunaris -> Solis book reflection banner & 1-tap starter prompts
  const [activeReflectionBanner, setActiveReflectionBanner] = useState<SolisReflectionPayload | null>(null);
  const processedReflectionKeyRef = useRef<string | null>(null);

  const reflectionStarterPrompts = useMemo(() => {
    if (!activeReflectionBanner) return [];
    if (activeReflectionBanner.quoteText) {
      return [
        { label: 'Why this line stood out', snippet: 'What caught my attention in this passage is ' },
        { label: 'Connect to my life', snippet: 'This reminds me of a moment in my own life: ' },
        { label: 'Push back / question', snippet: 'One question or tension this raises for me is ' },
      ];
    }
    if (activeReflectionBanner.isFinished) {
      return [
        { label: 'What stayed with me', snippet: 'The idea or moment that stayed with me most is ' },
        { label: 'One takeaway worth keeping', snippet: 'If I carry one thing forward from this book, it is ' },
        { label: 'My honest verdict', snippet: 'Looking back after finishing, this book made me feel ' },
      ];
    }
    return [
      { label: 'What surprised me', snippet: 'So far, what surprised me most is ' },
      { label: 'One idea worth keeping', snippet: 'One idea worth holding onto from this section: ' },
      { label: 'Where I think it is going', snippet: 'Right now, I keep thinking about ' },
    ];
  }, [activeReflectionBanner]);

  const handleInsertReflectionStarter = useCallback((snippet: string) => {
    setDraftText((prev) => {
      const sep = prev && !prev.endsWith('\n') ? '\n\n' : '';
      return `${prev}${sep}${snippet}`;
    });
    setSaveStatus('editing');
    setEditorMode('write');
    lastKeystrokeRef.current = Date.now();
    requestAnimationFrame(() => {
      const ta = editorTextareaRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    });
  }, []);

  // Consume incoming reflection from Lunaris cleanly (preserves any existing WIP draft, never overwrites)
  useEffect(() => {
    if (!incomingReflection) return;
    const key = `${incomingReflection.bookTitle}|${incomingReflection.quoteText || ''}|${incomingReflection.resumeSpot || ''}|${incomingReflection.source || ''}`;
    if (processedReflectionKeyRef.current === key) return;
    processedReflectionKeyRef.current = key;
    wipRestoredRef.current = true;

    const locationPart = incomingReflection.quoteLocation || incomingReflection.resumeSpot;
    const starter = incomingReflection.quoteText
      ? `> "${incomingReflection.quoteText}"\n— [[${incomingReflection.bookTitle}]]${locationPart ? ` (${locationPart})` : ''}\n\n`
      : `Reflecting on [[${incomingReflection.bookTitle}]]${incomingReflection.bookAuthor ? ` by ${incomingReflection.bookAuthor}` : ''}${locationPart ? ` — ${locationPart}` : ''}.\n\n`;

    const timer = setTimeout(() => {
      setStudioTab('studio');
      setActiveDraftId(`wip-${Date.now()}`);
      setRatedAnalysis(null);
      setLastXpAward(null);
      setLastCompletionPraise(null);
      setLatestMilestone(null);
      setActiveQuest(null);
      setIsWeeklyTrialMode(false);
      setDraftTitle(`Reflection on ${incomingReflection.bookTitle}`);
      setDraftText(starter);
      setSaveStatus('editing');
      setEditorMode('write');
      setActiveReflectionBanner(incomingReflection);
      lastKeystrokeRef.current = Date.now();
      onConsumeIncomingReflection?.();
      requestAnimationFrame(() => {
        const ta = editorTextareaRef.current;
        if (ta) {
          ta.focus();
          ta.setSelectionRange(starter.length, starter.length);
        }
      });
      showToast(`☀️ Ready to write your thoughts on [[${incomingReflection.bookTitle}]]`);
    }, 0);

    return () => clearTimeout(timer);
  }, [incomingReflection, onConsumeIncomingReflection, showToast]);

  // Smart insert: seed empty editor directly, or open a fresh WIP draft so existing writing is never overwritten
  const handleRespondToReadingQuote = useCallback((book: Book, quote: BookQuoteSnippet) => {
    const starter = `> "${quote.text}"\n— [[${book.title}]] (${quote.locationLabel})\n\n`;
    const isEditorEmpty = !draftText.trim() && !draftTitle.trim();
    if (!isEditorEmpty) {
      setActiveDraftId(`wip-${Date.now()}`);
      setRatedAnalysis(null);
      setLastXpAward(null);
      setLastCompletionPraise(null);
      setLatestMilestone(null);
      setActiveQuest(null);
      setIsWeeklyTrialMode(false);
    }
    setDraftTitle(`Reflection on ${book.title}`);
    setDraftText(starter);
    setSaveStatus('editing');
    setEditorMode('write');
    setActiveReflectionBanner({
      bookId: book.id,
      bookTitle: book.title,
      bookAuthor: book.author,
      quoteText: quote.text,
      quoteLocation: quote.locationLabel,
      source: 'selection',
    });
    lastKeystrokeRef.current = Date.now();
    requestAnimationFrame(() => {
      const ta = editorTextareaRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(starter.length, starter.length);
      }
    });
    showToast(`☀️ Started reflection from [[${book.title}]] (+15 XP vault link)`);
  }, [draftText, draftTitle, showToast]);

  // Load saved WIP drafts from IndexedDB and auto-restore latest unsaved draft on boot
  useEffect(() => {
    let active = true;
    getWipDrafts().then((saved) => {
      if (!active) return;
      setWipDrafts(saved);
      if (!wipRestoredRef.current && saved.length > 0 && !draftText && !draftTitle) {
        wipRestoredRef.current = true;
        const latest = saved[0];
        seedMilestonesForDraft(latest.id, latest.content, latest.wordGoal || 250);
        setActiveDraftId(latest.id);
        setDraftTitle(latest.title);
        setDraftText(latest.content);
        setWordGoal(latest.wordGoal || 250);
        setLastAutoSavedAt(latest.updatedAt);
        setSaveStatus('editing');
      }
    }).catch(() => {});
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Crash-safe debounced IndexedDB auto-save (600ms)
  useEffect(() => {
    if (!draftTitle.trim() && !draftText.trim()) return;
    const timer = setTimeout(() => {
      const updatedDraft: WritingWipDraft = {
        id: activeDraftId,
        title: draftTitle,
        content: draftText,
        wordGoal,
        updatedAt: Date.now(),
        questId: activeQuest?.id
      };
      saveWipDraft(updatedDraft)
        .then((nextList) => {
          setWipDrafts(nextList);
          setLastAutoSavedAt(updatedDraft.updatedAt);
        })
        .catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [activeDraftId, draftTitle, draftText, wordGoal, activeQuest?.id]);

  // Writing Sprint Timer countdown.
  // Uses a wall-clock deadline and refs so typing (which changes liveWordCount)
  // never tears down / restarts the interval and freezes the countdown.
  const sprintLiveRef = useRef({ liveWordCount, sprintPresetMin, sprintSecondsLeft, showToast, onSprintComplete });
  useEffect(() => {
    sprintLiveRef.current = { liveWordCount, sprintPresetMin, sprintSecondsLeft, showToast, onSprintComplete };
  });
  useEffect(() => {
    if (!sprintRunning) return;
    const endsAt = Date.now() + Math.max(0, sprintLiveRef.current.sprintSecondsLeft) * 1000;
    let finished = false;
    const tick = () => {
      if (finished) return;
      const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setSprintSecondsLeft(remaining);
      if (remaining <= 0) {
        finished = true;
        clearInterval(interval);
        setSprintRunning(false);
        const { liveWordCount: words, sprintPresetMin: minutes, showToast: toast, onSprintComplete: onDone } = sprintLiveRef.current;
        toast(`☀️ Writing sprint complete! You showed up and wrote ${words} real words — well done.`, { background: true });
        onDone?.(words, minutes);
      }
    };
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [sprintRunning]);

  // Escape key exits Focus Mode or Citation Drawer
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isCitationDrawerOpen) setIsCitationDrawerOpen(false);
        else if (isFocusMode) setIsFocusMode(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isFocusMode, isCitationDrawerOpen]);

  const handleSelectWipDraft = useCallback((draft: WritingWipDraft) => {
    seedMilestonesForDraft(draft.id, draft.content, draft.wordGoal || 250);
    setActiveDraftId(draft.id);
    setDraftTitle(draft.title);
    setDraftText(draft.content);
    setWordGoal(draft.wordGoal || 250);
    setLastAutoSavedAt(draft.updatedAt);
    setRatedAnalysis(null);
    setLatestMilestone(null);
    setPauseReturnWhisper(null);
    setSaveStatus('editing');
  }, [seedMilestonesForDraft]);

  const handleCreateNewWipDraft = useCallback(() => {
    setActiveDraftId(`wip-${Date.now()}`);
    setDraftTitle('');
    setDraftText('');
    setRatedAnalysis(null);
    setLastXpAward(null);
    setLastCompletionPraise(null);
    setLatestMilestone(null);
    setPauseReturnWhisper(null);
    setActiveQuest(null);
    setIsWeeklyTrialMode(false);
    setLastAutoSavedAt(null);
    setSaveStatus('idle');
    setEditorMode('write');
  }, []);

  const handleDeleteWipDraft = useCallback(async (id: string) => {
    const next = await deleteWipDraft(id);
    setWipDrafts(next);
    if (id === activeDraftId) {
      if (next.length > 0) {
        handleSelectWipDraft(next[0]);
      } else {
        handleCreateNewWipDraft();
      }
    }
  }, [activeDraftId, handleSelectWipDraft, handleCreateNewWipDraft]);

  const handleInsertHighlightQuote = useCallback((quote: string, sourceTitle: string) => {
    const block = `\n> "${quote.trim()}"\n— [[${sourceTitle}]]\n\n`;
    setDraftText((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : '\n'}${block}`);
    lastKeystrokeRef.current = Date.now();
    setSaveStatus('editing');
    showToast(`Inserted citation from [[${sourceTitle}]] (+15 XP graph link)`);
  }, [showToast]);

  const handleExportMarkdown = useCallback(() => {
    const safeTitle = (draftTitle.trim() || `Solis-Draft-${temporalCtx.todayIso}`).replace(/[\\/:*?"<>|]/g, '-');
    const md = `---\ntitle: "${draftTitle.trim() || safeTitle}"\ndate: ${temporalCtx.todayIso}\napp: Solis Atelier Writer\nwords: ${liveWordCount}\n---\n\n# ${draftTitle.trim() || safeTitle}\n\n${draftText}\n`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeTitle}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${safeTitle}.md`);
  }, [draftTitle, draftText, liveWordCount, temporalCtx.todayIso, showToast]);

  const handleExportHtml = useCallback(() => {
    const titleStr = draftTitle.trim() || `Solis Draft (${temporalCtx.todayIso})`;
    const safeFile = titleStr.replace(/[\\/:*?"<>|]/g, '-');
    const escapedTitle = escapeHtml(titleStr);
    const escapedDate = escapeHtml(temporalCtx.formattedDate);
    const escapedHtml = escapeHtml(draftText)
      .split(/\n{2,}/)
      .map((p) => `<p>${p.replace(/\n/g, '<br/>')}</p>`)
      .join('\n');
    const docHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapedTitle}</title>
<style>
  body { background:#fcfaf4; color:#292118; font-family:Georgia, 'Iowan Old Style', serif; line-height:1.85; max-width:68ch; margin:3rem auto; padding:0 1.5rem; }
  h1 { font-size:2rem; line-height:1.25; margin-bottom:0.4rem; color:#1f1810; }
  .meta { font-family:system-ui,sans-serif; font-size:0.85rem; color:#8f7c66; margin-bottom:2rem; border-bottom:1px solid #dfd2bb; padding-bottom:0.75rem; }
  p { margin:0 0 1.25rem; }
</style>
</head>
<body>
  <h1>${escapedTitle}</h1>
  <div class="meta">Written in Solis Atelier • ${escapedDate} • ${liveWordCount} words</div>
  ${escapedHtml}
</body>
</html>`;
    const blob = new Blob([docHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeFile}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${safeFile}.html`);
  }, [draftTitle, draftText, liveWordCount, temporalCtx.todayIso, temporalCtx.formattedDate, showToast]);

  const handlePrintPdf = useCallback(() => {
    const titleStr = draftTitle.trim() || `Solis Draft (${temporalCtx.todayIso})`;
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) {
      showToast('Allow popups to open the Print / Save as PDF view.');
      return;
    }
    const doc = win.document;
    doc.title = titleStr;
    doc.head.textContent = '';
    const style = doc.createElement('style');
    style.textContent =
      'body { font-family: Georgia, serif; color: #1a1510; max-width: 65ch; margin: 2.5rem auto; line-height: 1.8; padding: 0 1.5rem; } ' +
      'h1 { font-size: 1.85rem; margin-bottom: 0.35rem; } ' +
      '.meta { font-family: system-ui, sans-serif; font-size: 0.82rem; color: #666; border-bottom: 1px solid #ddd; padding-bottom: 0.6rem; margin-bottom: 1.8rem; } ' +
      'p { margin-bottom: 1.1rem; white-space: pre-wrap; }';
    doc.head.appendChild(style);

    doc.body.textContent = '';
    const h1 = doc.createElement('h1');
    h1.textContent = titleStr;
    const meta = doc.createElement('div');
    meta.className = 'meta';
    meta.textContent = `Solis Sunlit Atelier • ${temporalCtx.formattedDate} • ${liveWordCount} words`;
    doc.body.append(h1, meta);

    for (const para of draftText.split(/\n{2,}/)) {
      const p = doc.createElement('p');
      p.textContent = para;
      doc.body.appendChild(p);
    }

    win.focus();
    setTimeout(() => win.print(), 250);
  }, [draftTitle, draftText, liveWordCount, temporalCtx.todayIso, temporalCtx.formattedDate, showToast]);

  const filteredHighlights = useMemo(() => {
    const q = citationQuery.trim().toLowerCase();
    return highlights.filter((h) => {
      const bookTitle = books.find((b) => b.id === h.bookId)?.title || '';
      if (!q) return true;
      return h.text.toLowerCase().includes(q) || bookTitle.toLowerCase().includes(q) || (h.note || '').toLowerCase().includes(q);
    });
  }, [highlights, books, citationQuery]);

  const filteredCitationNotes = useMemo(() => {
    const q = citationQuery.trim().toLowerCase();
    return notes.filter((n) => !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q));
  }, [notes, citationQuery]);

  const filteredCitationBooks = useMemo(() => {
    const q = citationQuery.trim().toLowerCase();
    return books.filter((b) => !q || b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q));
  }, [books, citationQuery]);

  // CSS Custom Highlight API inside Critique Lens (zero DOM mutation!)
  useEffect(() => {
    if (editorMode !== 'lens' || !supportsCustomHighlights || !lensArticleRef.current || !activeAnalysis) {
      if (typeof CSS !== 'undefined' && 'highlights' in CSS) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const reg = (CSS as any).highlights;
        reg?.delete('atelier-passive');
        reg?.delete('atelier-hedge');
        reg?.delete('atelier-crutch');
      }
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const CSSAny = CSS as any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const HighlightCtor = (window as any).Highlight;
    if (!CSSAny.highlights || !HighlightCtor) return;

    const root = lensArticleRef.current;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      textNodes.push(current as Text);
      current = walker.nextNode();
    }

    const buildRanges = (patterns: RegExp[]): Range[] => {
      const ranges: Range[] = [];
      for (const node of textNodes) {
        const text = node.textContent || '';
        for (const regex of patterns) {
          regex.lastIndex = 0;
          let match: RegExpExecArray | null;
          while ((match = regex.exec(text)) !== null) {
            const range = new Range();
            range.setStart(node, match.index);
            range.setEnd(node, match.index + match[0].length);
            ranges.push(range);
          }
        }
      }
      return ranges;
    };

    const passiveRanges = buildRanges([
      /\b(am|is|are|was|were|be|been|being)\s+(?:[a-z]+ly\s+)?([a-z]+ed|written|taken|given|made|done|seen|known|found|shown|held|told|built|sent|driven|chosen|spoken)\b/gi,
    ]);

    const hedgePatterns = activeAnalysis.hedgeHits.map((h) => new RegExp(`\\b${h.word}\\b`, 'gi'));
    const hedgeRanges = hedgePatterns.length ? buildRanges(hedgePatterns) : [];

    const crutchPatterns = activeAnalysis.personalCrutchHits.map((c) => new RegExp(`\\b${c.word}\\b`, 'gi'));
    const crutchRanges = crutchPatterns.length ? buildRanges(crutchPatterns) : [];

    CSSAny.highlights.delete('atelier-passive');
    CSSAny.highlights.delete('atelier-hedge');
    CSSAny.highlights.delete('atelier-crutch');

    if (passiveRanges.length) {
      const h = new HighlightCtor(...passiveRanges);
      h.priority = 2;
      CSSAny.highlights.set('atelier-passive', h);
    }
    if (hedgeRanges.length) {
      const h = new HighlightCtor(...hedgeRanges);
      h.priority = 1;
      CSSAny.highlights.set('atelier-hedge', h);
    }
    if (crutchRanges.length) {
      const h = new HighlightCtor(...crutchRanges);
      h.priority = 3;
      CSSAny.highlights.set('atelier-crutch', h);
    }

    return () => {
      CSSAny.highlights?.delete('atelier-passive');
      CSSAny.highlights?.delete('atelier-hedge');
      CSSAny.highlights?.delete('atelier-crutch');
    };
  }, [editorMode, supportsCustomHighlights, activeAnalysis, draftText]);

  // Safari fallback for dialog closedby="any" light dismiss (per modern-web-guidance dialog guide)
  useEffect(() => {
    const dialog = oracleDialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  // View Transition wrapper for studio sub-tabs (graceful progressive enhancement)
  const switchStudioTab = (next: 'studio' | 'mastery' | 'archive') => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const docAny = document as any;
    if (typeof docAny.startViewTransition === 'function') {
      docAny.startViewTransition(() => setStudioTab(next));
    } else {
      setStudioTab(next);
    }
  };

  // Accept a Daily Quest into the editor
  const handleAcceptQuest = (quest: WritingQuest) => {
    setActiveQuest(quest);
    setIsWeeklyTrialMode(false);
    setWordGoal(Math.max(150, quest.minWords));
    if (!draftTitle.trim()) {
      setDraftTitle(quest.title.replace(/\[\[|\]\]/g, ''));
    }
    if (!draftText.trim() && quest.wikilinks.length > 0) {
      const linkStarter = quest.wikilinks.map((l) => `[[${l}]]`).join(' and ');
      setDraftText(`Connecting ${linkStarter}: `);
    }
    setEditorMode('write');
    switchStudioTab('studio');
    showToast(`Quest accepted: ${quest.title} (+${quest.xpReward} XP)`);
  };

  // Accept Oracle suggestion from <dialog>
  const handleAcceptOraclePrompt = () => {
    setDraftTitle(oracleSuggestion.title);
    setDraftText(oracleSuggestion.starterText);
    setActiveQuest({
      id: `quest-oracle-${Date.now()}`,
      title: oracleSuggestion.title,
      category: oracleFormat === 'vault-synthesis' ? 'vault-synthesis' : 'creative-reflection',
      targetPillar: oracleSuggestion.targetPillar,
      prompt: oracleSuggestion.prompt,
      xpReward: 105,
      minWords: 120,
      wikilinks: oracleSuggestion.suggestedLinks,
      completed: false,
      constraintLabel: `Oracle ${oracleMood} ${oracleFormat} • 120+ words`,
    });
    setIsWeeklyTrialMode(false);
    setEditorMode('write');
    oracleDialogRef.current?.close();
    showToast(`Prompt loaded into studio: ${oracleSuggestion.title}`);
  };

  // Start Weekly 10-Minute Calibration Trial
  const handleStartWeeklyTrial = () => {
    setIsWeeklyTrialMode(true);
    setActiveQuest(null);
    setDraftTitle(`Weekly Calibration: ${weeklyChallenge.title} (${temporalCtx.todayIso})`);
    setDraftText('');
    setWordGoal(150);
    setWeeklyTimerSec(600);
    setWeeklyTimerRunning(true);
    setEditorMode('write');
    switchStudioTab('studio');
    showToast('10-Minute Weekly Calibration Trial started (+250 XP)');
  };

  // Rate & Save Draft into Obsidian Vault + Award XP + Update Unified Habit Streak
  const handleRateAndSave = useCallback(async () => {
    const cleanBody = draftText.trim();
    if (!cleanBody) {
      showToast('Write a paragraph first before rating and saving.');
      return;
    }

    const analysis = analyzeWriting(cleanBody, { userFingerprint: fingerprint });
    if (!analysis) {
      showToast('Add a few more words so the stylometric engine can rate your draft.');
      return;
    }

    const nowMs = Date.now();
    const todayKey = getLocalTodayIso();
    const title =
      draftTitle.trim() ||
      `Atelier Draft - ${formatPlainDateDisplay(todayKey, { month: 'short', day: 'numeric' })} (${formatLocalTimeFromEpoch(nowMs)})`;

    const extractedLinks = Array.from(
      new Set([
        ...extractWikilinksFromDraft(cleanBody),
        ...(activeQuest?.wikilinks || []),
      ])
    );

    const xpCalc = calculateDraftXp({
      analysis,
      quest: activeQuest,
      isWeeklyAssessment: isWeeklyTrialMode,
      currentStreak: habitStats.currentStreak,
      wikilinkCount: extractedLinks.length,
    });

    const entryId = `atelier-${nowMs}`;
    const noteId = `Atelier/${title.replace(/[\\/:*?"<>|]/g, '-')}.md`;
    const durationSec = Math.max(60, activeSessionSec || Math.round(analysis.metrics.wordCount * 1.4));

    const entry: WritingEntry = {
      id: entryId,
      noteId,
      title,
      content: cleanBody,
      createdAt: nowMs,
      updatedAt: nowMs,
      dateKey: todayKey,
      durationSec,
      starred: false,
      isWeeklyAssessment: isWeeklyTrialMode,
      questId: activeQuest?.id,
      questTitle: activeQuest?.title,
      xpEarned: xpCalc.totalXp,
      analysis,
      linkedEntities: extractedLinks,
    };

    const { updatedProfile, newlyUnlockedBadges } = applyEntryToProfile(writingProfile, entry, xpCalc);

    // Format as native Obsidian Markdown note with YAML frontmatter & [[wikilinks]]
    const markdownContent = formatWritingEntryAsVaultMarkdown(entry);
    const vaultNote: VaultNote = {
      id: noteId,
      title,
      path: noteId,
      content: markdownContent,
      tags: Array.from(
        new Set([
          'atelier',
          'writing-studio',
          ...(isWeeklyTrialMode ? ['weekly-assessment'] : []),
          ...(activeQuest ? [activeQuest.category] : []),
        ])
      ),
      links: extractedLinks,
      backlinks: [],
      createdAt: nowMs,
      updatedAt: nowMs,
    };

    await onSaveWritingDraft({
      entry,
      updatedProfile,
      vaultNote,
      durationMinutes: Math.max(1, Math.round(durationSec / 60)),
    });

    const praise = buildDraftCompletionPraise({
      analysis,
      wordCount: analysis.metrics.wordCount,
      streak: Math.max(1, habitStats.currentStreak),
      leveledUp: updatedProfile.level > writingProfile.level,
      newLevel: updatedProfile.level,
      rankTitle: updatedProfile.rankTitle,
      totalXp: xpCalc.totalXp,
      badgeLabels: newlyUnlockedBadges.map((b) => `${b.icon} ${b.title}`),
    });

    setRatedAnalysis(analysis);
    setLastXpAward({ ...xpCalc, newlyUnlockedBadges });
    setLastCompletionPraise(praise);
    setShowScorecard(true);
    setIsFocusMode(false);
    setPauseReturnWhisper(null);
    setSaveStatus('saved');
    setEditorMode('lens');
    setActiveSessionSec(0);
    setWeeklyTimerRunning(false);
    showToast(praise.toastText);
  }, [
    draftText,
    draftTitle,
    fingerprint,
    activeQuest,
    isWeeklyTrialMode,
    habitStats.currentStreak,
    activeSessionSec,
    writingProfile,
    onSaveWritingDraft,
    showToast,
  ]);

  // Keyboard shortcuts inside Writing Studio: Ctrl/Cmd+S (Rate & Save), Ctrl/Cmd+Enter (Toggle Lens)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleRateAndSave();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        setEditorMode((prev) => (prev === 'write' ? 'lens' : 'write'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRateAndSave]);

  // Export RFC 5545 Device Calendar (.ics) with IANA TZID
  const handleExportCalendarIcs = () => {
    const icsText = generateWeeklyAssessmentIcs(writingEntries);
    const blob = new Blob([icsText], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Atelier-Weekly-Writing-Schedule-${temporalCtx.todayIso}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported DST-safe .ics schedule (${temporalCtx.timeZone}) for your device calendar.`);
  };

  // Load past entry into editor for revision
  const handleLoadEntryForRevision = (entry: WritingEntry) => {
    seedMilestonesForDraft(activeDraftId, entry.content, wordGoal);
    setDraftTitle(entry.title);
    setDraftText(entry.content);
    setRatedAnalysis(entry.analysis);
    setLatestMilestone(null);
    setPauseReturnWhisper(null);
    setIsWeeklyTrialMode(entry.isWeeklyAssessment);
    setEditorMode('lens');
    switchStudioTab('studio');
  };

  const handleDraftTextChange = useCallback((nextText: string) => {
    setDraftText(nextText);
    lastKeystrokeRef.current = Date.now();
    setSaveStatus('editing');
    setRatedAnalysis(null);
    setPauseReturnWhisper(null);
  }, []);

  // Reusable live encouragement strip rendered in both Studio Editor and Sunlit Focus Mode
  const liveEncouragementStrip = latestMilestone ? (
    <WarmNoticeStrip
      tone={latestMilestone.tone}
      icon={<span className="text-sm leading-none">{latestMilestone.icon}</span>}
      onDismiss={() => setLatestMilestone(null)}
      dismissLabel="Dismiss milestone celebration"
      className="solis-milestone-pill"
    >
      <strong className="font-semibold">{latestMilestone.label}:</strong>{' '}
      <span className="text-[var(--text-muted)]">{latestMilestone.message}</span>
    </WarmNoticeStrip>
  ) : pauseReturnWhisper ? (
    <WarmNoticeStrip
      tone="amber"
      icon={<Heart className="w-3.5 h-3.5 text-amber-400" />}
      onDismiss={() => setPauseReturnWhisper(null)}
      dismissLabel="Dismiss welcome back whisper"
    >
      <span className="text-[var(--text-muted)]">{pauseReturnWhisper}</span>
    </WarmNoticeStrip>
  ) : (
    <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 pt-0.5">
      <Sun className="w-3 h-3 text-amber-400 shrink-0" aria-hidden="true" />
      <span>{liveWhisper}</span>
    </p>
  );

  // Insert [[wikilink]] chip from Obsidian Vault right into draft
  const handleInsertWikilink = useCallback((entityTitle: string) => {
    setDraftText((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}[[${entityTitle}]] `);
    lastKeystrokeRef.current = Date.now();
    setSaveStatus('editing');
  }, []);

  const weakestPillarKey = activeAnalysis?.weakestPillar || fingerprint.growthAreas[0] || 'cadence';
  const matchedPrescription = CRAFT_PRESCRIPTIONS[weakestPillarKey];
  const vaultLinkSuggestions = useMemo(() => {
    const items: Array<{ label: string; kind: 'book' | 'note' }> = [
      ...books.slice(0, 4).map((b) => ({ label: b.title, kind: 'book' as const })),
      ...notes
        .filter((n) => !n.tags.includes('atelier'))
        .slice(0, 4)
        .map((n) => ({ label: n.title, kind: 'note' as const })),
    ];
    return items.slice(0, 6);
  }, [books, notes]);

  // Gemini 2.5 Flash Editorial Craft Coach
  const handleAskAiCoach = async () => {
    const trimmed = draftText.trim();
    const wc = trimmed ? trimmed.split(/\s+/).length : 0;
    if (wc < 12) {
      setAiCoachError('Write at least 12 words first so Gemini can coach your prose.');
      return;
    }
    setAiCoachLoading(true);
    setAiCoachError('');
    setShowScorecard(true);
    try {
      const prompt = `You are a sharp, encouraging literary editor inside Solis Writing Studio.
Review this draft and focus especially on the writer's growth area: ${weakestPillarKey}.
${activeQuest ? `Active Quest: "${activeQuest.title}" — ${activeQuest.prompt}` : ''}
${draftTitle.trim() ? `Title: "${draftTitle.trim()}"` : ''}

Draft:
"""
${trimmed.slice(0, 8000)}
"""

Return strictly valid JSON:
{
  "verdict": "1-2 concise sentences of honest, actionable editorial feedback",
  "strength": "One specific thing working well in this draft",
  "rewrites": [
    {
      "before": "exact short sentence or phrase copied verbatim from the draft",
      "after": "tighter, more vivid rewrite preserving the author's voice",
      "why": "brief 5-10 word craft reason"
    }
  ]
}
Include 2 high-impact rewrites.`;

      const res = await callGeminiProxy({
        prompt,
        temperature: 0.6,
        maxOutputTokens: 1500,
        responseMimeType: 'application/json',
        userApiKey: geminiApiKey,
      });

      if (!res?.text) {
        setAiCoachError('Gemini Cloud is currently unavailable. Check your connection or API key in Settings.');
        return;
      }

      const cleaned = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as {
        verdict?: unknown;
        strength?: unknown;
        rewrites?: Array<{ before?: unknown; after?: unknown; why?: unknown }>;
      };
      setAiCoachFeedback({
        verdict: String(parsed.verdict || 'Strong momentum — tighten your verbs and vary sentence rhythm.'),
        strength: String(parsed.strength || 'Clear personal voice.'),
        rewrites: Array.isArray(parsed.rewrites)
          ? parsed.rewrites
              .filter((r) => Boolean(r && r.before && r.after))
              .slice(0, 3)
              .map((r) => ({
                before: String(r.before),
                after: String(r.after),
                why: String(r.why || 'Sharper rhythm & clarity'),
              }))
          : [],
        model: res.model || 'gemini-4-hydrogen',
      });
    } catch (err) {
      console.warn('Solis AI Coach error:', err);
      setAiCoachError('Could not parse Gemini coaching response. Try again.');
    } finally {
      setAiCoachLoading(false);
    }
  };

  const handleApplyAiRewrite = useCallback(
    (before: string, after: string) => {
      if (!before || !draftText.includes(before)) {
        showToast('Original sentence was already edited — copy rewrite manually if needed.');
        return;
      }
      setDraftText((prev) => prev.replace(before, after));
      lastKeystrokeRef.current = Date.now();
      setSaveStatus('editing');
      showToast('Applied Gemini rewrite to draft!');
    },
    [draftText, showToast]
  );

  return (
    <div className="h-full overflow-y-auto bg-[var(--surface-pane)] text-[var(--text-normal)] atelier-container atelier-prose">
      <div className="max-w-6xl mx-auto p-5 sm:p-6 space-y-5">
        {/* SLEEK 1-LINE STUDIO STRIP (Write / Mastery / Drafts + Compact Lv/Streak + Ask Oracle) */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-1">
          <div
            role="tablist"
            aria-label="Solis studio sections"
            className="flex items-center bg-[var(--bg-secondary)] p-1 rounded-xl border border-[var(--border-subtle)] text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={studioTab === 'studio'}
              onClick={() => switchStudioTab('studio')}
              className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 transition-colors ${
                studioTab === 'studio'
                  ? 'bg-[var(--accent)] text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Write</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={studioTab === 'mastery'}
              onClick={() => switchStudioTab('mastery')}
              className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 transition-colors ${
                studioTab === 'mastery'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Mastery</span>
              {temporalCtx.isWeeklyRitualDay && (
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={studioTab === 'archive'}
              onClick={() => switchStudioTab('archive')}
              className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 transition-colors ${
                studioTab === 'archive'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Drafts ({writingEntries.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Scorecard Toggle Pill (canvas-first on mobile; zen full-width toggle on desktop) */}
            {studioTab === 'studio' && (
              <button
                type="button"
                aria-pressed={showScorecard}
                onClick={() => {
                  const next = !showScorecard;
                  setShowScorecard(next);
                  persistLayout(questsOpen, next);
                }}
                title={showScorecard ? 'Hide Scorecard for full-width canvas' : 'Show Live Scorecard & Coaching'}
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  showScorecard
                    ? 'bg-[var(--accent-faint)] border-[var(--accent)] text-[var(--text-normal)]'
                    : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                }`}
              >
                <Target className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span className="hidden sm:inline">Scorecard</span>
                {activeAnalysis && (
                  <span className="font-mono font-semibold text-amber-300">{activeAnalysis.overallScore}</span>
                )}
              </button>
            )}

            {/* Compact Lv / Streak Status Pill (jumps to Mastery details) */}
            <button
              type="button"
              onClick={() => switchStudioTab('mastery')}
              title={`Lv.${writingProfile.level} ${writingProfile.rankTitle} • ${writingProfile.totalXp} / ${writingProfile.nextLevelXp} XP • ${habitStats.currentStreak}d Streak`}
              className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-amber-500/50 text-xs flex items-center gap-2 transition-colors"
            >
              <span className="font-mono font-semibold text-amber-300">Lv.{writingProfile.level}</span>
              <span className="text-[var(--border-focus)]">·</span>
              <span className="flex items-center gap-1 text-[var(--text-normal)] font-medium">
                <Flame className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                {habitStats.currentStreak}d
              </span>
              {temporalCtx.isWeeklyRitualDay && (
                <span className="hidden sm:inline px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-rose-600/90 text-white">
                  Trial
                </span>
              )}
            </button>

            {/* Interactive "Ask Oracle" Modal Trigger */}
            <button
              type="button"
              {...({ command: 'show-modal', commandfor: 'atelier-oracle-dialog' } as Record<string, string>)}
              onClick={() => {
                if (oracleDialogRef.current && !oracleDialogRef.current.open) {
                  oracleDialogRef.current.showModal();
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:opacity-95 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all"
            >
              <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Ask Oracle</span>
              <span className="sm:hidden">Oracle</span>
            </button>
          </div>
        </div>

        {/* =============================================================== */}
        {/* TAB 1: DAILY QUEST BOARD + WRITE / CRITIQUE LENS STUDIO         */}
        {/* =============================================================== */}
        {studioTab === 'studio' && (
          <div className="space-y-4">
            {activeReflectionBanner && (
              <section
                aria-labelledby="solis-reflection-heading"
                className="rounded-2xl bg-[var(--bg-secondary)] border border-amber-500/50 shadow-md p-4 space-y-3 relative overflow-hidden"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-purple-400/80 via-amber-400/90 to-emerald-400/80"
                />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-950/60 text-amber-300 border border-amber-700/40">
                        <BookOpen className="w-3 h-3" aria-hidden="true" />
                        <span>
                          {activeReflectionBanner.isFinished
                            ? 'Finished Reading · Reflection Ready'
                            : activeReflectionBanner.quoteText
                            ? 'Passage Reflection'
                            : 'Book Reflection'}
                        </span>
                      </span>
                      {activeReflectionBanner.resumeSpot && (
                        <span className="text-[11px] text-[var(--text-faint)]">
                          {activeReflectionBanner.resumeSpot}
                        </span>
                      )}
                    </div>
                    <h2
                      id="solis-reflection-heading"
                      className="text-sm sm:text-base font-bold text-[var(--text-normal)] leading-snug"
                    >
                      Reflecting on “{activeReflectionBanner.bookTitle}”
                      {activeReflectionBanner.bookAuthor ? ` by ${activeReflectionBanner.bookAuthor}` : ''}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      Your draft is pre-linked with <code className="text-amber-300">[[{activeReflectionBanner.bookTitle}]]</code>. Tap a starter below or write freely — any previous draft stays safe in your WIP bar.
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {onBackToLunaris && (
                      <button
                        type="button"
                        onClick={onBackToLunaris}
                        className="touch-target sm:min-w-0 sm:min-h-0 px-2.5 py-1.5 rounded-lg bg-purple-950/50 border border-purple-700/40 hover:border-purple-500 text-purple-200 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Back to Lunaris</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveReflectionBanner(null)}
                      aria-label="Dismiss book reflection banner"
                      className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] flex items-center justify-center transition-colors"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {reflectionStarterPrompts.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 snap-x snap-proximity">
                    {reflectionStarterPrompts.map((starter) => (
                      <button
                        key={starter.label}
                        type="button"
                        onClick={() => handleInsertReflectionStarter(starter.snippet)}
                        className="snap-start touch-target sm:min-w-0 sm:min-h-0 px-3 py-1.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-amber-500/60 active:scale-[0.97] text-[var(--text-normal)] text-xs font-medium flex items-center gap-1.5 shrink-0 transition-all"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                        <span>{starter.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            <SolisEncouragementCard
              nudge={welcomeNudge}
              spark={dailySpark}
              readingBridge={readingBridge}
              hasDraftWords={liveWordCount > 0 && saveStatus !== 'saved'}
              isDismissed={isEncourageDismissed}
              onDismiss={() => setIsEncourageDismissed(true)}
              onRestore={() => setIsEncourageDismissed(false)}
              onNextSpark={() => setSparkOffset((n) => n + 1)}
              onFocusEditor={focusEditor}
              onStartWarmup={handleStartWarmup}
              onStartGentleSprint={handleStartGentleSprint}
              onOpenFocusMode={() => setIsFocusMode(true)}
              onRespondToQuote={handleRespondToReadingQuote}
            />

            {/* COLLAPSIBLE DAILY QUEST BOARD (Native <details> collapsed by default per content-first-noise-reduction) */}
            <details
              open={questsOpen}
              onToggle={(e) => {
                const next = e.currentTarget.open;
                setQuestsOpen(next);
                persistLayout(next, showScorecard);
              }}
              className="mwg-accordion rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] px-4 py-2.5"
            >
              <summary className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--text-normal)] select-none">
                <span className="flex items-center gap-1.5 min-w-0">
                  <ChevronRight className="w-4 h-4 text-[var(--text-faint)] mwg-accordion-chevron shrink-0" aria-hidden="true" />
                  <Compass className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    Today’s Writing Quests ({temporalCtx.weekdayName}
                    {temporalCtx.todayIso
                      ? `, ${formatPlainDateDisplay(temporalCtx.todayIso, { month: 'short', day: 'numeric' })}`
                      : ''})
                  </span>
                </span>
                <span className="text-[11px] font-normal text-[var(--text-faint)] shrink-0">
                  {dailyQuests.filter((q) => q.completed).length}/3 completed
                </span>
              </summary>

              <div className="quest-board-grid pt-3 mt-2.5 border-t border-[var(--border-subtle)]">
                {dailyQuests.map((quest) => {
                  const isSelected = activeQuest?.id === quest.id;
                  const categoryBadge =
                    quest.category === 'vault-synthesis'
                      ? { label: 'Vault Synthesis', cls: 'text-sky-300 bg-sky-950/60 border-sky-700/40' }
                      : quest.category === 'craft-drill'
                      ? { label: `${PILLAR_META[quest.targetPillar].label} Drill`, cls: 'text-amber-300 bg-amber-950/60 border-amber-700/40' }
                      : { label: `${temporalCtx.phase === 'morning' ? 'Morning' : temporalCtx.phase === 'afternoon' ? 'Afternoon' : temporalCtx.phase === 'evening' ? 'Evening' : 'Nocturne'} Prompt`, cls: 'text-purple-300 bg-purple-950/60 border-purple-700/40' };

                  return (
                    <div
                      key={quest.id}
                      className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                        isSelected
                          ? 'bg-[var(--accent-faint)] border-[var(--accent)] shadow-md'
                          : quest.completed
                          ? 'bg-emerald-950/20 border-emerald-800/40 opacity-85'
                          : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] hover:border-[var(--border-focus)]'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`px-2 py-0.5 rounded-md text-xs font-medium border ${categoryBadge.cls}`}>
                            {categoryBadge.label}
                          </span>
                          <span className="text-xs font-mono font-bold text-amber-400">
                            {quest.completed ? '✓ Done' : `+${quest.xpReward} XP`}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-[var(--text-normal)] leading-snug">
                          {quest.title}
                        </h3>
                        <p className="text-xs text-[var(--text-muted)] leading-relaxed line-clamp-3">
                          {quest.prompt}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                        <span className="text-xs text-[var(--text-faint)] truncate">{quest.constraintLabel}</span>
                        <button
                          type="button"
                          onClick={() => handleAcceptQuest(quest)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-[var(--accent)] text-white'
                              : 'bg-[var(--bg-tertiary)] hover:bg-[var(--accent)] text-[var(--text-normal)] hover:text-white'
                          }`}
                        >
                          {isSelected ? 'Active' : quest.completed ? 'Write Again' : 'Start Quest'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </details>

            {/* MAIN STUDIO WORKSPACE: EDITOR / LENS + COLLAPSIBLE SCORECARD & PRESCRIPTION */}
            <div className={`atelier-grid items-start ${showScorecard ? '' : 'atelier-grid--zen'}`}>
              {/* LEFT PANE: EDITOR OR CRITIQUE LENS */}
              <div className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-3.5">
                {/* Active Quest or Weekly Trial Context Banner */}
                {(activeQuest || isWeeklyTrialMode) && (
                  <div className="p-3 rounded-xl bg-[var(--bg-primary)] border border-amber-700/40 flex flex-col gap-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                        {isWeeklyTrialMode ? (
                          <>
                            <Timer className="w-4 h-4 text-rose-400" />
                            <span>
                              Weekly Trial: {weeklyChallenge.title} ({Math.floor(weeklyTimerSec / 60)}:
                              {String(weeklyTimerSec % 60).padStart(2, '0')})
                            </span>
                          </>
                        ) : (
                          <>
                            <Target className="w-4 h-4 text-amber-400" />
                            <span>Active Quest: {activeQuest?.title} (+{activeQuest?.xpReward} XP)</span>
                          </>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveQuest(null);
                          setIsWeeklyTrialMode(false);
                          setWeeklyTimerRunning(false);
                        }}
                        className="text-[var(--text-faint)] hover:text-[var(--text-normal)] p-0.5"
                        aria-label="Clear active quest"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-[var(--text-muted)] leading-relaxed">
                      {isWeeklyTrialMode ? weeklyChallenge.prompt : activeQuest?.prompt}
                    </p>
                    {isWeeklyTrialMode && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                        {weeklyChallenge.constraints.map((c, i) => {
                          const passed = c.check(liveAnalysis, draftText);
                          return (
                            <div
                              key={i}
                              className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded-md border ${
                                passed
                                  ? 'bg-emerald-950/40 border-emerald-700/40 text-emerald-300'
                                  : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                              }`}
                            >
                              <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${passed ? 'text-emerald-400' : 'text-[var(--text-faint)]'}`} />
                              <span>{c.label}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Multi-Draft Crash-Safe WIP Bar + Sunlit Focus & Lunaris Citations Triggers */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)] text-xs">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
                    <button
                      type="button"
                      onClick={handleCreateNewWipDraft}
                      className="px-2 py-1 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-normal)] font-medium flex items-center gap-1 shrink-0 transition-colors"
                      title="Start a new auto-saved WIP draft"
                    >
                      <Plus className="w-3 h-3 text-[var(--accent)]" />
                      <span>New Draft</span>
                    </button>

                    {wipDrafts.slice(0, 5).map((d) => {
                      const isActive = d.id === activeDraftId;
                      return (
                        <div
                          key={d.id}
                          className={`flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-lg border shrink-0 transition-colors ${
                            isActive
                              ? 'bg-[var(--accent-faint)] border-[var(--accent)] text-[var(--text-normal)] font-semibold'
                              : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectWipDraft(d)}
                            className="max-w-[115px] truncate text-left"
                            title={`${d.title || 'Untitled Draft'} • Auto-saved`}
                          >
                            {d.title || 'Untitled Draft'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteWipDraft(d.id)}
                            aria-label={`Delete draft ${d.title || 'Untitled Draft'}`}
                            className="p-0.5 rounded hover:text-rose-400 text-[var(--text-faint)]"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Writing Sprint Timer Compact Controls */}
                    <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
                      <Timer className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="font-mono text-[11px] font-semibold text-[var(--text-normal)] tabular-nums">
                        {String(Math.floor(sprintSecondsLeft / 60)).padStart(2, '0')}:
                        {String(sprintSecondsLeft % 60).padStart(2, '0')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSprintRunning((r) => !r)}
                        aria-label={sprintRunning ? 'Pause writing sprint' : 'Start writing sprint'}
                        className="p-0.5 rounded hover:bg-[var(--bg-tertiary)] text-[var(--accent)]"
                        title={sprintRunning ? 'Pause Sprint Timer' : 'Start Writing Sprint Timer'}
                      >
                        {sprintRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSprintRunning(false);
                          setSprintSecondsLeft(sprintPresetMin * 60);
                        }}
                        aria-label="Reset sprint timer"
                        className="p-0.5 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-faint)] hover:text-[var(--text-normal)]"
                        title="Reset Sprint Timer"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Expand active draft into a Solis Podcast Episode */}
                    {onExpandToPodcast && (
                      <button
                        type="button"
                        data-testid="expand-to-podcast-btn"
                        onClick={() =>
                          onExpandToPodcast({
                            id: activeDraftId,
                            title: draftTitle || 'Untitled Reflection',
                            content: draftText,
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-amber-950/40 border border-amber-700/40 text-amber-300 font-medium flex items-center gap-1.5 hover:opacity-90 transition-all"
                        title="Expand this draft into a 1- or 2-host audio reflection with insights"
                      >
                        <Headphones className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="hidden sm:inline">Podcast</span>
                      </button>
                    )}

                    {/* Linked Lunaris Highlights & Citations Drawer Button */}
                    <button
                      type="button"
                      onClick={() => setIsCitationDrawerOpen(true)}
                      className="px-2.5 py-1 rounded-lg bg-purple-950/50 border border-purple-700/40 text-purple-300 font-medium flex items-center gap-1.5 hover:opacity-90 transition-all"
                      title="Browse books, notes & highlights synced from Lunaris Reader to cite in your draft"
                    >
                      <Quote className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">Lunaris Citations</span>
                      <span className="font-mono text-[10px] opacity-85">({highlights.length + notes.length})</span>
                    </button>

                    {/* Sunlit Fullscreen Focus Mode Trigger */}
                    <button
                      type="button"
                      onClick={() => setIsFocusMode(true)}
                      className="px-2.5 py-1 rounded-lg bg-amber-950/60 border border-amber-700/50 text-amber-300 font-semibold flex items-center gap-1 hover:opacity-90 transition-all"
                      title="Enter Sunlit Focus Mode (Distraction-Free Fullscreen Canvas)"
                    >
                      <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">Sunlit Focus</span>
                    </button>
                  </div>
                </div>

                {/* Draft Title + Mode Switcher + Goal Selector */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => {
                      setDraftTitle(e.target.value);
                      lastKeystrokeRef.current = Date.now();
                      setSaveStatus('editing');
                    }}
                    placeholder="Title your draft (auto-saved continuously & synced to Lunaris Vault)..."
                    className="flex-1 min-w-[200px] bg-transparent text-base font-bold text-[var(--text-normal)] placeholder:text-[var(--text-faint)] focus:outline-none border-b border-transparent focus:border-[var(--accent)] pb-1"
                  />

                  <div className="flex items-center gap-1.5 text-xs">
                    <div className="flex items-center bg-[var(--bg-primary)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
                      <button
                        type="button"
                        onClick={() => setEditorMode('write')}
                        className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition-colors ${
                          editorMode === 'write'
                            ? 'bg-[var(--accent)] text-white font-medium'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                        }`}
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Write</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditorMode('lens')}
                        className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition-colors ${
                          editorMode === 'lens'
                            ? 'bg-amber-600 text-white font-medium'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                        }`}
                        title="Toggle Sentence Critique Lens (Ctrl+Enter)"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Critique Lens</span>
                      </button>
                    </div>

                    <select
                      aria-label="Target word goal"
                      value={wordGoal}
                      onChange={(e) => setWordGoal(Number(e.target.value))}
                      className="bg-[var(--bg-primary)] border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-xs text-[var(--text-normal)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      {WORD_GOALS.map((g) => (
                        <option key={g} value={g}>
                          Goal: {g}w
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Live Word Goal Native <progress> Bar */}
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-[var(--text-muted)]">
                    <span>
                      <strong className="text-[var(--text-normal)]">{liveWordCount}</strong> / {wordGoal} words ({wordGoalPct}%)
                    </span>
                    <span className="flex items-center gap-2">
                      <span>Active: {formatLocalizedDuration(activeSessionSec, 'short')}</span>
                      <span className="text-[var(--text-faint)]">•</span>
                      <span className={saveStatus === 'saved' ? 'text-emerald-400 font-medium' : 'text-[var(--text-faint)]'}>
                        {saveStatus === 'saved'
                          ? 'Saved & Synced'
                          : lastAutoSavedAt
                          ? `Auto-saved ${formatLocalTimeFromEpoch(lastAutoSavedAt)}`
                          : saveStatus === 'editing'
                          ? 'Drafting...'
                          : 'Clean Slate'}
                      </span>
                    </span>
                  </div>
                  <progress
                    className="mwg-bar"
                    value={wordGoalPct}
                    max={100}
                    aria-label={`Word count goal progress: ${wordGoalPct}%`}
                    style={{
                      ['--bar-fill' as string]: wordGoalPct >= 100 ? '#10b981' : 'var(--accent)',
                    }}
                  />
                  {liveEncouragementStrip}
                </div>

                {/* Vault [[wikilink]] Quick Insert Chips */}
                {vaultLinkSuggestions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-[var(--text-faint)] flex items-center gap-1 mr-1">
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Link Lunaris:</span>
                    </span>
                    {vaultLinkSuggestions.map((item) => (
                      <button
                        key={`${item.kind}-${item.label}`}
                        type="button"
                        onClick={() => handleInsertWikilink(item.label)}
                        className="px-2 py-0.5 rounded-md bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-muted)] hover:text-purple-300 transition-colors truncate max-w-[170px]"
                        title={`Insert [[${item.label}]] into draft (+15 XP per graph link)`}
                      >
                        [[{item.label}]]
                      </button>
                    ))}
                  </div>
                )}

                {/* WRITE TEXTAREA (field-sizing: content) OR CRITIQUE LENS (CSS Custom Highlight API) */}
                {editorMode === 'write' ? (
                  <textarea
                    ref={editorTextareaRef}
                    value={draftText}
                    onChange={(e) => handleDraftTextChange(e.target.value)}
                    placeholder="Begin gently in Solis — even one honest sentence counts. Auto-save is active, and you can cite Lunaris highlights with [[wikilinks]] or press Ctrl+S to save."
                    className="mwg-autosize rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none p-4 text-base sm:text-sm leading-relaxed text-[var(--text-normal)] placeholder:text-[var(--text-faint)] font-serif"
                  />
                ) : (
                  <div className="rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] p-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs pb-2 border-b border-[var(--border-subtle)]">
                      <span className="font-semibold text-[var(--text-normal)]">Cadence &amp; Critique Lens:</span>
                      <span className="px-2 py-0.5 rounded bg-emerald-950/50 border border-emerald-700/40 text-emerald-300">
                        Short (≤9w)
                      </span>
                      <span className="px-2 py-0.5 rounded bg-sky-950/40 border border-sky-700/40 text-sky-300">
                        Long (22–31w)
                      </span>
                      <span className="px-2 py-0.5 rounded bg-rose-950/50 border border-rose-700/40 text-rose-300">
                        Marathon (32w+)
                      </span>
                      {supportsCustomHighlights && (
                        <span className="text-[var(--text-faint)] ml-auto">
                          Wavy red = Passive • Dotted amber = Hedge • Purple = Personal crutch
                        </span>
                      )}
                    </div>

                    {activeAnalysis && activeAnalysis.sentenceDetails.length > 0 ? (
                      <div
                        ref={lensArticleRef}
                        className="text-sm leading-8 font-serif space-y-2 select-text"
                      >
                        <p>
                          {activeAnalysis.sentenceDetails.map((s) => {
                            const tone =
                              s.lengthCategory === 'short'
                                ? 'bg-emerald-500/15 border-b border-emerald-500/50'
                                : s.lengthCategory === 'marathon'
                                ? 'bg-rose-500/20 border-b-2 border-rose-500/70'
                                : s.lengthCategory === 'long'
                                ? 'bg-sky-500/15 border-b border-sky-500/40'
                                : '';
                            return (
                              <span
                                key={s.index}
                                title={`${s.wordCount} words${s.flags.length ? ` • Flags: ${s.flags.join(', ')}` : ''}`}
                                className={`rounded px-0.5 mr-1.5 transition-colors ${tone}`}
                              >
                                {s.text}
                              </span>
                            );
                          })}
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--text-faint)] italic py-6 text-center">
                        Write at least 8 words in Write mode to inspect sentence cadence and highlights.
                      </p>
                    )}
                  </div>
                )}

                {/* ACTION FOOTER (with 1-Click Markdown / HTML / Print-PDF Exports) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={handleExportMarkdown}
                      disabled={!draftText.trim()}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-muted)] hover:text-[var(--text-normal)] flex items-center gap-1 disabled:opacity-40 transition-colors"
                      title="Download Markdown (.md) with YAML frontmatter"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>.md</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportHtml}
                      disabled={!draftText.trim()}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-muted)] hover:text-[var(--text-normal)] flex items-center gap-1 disabled:opacity-40 transition-colors"
                      title="Export clean styled HTML document"
                    >
                      <FileCode2 className="w-3.5 h-3.5" />
                      <span>.html</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePrintPdf}
                      disabled={!draftText.trim()}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-muted)] hover:text-[var(--text-normal)] flex items-center gap-1 disabled:opacity-40 transition-colors"
                      title="Print or Save as PDF"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print / PDF</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={handleCreateNewWipDraft}
                      className="px-3 py-2 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-xs text-[var(--text-muted)] hover:text-[var(--text-normal)] transition-colors"
                    >
                      New Blank Draft
                    </button>

                    <button
                      type="button"
                      onClick={handleAskAiCoach}
                      disabled={aiCoachLoading || !draftText.trim()}
                      className="px-3.5 py-2 rounded-xl bg-purple-950/60 hover:bg-purple-900/60 border border-purple-700/50 text-purple-200 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45 transition-all"
                      title="Get Gemini 2.5 Flash editorial feedback and 1-click sentence upgrades"
                    >
                      {aiCoachLoading ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5 text-purple-300" aria-hidden="true" />
                      )}
                      <span>{aiCoachLoading ? 'Coaching...' : 'AI Coach'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleRateAndSave}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:opacity-95 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md transition-all"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Rate, Earn XP &amp; Save to Vault</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* RIGHT PANE: GEMINI AI CRAFT COACH, LIVE 3-PILLAR SCORECARD & READING PRESCRIPTION */}
              {showScorecard && (
              <aside className="space-y-4">
                {(aiCoachError || aiCoachFeedback) && (
                  <div className="p-4 rounded-2xl bg-[var(--bg-secondary)] border border-purple-700/40 space-y-3 animate-in fade-in">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Wand2 className="w-4 h-4 text-purple-400" aria-hidden="true" />
                        <span className="text-xs font-bold text-[var(--text-normal)]">
                          Gemini Craft Coach
                        </span>
                        {aiCoachFeedback && (
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-700/40">
                            {aiCoachFeedback.model}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAiCoachFeedback(null);
                          setAiCoachError('');
                        }}
                        aria-label="Dismiss Gemini coaching feedback"
                        className="p-1 rounded text-[var(--text-faint)] hover:text-[var(--text-normal)]"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    {aiCoachError && (
                      <p className="text-xs text-rose-400">{aiCoachError}</p>
                    )}

                    {aiCoachFeedback && (
                      <div className="space-y-3 text-xs">
                        <p className="text-[var(--text-normal)] leading-relaxed">
                          {aiCoachFeedback.verdict}
                        </p>
                        <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-800/40 text-emerald-300">
                          <span className="font-semibold">What’s working: </span>
                          {aiCoachFeedback.strength}
                        </div>

                        {aiCoachFeedback.rewrites.length > 0 && (
                          <div className="space-y-2">
                            <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                              Suggested Line Upgrades
                            </div>
                            {aiCoachFeedback.rewrites.map((rw, idx) => (
                              <div
                                key={idx}
                                className="p-2.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-1.5"
                              >
                                <div className="text-[11px] text-rose-400 line-through opacity-80 font-serif">
                                  {rw.before}
                                </div>
                                <div className="text-xs text-emerald-300 font-serif font-medium">
                                  {rw.after}
                                </div>
                                <div className="flex items-center justify-between gap-2 pt-1">
                                  <span className="text-[10px] text-[var(--text-faint)]">{rw.why}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleApplyAiRewrite(rw.before, rw.after)}
                                    className="px-2 py-0.5 rounded-md bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-semibold shrink-0 transition-colors"
                                  >
                                    Apply
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Score & Native <progress> Ring Card */}
                <div className="p-4 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs uppercase tracking-wider font-semibold text-[var(--text-faint)]">
                        Stylometric Rating
                      </div>
                      <div className="text-base font-bold text-[var(--text-normal)] mt-0.5">
                        {activeAnalysis ? activeAnalysis.gradeLabel : 'Awaiting Draft'}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                        {activeAnalysis
                          ? `Grade ${activeAnalysis.metrics.fkGrade} • Burstiness SD ${activeAnalysis.metrics.burstiness}`
                          : 'Start writing to unlock live 3-pillar feedback'}
                      </div>
                    </div>

                    {/* Native <progress> Ring per modern-web-guidance progress-ring */}
                    <div
                      className="mwg-progress-ring-wrap"
                      style={{
                        ['--ring-size' as string]: '74px',
                        ['--ring-value' as string]: activeAnalysis ? activeAnalysis.overallScore : 0,
                      }}
                    >
                      <progress
                        className="mwg-progress-ring"
                        value={activeAnalysis ? activeAnalysis.overallScore : 0}
                        max={100}
                        aria-label={`Overall writing score: ${activeAnalysis ? activeAnalysis.overallScore : 0} out of 100`}
                        aria-valuetext={`${activeAnalysis ? activeAnalysis.overallScore : 0} out of 100`}
                        style={{
                          ['--ring-value' as string]: activeAnalysis ? activeAnalysis.overallScore : 0,
                          ['--ring-fill' as string]:
                            (activeAnalysis?.overallScore || 0) >= 85
                              ? '#10b981'
                              : (activeAnalysis?.overallScore || 0) >= 72
                              ? '#f59e0b'
                              : '#a855f7',
                        }}
                      />
                      <div className="mwg-progress-ring-label" aria-hidden="true">
                        <span className="text-lg font-bold font-mono text-[var(--text-normal)] leading-none">
                          {activeAnalysis ? activeAnalysis.overallScore : '—'}
                        </span>
                        <span className="text-[11px] text-[var(--text-faint)]">/100</span>
                      </div>
                    </div>
                  </div>

                  {/* 3 Core Pillar Bars */}
                  <div className="space-y-2.5">
                    {(['clarity', 'cadence', 'voice'] as const).map((pillar) => {
                      const val = activeAnalysis ? activeAnalysis.pillars[pillar] : 0;
                      const meta = PILLAR_META[pillar];
                      return (
                        <div key={pillar} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className={`font-semibold ${meta.color}`}>
                              {meta.label} <span className="text-[var(--text-faint)] font-normal">Lv.{writingProfile.pillars[pillar].level}</span>
                            </span>
                            <span className="font-mono text-[var(--text-normal)]">{val || '—'}</span>
                          </div>
                          <progress
                            className="mwg-bar"
                            value={val}
                            max={100}
                            aria-label={`${meta.label} score: ${val}`}
                            style={{ ['--bar-fill' as string]: meta.barColor }}
                          />
                        </div>
                      );
                    })}
                  </div>

                  {/* XP Award Summary (shown right after rating & saving) */}
                  {lastXpAward && (
                    <div className="solis-milestone-pill p-3 rounded-xl bg-emerald-950/30 border border-emerald-700/40 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between font-bold text-emerald-300">
                        <span>{lastCompletionPraise?.headline || 'Session XP Earned'}</span>
                        <span className="font-mono">+{lastXpAward.totalXp} XP</span>
                      </div>
                      {lastCompletionPraise?.body && (
                        <p className="text-[var(--text-normal)] leading-relaxed">{lastCompletionPraise.body}</p>
                      )}
                      <div className="flex flex-wrap gap-1.5 text-[var(--text-muted)]">
                        <span>Words +{lastXpAward.baseWordsXp}</span>
                        <span>• Craft +{lastXpAward.qualityBonusXp}</span>
                        {lastXpAward.questBonusXp > 0 && <span className="text-amber-300">• Quest +{lastXpAward.questBonusXp}</span>}
                        {lastXpAward.wikilinkBonusXp > 0 && <span className="text-purple-300">• Graph +{lastXpAward.wikilinkBonusXp}</span>}
                        {lastXpAward.streakBonusXp > 0 && <span className="text-orange-300">• Streak +{lastXpAward.streakBonusXp}</span>}
                      </div>
                      {lastXpAward.newlyUnlockedBadges.length > 0 && (
                        <div className="pt-1 text-amber-300 font-semibold">
                          New Badge: {lastXpAward.newlyUnlockedBadges.map((b) => `${b.icon} ${b.title}`).join(', ')}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Actionable Coaching Cards */}
                {activeAnalysis && activeAnalysis.coachingCards.length > 0 && (
                  <div className="p-4 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-2.5">
                    <h2 className="text-xs uppercase tracking-wider font-semibold text-[var(--text-faint)]">
                      Surgical Rewrite Coaching
                    </h2>
                    {activeAnalysis.coachingCards.slice(0, 2).map((card, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--text-normal)]">{card.title}</span>
                          <span className="uppercase text-[11px] font-mono text-amber-400">{card.pillar}</span>
                        </div>
                        <p className="text-[var(--text-muted)] leading-relaxed">{card.explanation}</p>
                        <p className="text-purple-300 font-medium">Tip: {card.actionableTip}</p>
                        {card.suggestedRewrite && (
                          <div className="p-2 rounded-lg bg-emerald-950/30 border border-emerald-800/40 text-emerald-200 font-serif">
                            <span className="text-[11px] uppercase font-sans font-bold text-emerald-400 block mb-0.5">
                              Tighter Rewrite Idea
                            </span>
                            {card.suggestedRewrite}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Native <details> Inline Reading Prescription (modern-web-guidance accordion) */}
                <details className="mwg-accordion rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] p-4 text-xs">
                  <summary className="flex items-center justify-between font-semibold text-[var(--text-normal)]">
                    <span className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-amber-400" />
                      <span>Reading Prescription: {matchedPrescription.author}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--text-faint)]" />
                  </summary>
                  <div className="pt-3 mt-3 border-t border-[var(--border-subtle)] space-y-2">
                    <div className="font-bold text-amber-300">
                      {matchedPrescription.title} — <span className="font-normal text-[var(--text-muted)]">{matchedPrescription.source}</span>
                    </div>
                    <p className="text-[var(--text-muted)]">{matchedPrescription.advice}</p>
                    <blockquote className="p-3 rounded-xl bg-[var(--bg-primary)] border-l-2 border-amber-500 font-serif text-xs leading-relaxed text-[var(--text-normal)] whitespace-pre-line">
                      {matchedPrescription.passage}
                    </blockquote>
                  </div>
                </details>
              </aside>
              )}
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 2: RPG LEVELS, 4 PILLAR MASTERIES, BADGES & WEEKLY TRIAL    */}
        {/* =============================================================== */}
        {studioTab === 'mastery' && (
          <div className="space-y-5">
            {/* Mastery Overview Card: Rank, XP Progress, Local Clock/Reset & Calendar Export */}
            <section className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3.5">
                <SolisLogo className="w-11 h-11 shrink-0 shadow-sm rounded-2xl" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-[var(--text-normal)]">
                      Lv.{writingProfile.level} {writingProfile.rankTitle}
                    </h2>
                    {temporalCtx.isWeeklyRitualDay && (
                      <button
                        type="button"
                        onClick={handleStartWeeklyTrial}
                        className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-600/90 hover:bg-rose-500 text-white flex items-center gap-1 transition-colors"
                      >
                        <Sparkles className="w-3 h-3" aria-hidden="true" />
                        <span>Weekly Trial Due (+250 XP)</span>
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)] mt-1">
                    <span className="flex items-center gap-1 font-medium text-[var(--text-normal)]">
                      <Clock className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                      <time dateTime={temporalCtx.todayIso}>
                        {temporalCtx.formattedDate} • {temporalCtx.formattedTime}
                      </time>
                    </span>
                    <span className="text-[var(--text-faint)]">({temporalCtx.timeZone})</span>
                    <span className="text-purple-300">
                      {temporalCtx.greeting} • Quests reset in {temporalCtx.timeUntilResetLabel}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-[180px] p-2.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-amber-300">{writingProfile.totalXp} XP</span>
                    <span className="text-[var(--text-faint)] font-mono">
                      Next: {writingProfile.nextLevelXp}
                    </span>
                  </div>
                  <progress
                    className="mwg-bar"
                    value={levelProgressPct}
                    max={100}
                    aria-label={`Overall writing level progress: ${levelProgressPct}%`}
                    style={{ ['--bar-fill' as string]: '#f59e0b' }}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleExportCalendarIcs}
                  className="px-3 py-2 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-amber-500/60 text-xs text-[var(--text-muted)] hover:text-amber-300 flex items-center gap-1.5 transition-colors"
                  title="Export Sunday Weekly Assessment + Writing Sessions to Apple/Google/Outlook Calendar (.ics)"
                >
                  <Calendar className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  <span>Export Calendar (.ics)</span>
                </button>
              </div>
            </section>

            {/* 4 Pillar Mastery Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {(['clarity', 'cadence', 'voice', 'volume'] as const).map((pillar) => {
                const stat = writingProfile.pillars[pillar];
                const meta = PILLAR_META[pillar];
                return (
                  <div
                    key={pillar}
                    className="p-4 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className={`text-sm font-bold ${meta.color}`}>{meta.label} Mastery</div>
                        <div className="text-xs text-[var(--text-faint)] mt-0.5">{meta.desc}</div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] font-mono text-sm font-bold text-[var(--text-normal)]">
                        Lv.{stat.level}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-[var(--text-muted)]">
                        <span>{stat.xp} XP</span>
                        <span>Next: {stat.nextLevelXp} XP</span>
                      </div>
                      <progress
                        className="mwg-bar"
                        value={stat.progressPct}
                        max={100}
                        aria-label={`${meta.label} mastery level ${stat.level}, ${stat.progressPct}%`}
                        style={{ ['--bar-fill' as string]: meta.barColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Weekly Calibration Ritual Card + Learned Style Fingerprint */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Weekly Calibration Card */}
              <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-5 h-5 text-rose-400" />
                    <div>
                      <h2 className="text-sm font-bold text-[var(--text-normal)]">
                        10-Minute Weekly Assessment Ritual
                      </h2>
                      <p className="text-xs text-[var(--text-muted)]">
                        Next scheduled Sunday ritual: <strong className="text-amber-300">{temporalCtx.nextWeeklyRitualLabel}</strong> ({temporalCtx.timeZone})
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-rose-950/50 border border-rose-700/40 text-xs font-mono text-rose-300">
                    +{weeklyChallenge.xpReward} XP
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-2 text-xs">
                  <div className="font-bold text-amber-300">{weeklyChallenge.title}</div>
                  <p className="text-[var(--text-muted)] leading-relaxed">{weeklyChallenge.prompt}</p>
                  <ul className="space-y-1 pt-1 text-[var(--text-normal)]">
                    {weeklyChallenge.constraints.map((c, idx) => (
                      <li key={idx} className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                        <span>{c.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleStartWeeklyTrial}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <Timer className="w-3.5 h-3.5" />
                    <span>Launch 10-Min Trial Now</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCalendarIcs}
                    className="px-3.5 py-2 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-xs text-[var(--text-normal)] flex items-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Sync Sunday Reminder (.ics)</span>
                  </button>
                </div>
              </div>

              {/* Learned Personal Style Fingerprint */}
              <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[var(--text-normal)] flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-purple-400" />
                    <span>Learned Style Fingerprint</span>
                  </h2>
                  <span className="text-xs text-[var(--text-faint)]">
                    {fingerprint.entryCount} rated drafts • {writingProfile.totalWordsWritten} lifetime words
                  </span>
                </div>

                {fingerprint.entryCount > 0 ? (
                  <div className="space-y-3 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      {fingerprint.voiceDescriptors.map((desc) => (
                        <span
                          key={desc}
                          className="px-2.5 py-1 rounded-full bg-purple-950/50 border border-purple-700/40 text-purple-300 font-medium"
                        >
                          {desc}
                        </span>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="p-2.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
                        <div className="text-[var(--text-faint)]">Avg Score</div>
                        <div className="text-lg font-bold font-mono text-amber-400">{fingerprint.avgOverallScore}</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
                        <div className="text-[var(--text-faint)]">Burstiness SD</div>
                        <div className="text-lg font-bold font-mono text-sky-400">{fingerprint.signatureMetrics.burstiness}</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
                        <div className="text-[var(--text-faint)]">Avg Words/Sent</div>
                        <div className="text-lg font-bold font-mono text-emerald-400">{fingerprint.signatureMetrics.avgSentenceLength}</div>
                      </div>
                    </div>

                    {fingerprint.crutchWords.length > 0 && (
                      <div className="p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-1.5">
                        <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Detected Personal Crutch Words</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {fingerprint.crutchWords.map((cw) => (
                            <span
                              key={cw.word}
                              className="px-2 py-0.5 rounded bg-rose-950/40 border border-rose-800/40 text-rose-300 font-mono"
                            >
                              “{cw.word}” ×{cw.totalUses}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-muted)] bg-[var(--bg-primary)] p-4 rounded-xl border border-[var(--border-subtle)] leading-relaxed">
                    Rate and save your first draft to begin building your personal style fingerprint. Star drafts you love to weight your signature cadence 3× higher.
                  </p>
                )}
              </div>
            </div>

            {/* Achievements / Badges & Rank Ladder */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-3">
                <h2 className="text-sm font-bold text-[var(--text-normal)] flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-400" />
                  <span>Craft Badges ({writingProfile.unlockedBadgeIds.length}/{WRITING_BADGES.length})</span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {WRITING_BADGES.map((badge: WritingBadge) => {
                    const unlocked = writingProfile.unlockedBadgeIds.includes(badge.id);
                    return (
                      <div
                        key={badge.id}
                        className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                          unlocked
                            ? 'bg-amber-950/25 border-amber-700/50'
                            : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] opacity-55'
                        }`}
                      >
                        <span className="text-xl leading-none">{badge.icon}</span>
                        <div>
                          <div className="font-bold text-[var(--text-normal)]">{badge.title}</div>
                          <div className="text-[var(--text-muted)] mt-0.5">{badge.description}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-3">
                <h2 className="text-sm font-bold text-[var(--text-normal)] flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-purple-400" />
                  <span>Atelier Rank Progression (Lv.1 – Lv.10)</span>
                </h2>
                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1 text-xs">
                  {RANK_TITLES.map((r) => {
                    const reached = writingProfile.level >= r.level;
                    const isCurrent = writingProfile.level === r.level;
                    return (
                      <div
                        key={r.level}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                          isCurrent
                            ? 'bg-[var(--accent-faint)] border-[var(--accent)]'
                            : reached
                            ? 'bg-[var(--bg-primary)] border-emerald-800/40'
                            : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] opacity-60'
                        }`}
                      >
                        <div>
                          <span className="font-bold text-[var(--text-normal)]">
                            Lv.{r.level} {r.title}
                          </span>
                          <div className="text-[var(--text-muted)]">{r.perk}</div>
                        </div>
                        <span className="font-mono text-[var(--text-faint)] shrink-0">
                          {r.xpRequired} XP
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 3: RATED DRAFT ARCHIVE (LINKED TO OBSIDIAN VAULT)           */}
        {/* =============================================================== */}
        {studioTab === 'archive' && (
          <div className="space-y-3">
            {writingEntries.length === 0 ? (
              <div className="p-10 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-center space-y-3">
                <Feather className="w-10 h-10 text-amber-400/70 mx-auto" />
                <h2 className="text-base font-bold text-[var(--text-normal)]">Clean Slate Archive</h2>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  Every draft you rate in Solis automatically saves as an open Markdown note with YAML frontmatter in your Messy Vault and stays linked to your books via [[wikilinks]].
                </p>
                <button
                  type="button"
                  onClick={() => switchStudioTab('studio')}
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold"
                >
                  Write Your First Draft
                </button>
              </div>
            ) : (
              writingEntries.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`p-4 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    idx >= 4 ? 'mwg-deferred-card' : ''
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleStarEntry(entry.id)}
                        className={`p-1 rounded transition-colors ${
                          entry.starred ? 'text-amber-400' : 'text-[var(--text-faint)] hover:text-amber-300'
                        }`}
                        title="Star as Voice Anchor (3× weight in Style Fingerprint)"
                        aria-label={entry.starred ? 'Unstar draft' : 'Star draft as voice anchor'}
                      >
                        <Star className={`w-4 h-4 ${entry.starred ? 'fill-amber-400' : ''}`} />
                      </button>
                      <h3 className="text-sm font-bold text-[var(--text-normal)] truncate">{entry.title}</h3>
                      {entry.isWeeklyAssessment && (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-rose-950/60 border border-rose-700/40 text-rose-300">
                          Weekly Trial
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-amber-950/50 border border-amber-700/40 text-amber-300">
                        {entry.analysis.overallScore}/100 • +{entry.xpEarned} XP
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                      <span>
                        {formatPlainDateDisplay(entry.dateKey)} at {formatLocalTimeFromEpoch(entry.createdAt)}
                      </span>
                      <span>•</span>
                      <span>{entry.analysis.metrics.wordCount} words</span>
                      <span>•</span>
                      <span>{formatLocalizedDuration(entry.durationSec, 'short')}</span>
                      {entry.linkedEntities.length > 0 && (
                        <>
                          <span>•</span>
                          <span className="text-purple-300">
                            {entry.linkedEntities.map((l) => `[[${l}]]`).join(', ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleLoadEntryForRevision(entry)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-xs text-[var(--text-normal)]"
                    >
                      Open in Studio
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenVaultNote(entry.noteId)}
                      className="px-3 py-1.5 rounded-lg bg-purple-950/50 border border-purple-700/40 hover:bg-purple-900/50 text-xs text-purple-200"
                    >
                      View in Messy Vault
                    </button>
                    {onDeleteEntry && (
                      <ConfirmDeleteButton
                        compact
                        onConfirm={() => {
                          void onDeleteEntry(entry.id);
                        }}
                        ariaLabel={`Delete draft ${entry.title}`}
                        className="border border-[var(--border-subtle)] bg-[var(--bg-primary)]"
                      />
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* INTERACTIVE "ASK ORACLE" MODAL (Native <dialog> per modern-web-guidance) */}
      {/* =================================================================== */}
      <dialog
        id="atelier-oracle-dialog"
        ref={oracleDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby="oracle-dialog-title"
        className="mwg-dialog w-full"
      >
        <div className="bg-[var(--bg-secondary)] border border-[var(--border-focus)] rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4 text-xs text-[var(--text-normal)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-600 to-indigo-700 flex items-center justify-center text-white">
                <Wand2 className="w-4 h-4" />
              </div>
              <div>
                <h2 id="oracle-dialog-title" className="text-base font-bold text-[var(--text-normal)]">
                  Writing Oracle: What Should I Write?
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Pick a mood &amp; format — tailored to your Lunaris books, Messy Vault notes &amp; {temporalCtx.phase} energy.
                </p>
              </div>
            </div>
            <button
              type="button"
              {...({ command: 'close', commandfor: 'atelier-oracle-dialog' } as Record<string, string>)}
              onClick={() => oracleDialogRef.current?.close()}
              aria-label="Close Writing Oracle"
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Step 1: Mood Selector */}
          <div className="space-y-1.5">
            <div className="font-semibold text-[var(--text-muted)] uppercase tracking-wider">1. Choose Your Mood</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'analytical', label: '🧠 Analytical' },
                  { id: 'reflective', label: '🌙 Reflective' },
                  { id: 'creative', label: '🎨 Creative' },
                  { id: 'persuasive', label: '⚡ Persuasive' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  autoFocus={m.id === 'analytical'}
                  onClick={() => setOracleMood(m.id)}
                  className={`px-3 py-2 rounded-xl border font-medium transition-colors ${
                    oracleMood === m.id
                      ? 'bg-[var(--accent)] border-purple-400 text-white'
                      : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Step 2: Format Selector */}
          <div className="space-y-1.5">
            <div className="font-semibold text-[var(--text-muted)] uppercase tracking-wider">2. Choose Format</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'vault-synthesis', label: '🕸️ Vault Link' },
                  { id: 'micro-essay', label: '📝 Micro-Essay' },
                  { id: 'story-scene', label: '🎬 Story Scene' },
                  { id: 'letter', label: '✉️ Letter / Memo' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setOracleFormat(f.id)}
                  className={`px-3 py-2 rounded-xl border font-medium transition-colors ${
                    oracleFormat === f.id
                      ? 'bg-amber-600 border-amber-400 text-white'
                      : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Generated Prompt Card */}
          <div className="p-4 rounded-xl bg-[var(--bg-primary)] border border-purple-700/40 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-amber-300">{oracleSuggestion.title}</span>
              <span className="font-mono text-xs text-purple-300">+105 XP Quest</span>
            </div>
            <p className="text-xs text-[var(--text-normal)] leading-relaxed">{oracleSuggestion.prompt}</p>
            {oracleSuggestion.suggestedLinks.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {oracleSuggestion.suggestedLinks.map((l) => (
                  <span
                    key={l}
                    className="px-2 py-0.5 rounded bg-purple-950/50 border border-purple-700/40 text-purple-300 font-mono"
                  >
                    [[{l}]]
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setOracleReroll((r) => r + 1)}
              className="px-3 py-2 rounded-xl bg-[var(--bg-tertiary)] hover:bg-[var(--border-subtle)] text-[var(--text-normal)] font-medium flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reroll Idea</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                {...({ command: 'close', commandfor: 'atelier-oracle-dialog' } as Record<string, string>)}
                onClick={() => oracleDialogRef.current?.close()}
                className="px-3 py-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-normal)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAcceptOraclePrompt}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:opacity-95 text-white font-semibold flex items-center gap-1.5"
              >
                <Feather className="w-3.5 h-3.5" />
                <span>Write This Prompt</span>
              </button>
            </div>
          </div>
        </div>
      </dialog>

      {/* =================================================================== */}
      {/* ACCESSIBLE TOP-LAYER TOAST POPOVER (popover="manual" + aria-live)   */}
      {/* =================================================================== */}
      <div role="region" aria-label="Writing Studio Notifications">
        <div className="sr-only" aria-live="polite" ref={liveAnnouncementRef} />
        <div
          id="atelier-studio-toast"
          ref={toastPopoverRef}
          {...({ popover: 'manual' } as Record<string, string>)}
          className="mwg-toast items-center justify-between gap-3 px-4 py-3 text-xs"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="leading-snug">{toastMessage}</span>
          </div>
          <button
            type="button"
            {...({ popovertarget: 'atelier-studio-toast', popovertargetaction: 'hide' } as Record<string, string>)}
            onClick={() => toastPopoverRef.current?.hidePopover?.()}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-normal)] shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* SUNLIT FOCUS MODE (Extracted reusable overlay with Aa typography, width & typewriter flow) */}
      {isFocusMode && (
        <SolisFocusOverlay
          draftTitle={draftTitle}
          draftText={draftText}
          liveWordCount={liveWordCount}
          wordGoal={wordGoal}
          wordGoalPct={wordGoalPct}
          activeSessionSec={activeSessionSec}
          lastAutoSavedAt={lastAutoSavedAt}
          sprintPresetMin={sprintPresetMin}
          sprintSecondsLeft={sprintSecondsLeft}
          sprintRunning={sprintRunning}
          liveEncouragementStrip={liveEncouragementStrip}
          onChangeTitle={(t) => {
            setDraftTitle(t);
            lastKeystrokeRef.current = Date.now();
            setSaveStatus('editing');
          }}
          onChangeText={handleDraftTextChange}
          onChangeSprintPreset={(mins) => {
            setSprintPresetMin(mins);
            setSprintRunning(false);
            setSprintSecondsLeft(mins * 60);
          }}
          onToggleSprint={() => setSprintRunning((r) => !r)}
          onResetSprint={() => {
            setSprintRunning(false);
            setSprintSecondsLeft(sprintPresetMin * 60);
          }}
          onOpenCitations={() => setIsCitationDrawerOpen(true)}
          onRateAndSave={handleRateAndSave}
          onClose={() => setIsFocusMode(false)}
        />
      )}

      {/* =================================================================== */}
      {/* LINKED LUNARIS HIGHLIGHTS & CITATION DRAWER                         */}
      {/* =================================================================== */}
      {isCitationDrawerOpen && (
        <div
          className="fixed inset-0 z-[60] flex justify-end bg-black/55 backdrop-blur-xs animate-in fade-in"
          onClick={() => setIsCitationDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Lunaris Reader Highlights and Citations"
            onClick={(e) => e.stopPropagation()}
            className="w-[min(26rem,92dvw)] h-full bg-[var(--surface-pane)] border-l border-[var(--border-subtle)] shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Drawer Header */}
            <div className="px-4 py-3.5 safe-top border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[var(--text-normal)] flex items-center gap-1.5">
                  <Quote className="w-4 h-4 text-purple-400 shrink-0" />
                  <span>Lunaris Citations</span>
                </h2>
                <p className="text-[11px] text-[var(--text-muted)] truncate">
                  Tap any highlight, book, or note to insert into your draft
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCitationDrawerOpen(false)}
                aria-label="Close citations drawer"
                className="touch-target p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search & Tabs */}
            <div className="p-3 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] space-y-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--text-faint)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={citationQuery}
                  onChange={(e) => setCitationQuery(e.target.value)}
                  placeholder="Filter Lunaris highlights, books, notes..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-base sm:text-xs text-[var(--text-normal)] placeholder:text-[var(--text-faint)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="grid grid-cols-3 gap-1 bg-[var(--bg-secondary)] p-0.5 rounded-lg border border-[var(--border-subtle)] text-[11px]">
                <button
                  type="button"
                  onClick={() => setCitationTab('highlights')}
                  className={`py-1.5 rounded-md font-medium transition-colors ${
                    citationTab === 'highlights' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Highlights ({filteredHighlights.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCitationTab('books')}
                  className={`py-1.5 rounded-md font-medium transition-colors ${
                    citationTab === 'books' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Books ({filteredCitationBooks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCitationTab('notes')}
                  className={`py-1.5 rounded-md font-medium transition-colors ${
                    citationTab === 'notes' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Notes ({filteredCitationNotes.length})
                </button>
              </div>
            </div>

            {/* Scrollable Citation Cards */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 safe-bottom text-xs">
              {citationTab === 'highlights' && (
                filteredHighlights.length > 0 ? (
                  filteredHighlights.map((h) => {
                    const sourceBook = books.find((b) => b.id === h.bookId)?.title || 'Lunaris Reading Vault';
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => handleInsertHighlightQuote(h.text, sourceBook)}
                        className="w-full text-left p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-all space-y-1.5 group"
                      >
                        <p className="text-xs text-[var(--text-normal)] font-serif leading-relaxed">
                          &ldquo;{h.text}&rdquo;
                        </p>
                        {h.note && (
                          <p className="text-[11px] text-[var(--text-muted)] italic">
                            Note: {h.note}
                          </p>
                        )}
                        <div className="flex items-center justify-between gap-2 pt-1 text-[10px]">
                          <span className="font-mono text-purple-300 truncate">[[{sourceBook}]]</span>
                          <span className="text-[var(--accent)] font-semibold shrink-0 group-hover:underline">
                            + Cite (+15 XP)
                          </span>
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <div className="p-6 text-center text-[var(--text-muted)] space-y-1.5">
                    <Quote className="w-6 h-6 mx-auto text-[var(--text-faint)]" />
                    <p className="font-semibold text-[var(--text-normal)]">No synced highlights yet</p>
                    <p className="text-[11px]">
                      Highlight passages in Lunaris Reader and tap Sync — they will appear right here for 1-click citations.
                    </p>
                  </div>
                )
              )}

              {citationTab === 'books' && (
                filteredCitationBooks.length > 0 ? (
                  filteredCitationBooks.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        handleInsertWikilink(b.title);
                        showToast(`Linked [[${b.title}]] in your draft (+15 XP)`);
                      }}
                      className="w-full text-left p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-all flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--text-normal)] truncate">{b.title}</div>
                        <div className="text-[11px] text-[var(--text-faint)] truncate">{b.author}</div>
                      </div>
                      <span className="text-[10px] font-mono text-[var(--accent)] shrink-0">+ [[Link]]</span>
                    </button>
                  ))
                ) : (
                  <p className="p-6 text-center text-[var(--text-faint)]">No synced Lunaris books found.</p>
                )
              )}

              {citationTab === 'notes' && (
                filteredCitationNotes.length > 0 ? (
                  filteredCitationNotes.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        handleInsertWikilink(n.title);
                        showToast(`Linked [[${n.title}]] in your draft (+15 XP)`);
                      }}
                      className="w-full text-left p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-all space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-normal)] truncate">{n.title}</span>
                        <span className="text-[10px] font-mono text-[var(--accent)] shrink-0">+ [[Link]]</span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                        {n.content.replace(/^---[\s\S]*?---/, '').trim()}
                      </p>
                    </button>
                  ))
                ) : (
                  <p className="p-6 text-center text-[var(--text-faint)]">No vault notes found.</p>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
