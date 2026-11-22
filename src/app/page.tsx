'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { 
  BookOpen, 
  FileText, 
  Share2, 
  Headphones, 
  Upload, 
  Sparkles, 
  HelpCircle, 
  Settings, 
  Plus, 
  Search, 
  Columns, 
  HardDrive,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  FolderOpen,
  Flame,
  Database,
  Brain,
  Lightbulb,
  Maximize2,
  Minimize2,
  Trash2,
  Smartphone,
  Layers,
  Palette,
  Feather
} from 'lucide-react';

// Types
import { Book, BookHighlight } from '@/types/book';
import { VaultNote, GraphNode } from '@/types/vault';
import { AudiobookTranscript, TranscriptCue } from '@/types/transcript';
import { PrimaryHub, ActiveView, SidebarTab, WorkspaceSettings } from '@/types/workspace';
import { HabitGoal, HabitStats, HabitDayLog } from '@/types/habit';
import { Flashcard, FlashcardGrade, HeadwayInspiration } from '@/types/flashcard';
import { WritingEntry, WritingProfile } from '@/types/writing';
import { SearchIndexItem } from '@/workers/cryptoSearchWorker';
import { workerBuildSearchIndex } from '@/lib/workers/workerBridge';
import { formatTime } from '@/lib/parsers/audioParser';
import { ensureModernWebPolyfills, getLocalTodayIso, yieldToMain } from '@/lib/modernWeb';
import { createEmptyWritingProfile } from '@/lib/writing/gamification';

// Storage, Crypto & Turso Database
import { 
  getBooks, 
  saveBook, 
  saveBookContent,
  getBookContent,
  deleteBook as dbDeleteBook,
  getNotes, 
  saveNote as dbSaveNote, 
  deleteNote as dbDeleteNote,
  getHighlights,
  getAllHighlights,
  saveHighlight as dbSaveHighlight,
  getTranscript,
  saveTranscript as dbSaveTranscript,
  getFlashcards,
  saveFlashcards as dbSaveFlashcards,
  saveFlashcard as dbSaveFlashcard,
  deleteFlashcard as dbDeleteFlashcard,
  getSettings,
  saveSettings as dbSaveSettings,
  getWritingEntries,
  saveWritingEntry as dbSaveWritingEntry,
  saveWritingEntries as dbSaveWritingEntries,
  getWritingProfile,
  saveWritingProfile as dbSaveWritingProfile,
  clearAllData as dbClearAllData,
  defaultSettings
} from '@/lib/storage/idb';
import { pickVaultDirectory, readMarkdownFilesFromDir, writeMarkdownFileToDir } from '@/lib/storage/fsa';
import { DEMO_BOOKS, DEMO_NOTES, DEMO_TRANSCRIPT, getDemoEpubKafka } from '@/lib/demoData';
import { buildGraphData } from '@/lib/graph/graphBuilder';
import type { ParsedEpub } from '@/lib/parsers/epubParser';
import { connectSeriesEpisodes } from '@/lib/metadata/seriesDetector';
import { autoEnrichBook } from '@/lib/metadata/metadataService';
import { 
  getHabitLogs, 
  getHabitGoal, 
  saveHabitGoal, 
  logReadingSession, 
  logWritingSession,
  computeHabitStats, 
  generateDailyReadingMarkdownNote,
  defaultGoal 
} from '@/lib/habits/habitTracker';
import { calculateNextReview, isCardDue, createFlashcardFromHighlight } from '@/lib/spacedRepetition/sm2';
import { HEADWAY_INSPIRATIONS } from '@/lib/inspirations/headwayInspirations';

// Lightweight Core Chrome (always visible above-the-fold)
import { RibbonBar } from '@/components/layout/RibbonBar';
import { LeftSidebar } from '@/components/layout/LeftSidebar';
import { StatusBar } from '@/components/layout/StatusBar';
import { BookCoverImage } from '@/components/common/BookCoverImage';
import { BookFormatBadge } from '@/components/common/BookFormatBadge';

// Code-Split Heavy Views & On-Demand Modals (modern-web-guidance: dynamic imports for faster LCP/TTI)
const ViewLoader = () => (
  <div className="h-full w-full flex items-center justify-center text-xs text-[var(--text-muted)] font-mono">
    <div className="flex items-center gap-2">
      <div className="w-4 h-4 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin" />
      <span>Loading workspace module...</span>
    </div>
  </div>
);

const RightSidebar = dynamic(() => import('@/components/layout/RightSidebar').then(m => m.RightSidebar), { ssr: false });
const CommandPalette = dynamic(() => import('@/components/layout/CommandPalette').then(m => m.CommandPalette), { ssr: false });
const GuidedTour = dynamic(() => import('@/components/layout/GuidedTour').then(m => m.GuidedTour), { ssr: false });
const ActiveReader = dynamic(() => import('@/components/readers/ActiveReader').then(m => m.ActiveReader), { ssr: false, loading: ViewLoader });
const MarkdownEditor = dynamic(() => import('@/components/notes/MarkdownEditor').then(m => m.MarkdownEditor), { ssr: false, loading: ViewLoader });
const KnowledgeGraphView = dynamic(() => import('@/components/notes/KnowledgeGraphView').then(m => m.KnowledgeGraphView), { ssr: false, loading: ViewLoader });
const WritingStudio = dynamic(() => import('@/components/writing/WritingStudio').then(m => m.WritingStudio), { ssr: false, loading: ViewLoader });
const HabitMeter = dynamic(() => import('@/components/habits/HabitMeter').then(m => m.HabitMeter), { ssr: false, loading: ViewLoader });
const StreakInfographicCard = dynamic(() => import('@/components/habits/StreakInfographicCard').then(m => m.StreakInfographicCard), { ssr: false });
const FlashcardDeck = dynamic(() => import('@/components/spacedRepetition/FlashcardDeck').then(m => m.FlashcardDeck), { ssr: false, loading: ViewLoader });
const DailyInspirations = dynamic(() => import('@/components/inspirations/DailyInspirations').then(m => m.DailyInspirations), { ssr: false, loading: ViewLoader });
const ImportModal = dynamic(() => import('@/components/modals/ImportModal').then(m => m.ImportModal), { ssr: false });
const SettingsModal = dynamic(() => import('@/components/modals/SettingsModal').then(m => m.SettingsModal), { ssr: false });
const SpotlightSearchModal = dynamic(() => import('@/components/modals/SpotlightSearchModal').then(m => m.SpotlightSearchModal), { ssr: false });
const DeviceSyncModal = dynamic(() => import('@/components/modals/DeviceSyncModal').then(m => m.DeviceSyncModal), { ssr: false });
const MetadataEnrichModal = dynamic(() => import('@/components/modals/MetadataEnrichModal').then(m => m.MetadataEnrichModal), { ssr: false });
const BookDetailsDrawer = dynamic(() => import('@/components/modals/BookDetailsDrawer').then(m => m.BookDetailsDrawer), { ssr: false });
const AskBookDrawer = dynamic(() => import('@/components/ai/AskBookDrawer').then(m => m.AskBookDrawer), { ssr: false });

export default function Home() {
  // Core Data
  const [books, setBooks] = useState<Book[]>([]);
  const [notes, setNotes] = useState<VaultNote[]>([]);
  const [highlights, setHighlights] = useState<BookHighlight[]>([]);
  const [allHighlights, setAllHighlights] = useState<BookHighlight[]>([]);
  const [transcripts, setTranscripts] = useState<Record<string, AudiobookTranscript>>({});
  const [settings, setSettings] = useState<WorkspaceSettings>(defaultSettings);
  const [habitLogs, setHabitLogs] = useState<Record<string, HabitDayLog>>({});
  const [habitGoal, setHabitGoal] = useState<HabitGoal>(defaultGoal);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [writingEntries, setWritingEntries] = useState<WritingEntry[]>([]);
  const [writingProfile, setWritingProfile] = useState<WritingProfile>(() => createEmptyWritingProfile());
  const [isStreakModalOpen, setIsStreakModalOpen] = useState(false);
  const [isWhispersyncActive, setIsWhispersyncActive] = useState(false);
  const [isSpotlightOpen, setIsSpotlightOpen] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isTursoConnected, setIsTursoConnected] = useState(false);
  const clearSlateDialogRef = React.useRef<HTMLDialogElement>(null);

  // 4-Hub Architecture & View Selection
  const [primaryHub, setPrimaryHub] = useState<PrimaryHub>('reader');
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [selectedNote, setSelectedNote] = useState<VaultNote | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>('library');
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('books');
  const [libraryFilter, setLibraryFilter] = useState<'all' | 'epub' | 'pdf' | 'audio' | 'cbz' | 'series'>('all');

  // Sidebar Toggles & Immersive Reading Mode
  const [isLeftSidebarOpen, setIsLeftSidebarOpen] = useState(true);
  const [isRightSidebarOpen, setIsRightSidebarOpen] = useState(false);
  const [isImmersiveReading, setIsImmersiveReading] = useState(false);

  // Modals & Tour
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [isClearSlateModalOpen, setIsClearSlateModalOpen] = useState(false);
  const [isDeviceSyncModalOpen, setIsDeviceSyncModalOpen] = useState(false);
  const [syncInitialCode, setSyncInitialCode] = useState('');
  const [isMetadataModalOpen, setIsMetadataModalOpen] = useState(false);
  const [metadataTargetBook, setMetadataTargetBook] = useState<Book | null>(null);
  const [isDetailsDrawerOpen, setIsDetailsDrawerOpen] = useState(false);
  const [drawerBook, setDrawerBook] = useState<Book | null>(null);
  const [isAskBookOpen, setIsAskBookOpen] = useState(false);
  const [askBookSelectedText, setAskBookSelectedText] = useState<string>('');

  // FSA Local Folder Handle
  const [dirHandle, setDirHandle] = useState<FileSystemDirectoryHandle | null>(null);

  // Global Audio Playback State
  const [audioPlayback, setAudioPlayback] = useState<{
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    book: Book | null;
  }>({
    isPlaying: false,
    currentTime: 0,
    duration: 180,
    book: null
  });

  // Real binary book content & loaded reader states
  const [parsedEpub, setParsedEpub] = useState<ParsedEpub | null>(null);
  const [bookBlobUrl, setBookBlobUrl] = useState<string | null>(null);
  const [isLoadingBookContent, setIsLoadingBookContent] = useState(false);

  // Load real binary book buffer from IndexedDB on book selection
  useEffect(() => {
    let isMounted = true;
    let createdUrl: string | null = null;

    async function loadBookPayload() {
      if (!selectedBook) {
        setParsedEpub(null);
        setBookBlobUrl(null);
        return;
      }

      setIsLoadingBookContent(true);

      try {
        const buffer = await getBookContent(selectedBook.id);

        if (selectedBook.format === 'epub') {
          if (buffer) {
            const { parseEpub } = await import('@/lib/parsers/epubParser');
            const parsed = await parseEpub(buffer);
            if (isMounted) setParsedEpub(parsed);
          } else if (selectedBook.id === 'demo-epub-1') {
            if (isMounted) setParsedEpub(getDemoEpubKafka());
          } else {
            if (isMounted) setParsedEpub(null);
          }
          if (isMounted) setBookBlobUrl(null);
        } else if (selectedBook.format === 'pdf') {
          if (buffer) {
            const blob = new Blob([buffer], { type: 'application/pdf' });
            createdUrl = URL.createObjectURL(blob);
            if (isMounted) setBookBlobUrl(createdUrl);
          } else {
            if (isMounted) setBookBlobUrl(null);
          }
          if (isMounted) setParsedEpub(null);
        } else if (selectedBook.format === 'audio') {
          if (buffer) {
            const blob = new Blob([buffer], { type: 'audio/mpeg' });
            createdUrl = URL.createObjectURL(blob);
            if (isMounted) setBookBlobUrl(createdUrl);
          } else {
            if (isMounted) setBookBlobUrl(null);
          }
          if (isMounted) setParsedEpub(null);
        } else {
          if (isMounted) {
            setParsedEpub(null);
            setBookBlobUrl(null);
          }
        }
      } catch (err) {
        console.error('Failed to load book content from IndexedDB:', err);
      } finally {
        if (isMounted) setIsLoadingBookContent(false);
      }
    }

    loadBookPayload();

    return () => {
      isMounted = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [selectedBook?.id, selectedBook?.format]);

  // Load Initial Data from IndexedDB + conditional Modern Web polyfills (Temporal, Popover, Invoker)
  useEffect(() => {
    async function init() {
      await ensureModernWebPolyfills();

      const storedSettings = await getSettings();
      setSettings(storedSettings);
      document.documentElement.setAttribute('data-theme', storedSettings.theme);
      if (storedSettings.tursoUrl && storedSettings.tursoAuthToken && storedSettings.encryptionPassphrase) {
        setIsTursoConnected(true);
      }

      const storedBooks = await getBooks();
      const linkedBooks = connectSeriesEpisodes(storedBooks);
      const storedNotes = await getNotes();
      const storedHabits = await getHabitLogs();
      const storedGoal = await getHabitGoal();
      const storedCards = await getFlashcards();
      const storedWritingEntries = await getWritingEntries();
      const storedWritingProfile = await getWritingProfile();
      const storedAllHighlights = await getAllHighlights();

      setBooks(linkedBooks);
      setNotes(storedNotes);
      setHabitLogs(storedHabits);
      setHabitGoal(storedGoal);
      setCards(storedCards);
      setWritingEntries(storedWritingEntries);
      setWritingProfile(storedWritingProfile);
      setAllHighlights(storedAllHighlights);

      if (linkedBooks.length > 0) {
        setSelectedBook(linkedBooks[0]);
        const bookHighlights = await getHighlights(linkedBooks[0].id);
        setHighlights(bookHighlights);
      }
      if (storedNotes.length > 0) {
        setSelectedNote(storedNotes[0]);
      }
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        const codeParam = urlParams.get('sync') || urlParams.get('code');
        if (codeParam) {
          setSyncInitialCode(codeParam);
          setIsDeviceSyncModalOpen(true);
        }
        const viewParam = urlParams.get('view');
        if (viewParam === 'writing-studio') {
          setPrimaryHub('writing');
          setActiveView('writing-studio');
        } else if (viewParam === 'habits') {
          setPrimaryHub('growth');
          setActiveView('habits');
        }
      }

      setIsLoaded(true);

      // Background auto-enrichment for books missing permanent covers or having generic authors
      (async () => {
        let changed = false;
        const enriched = await Promise.all(
          linkedBooks.map(async (b) => {
            const needsCover = !b.coverUrl || b.coverUrl.startsWith('blob:');
            const isGenericAuthor = !b.author || b.author === 'Unknown Author' || b.author === 'Document' || b.author === 'Audiobook';
            if (needsCover || isGenericAuthor) {
              try {
                const res = await autoEnrichBook(b);
                if (res.coverUrl !== b.coverUrl || res.author !== b.author) {
                  changed = true;
                  await saveBook(res);
                  return res;
                }
              } catch (e) {
                console.warn('Background auto enrich failed for', b.title, e);
              }
            }
            return b;
          })
        );
        if (changed) {
          setBooks(connectSeriesEpisodes(enriched));
        }
      })();
    }
    init();
  }, []);

  // Sync native Clear Slate <dialog> open/close state via showModal()
  useEffect(() => {
    const dlg = clearSlateDialogRef.current;
    if (!dlg) return;
    if (isClearSlateModalOpen) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [isClearSlateModalOpen]);

  // Compute Habit Stats on client mount
  const [habitStats, setHabitStats] = useState<HabitStats>(() => ({
    currentStreak: 0,
    longestStreak: 0,
    totalMinutesAllTime: 0,
    totalWritingMinutesAllTime: 0,
    totalWordsWrittenAllTime: 0,
    totalDaysRead: 0,
    todayMinutes: 0,
    todayReadingMinutes: 0,
    todayWritingMinutes: 0,
    todayWordsWritten: 0,
    todayPages: 0,
    todayCompleted: false,
    history: {}
  }));

  useEffect(() => {
    if (isLoaded) {
      setHabitStats(computeHabitStats(habitLogs, habitGoal));
    }
  }, [habitLogs, habitGoal, isLoaded]);

  // Synchronize primaryHub with activeView
  useEffect(() => {
    if (activeView === 'library' || activeView === 'reader' || activeView === 'split-reader-note' || activeView === 'audio-transcripts') {
      setPrimaryHub('reader');
    } else if (activeView === 'note-editor' || activeView === 'graph') {
      setPrimaryHub('vault');
    } else if (activeView === 'writing-studio') {
      setPrimaryHub('writing');
    } else if (activeView === 'habits' || activeView === 'flashcards' || activeView === 'inspirations') {
      setPrimaryHub('growth');
    }
  }, [activeView]);

  // Background Web Worker Search Index Builder (breaks up long tasks with scheduler.yield() / yieldToMain)
  useEffect(() => {
    if (!isLoaded) return;
    let cancelled = false;

    async function buildIndex() {
      const indexItems: SearchIndexItem[] = [];
      let deadline = performance.now() + 50;

      const maybeYield = async () => {
        if (performance.now() >= deadline) {
          await yieldToMain();
          deadline = performance.now() + 50;
        }
      };

      for (const b of books) {
        if (cancelled) return;
        indexItems.push({
          id: b.id,
          category: 'Books',
          title: b.title,
          content: `${b.title} by ${b.author}. Format: ${b.format.toUpperCase()}. ${b.chapters?.map(c => c.title).join(' ') || ''}`
        });
        await maybeYield();
      }

      for (const n of notes) {
        if (cancelled) return;
        indexItems.push({
          id: n.id,
          category: 'Notes',
          title: n.title,
          content: n.content
        });
        await maybeYield();
      }

      for (const h of highlights) {
        if (cancelled) return;
        indexItems.push({
          id: h.id,
          category: 'Highlights',
          title: `Highlight: "${h.text.substring(0, 35)}..."`,
          content: `${h.text} ${h.note || ''}`,
          sourceRef: h.bookId
        });
        await maybeYield();
      }

      for (const [bookId, t] of Object.entries(transcripts)) {
        const book = books.find(b => b.id === bookId);
        for (const cue of t.cues) {
          if (cancelled) return;
          indexItems.push({
            id: cue.id,
            category: 'Transcripts',
            title: `${book?.title || 'Audiobook'} (${formatTime(cue.startTime)})`,
            content: cue.text,
            sourceRef: `${bookId}#t=${cue.startTime}`
          });
          await maybeYield();
        }
      }

      for (const card of cards) {
        if (cancelled) return;
        indexItems.push({
          id: card.id,
          category: 'Flashcards',
          title: card.front,
          content: `${card.front} ${card.back} ${card.sourceQuote || ''}`
        });
        await maybeYield();
      }

      if (!cancelled) {
        workerBuildSearchIndex(indexItems);
      }
    }

    buildIndex();
    return () => {
      cancelled = true;
    };
  }, [books, notes, highlights, transcripts, cards, isLoaded]);

  // Load Demo Data
  const handleLoadDemoData = useCallback(async () => {
    const linkedDemoBooks = connectSeriesEpisodes(DEMO_BOOKS);
    for (const b of linkedDemoBooks) {
      await saveBook(b);
    }
    for (const n of DEMO_NOTES) {
      await dbSaveNote(n);
    }
    await dbSaveTranscript(DEMO_TRANSCRIPT);

    // Seed sample flashcards
    const todayStr = getLocalTodayIso();
    const initialCards: Flashcard[] = [
      {
        id: 'card-init-1',
        bookTitle: 'Atomic Habits',
        sourceQuote: 'You do not rise to the level of your goals. You fall to the level of your systems.',
        front: 'What is the relationship between goals and systems according to Atomic Habits?',
        back: 'You do not rise to the level of your goals. You fall to the level of your systems. Focus on building compounding daily rituals rather than obsessive target outcomes.',
        citation: 'Chapter 1: The Surprising Power of Atomic Habits',
        interval: 1,
        repetitions: 0,
        easeFactor: 2.5,
        nextReviewDate: todayStr,
        createdAt: Date.now(),
        tags: ['habits', 'systems', 'productivity']
      },
      {
        id: 'card-init-2',
        bookTitle: 'Building a Second Brain',
        sourceQuote: 'Your mind is for having ideas, not holding them.',
        front: 'What is the primary purpose of externalizing personal knowledge in PKM (Obsidian)?',
        back: 'Externalizing ideas frees cognitive working memory for creative synthesis and associative thinking rather than anxious retention.',
        citation: 'Introduction: The Second Brain Method',
        interval: 1,
        repetitions: 0,
        easeFactor: 2.5,
        nextReviewDate: todayStr,
        createdAt: Date.now(),
        tags: ['pkm', 'obsidian', 'knowledge']
      }
    ];
    await dbSaveFlashcards(initialCards);
    setCards(initialCards);

    // Seed habit logs with initial active streak
    const today = new Date();
    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      await logReadingSession(25, 12, 'Atomic Habits & Feedback Loops');
    }
    const updatedHabits = await getHabitLogs();
    setHabitLogs(updatedHabits);

    setBooks(linkedDemoBooks);
    setNotes(DEMO_NOTES);
    setTranscripts({ [DEMO_TRANSCRIPT.bookId]: DEMO_TRANSCRIPT });
    setSelectedBook(linkedDemoBooks[0]);
    setSelectedNote(DEMO_NOTES[0]);
    setActiveView('library');
  }, []);

  // Clear all data (Clean Slate)
  const handleClearAll = useCallback(async () => {
    await dbClearAllData();
    setBooks([]);
    setNotes([]);
    setHighlights([]);
    setAllHighlights([]);
    setTranscripts({});
    setCards([]);
    setHabitLogs({});
    setWritingEntries([]);
    setWritingProfile(createEmptyWritingProfile());
    setSelectedBook(null);
    setSelectedNote(null);
    setActiveView('library');
  }, []);

  // Connect Local Folder via File System Access API
  const handleConnectLocalFolder = useCallback(async () => {
    const handle = await pickVaultDirectory();
    if (handle) {
      setDirHandle(handle);
      const diskNotes = await readMarkdownFilesFromDir(handle);
      for (const n of diskNotes) {
        await dbSaveNote(n);
      }
      setNotes(prev => {
        const map = new Map(prev.map(p => [p.id, p]));
        diskNotes.forEach(dn => map.set(dn.id, dn));
        return Array.from(map.values());
      });
      if (diskNotes.length > 0) {
        setSelectedNote(diskNotes[0]);
        setSidebarTab('explorer');
      }
    }
  }, []);

  // Re-attach content handlers for offline storage restoration
  const handleReuploadPdf = async (file: File, buffer: ArrayBuffer) => {
    if (!selectedBook) return;
    await saveBookContent(selectedBook.id, buffer);
    const blob = new Blob([buffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    setBookBlobUrl(url);
  };

  const handleReuploadEpub = async (file: File, buffer: ArrayBuffer) => {
    if (!selectedBook) return;
    await saveBookContent(selectedBook.id, buffer);
    const { parseEpub } = await import('@/lib/parsers/epubParser');
    const parsed = await parseEpub(buffer);
    setParsedEpub(parsed);
  };

  // Book Selection Handler (Guards against unfinished uploads)
  const handleSelectBook = useCallback((book: Book) => {
    if (book.isProcessing) {
      alert(`"${book.title}" is still uploading and processing (${book.uploadProgress || 0}%). Please wait until 100% complete before opening.`);
      return;
    }
    setSelectedBook(book);
    if (book.format === 'audio') {
      setActiveView('audio-transcripts');
      setAudioPlayback(prev => ({
        ...prev,
        book,
        currentTime: book.currentAudioTime || 0,
        duration: book.totalAudioDuration || 180
      }));
    } else {
      if (activeView === 'library' || activeView === 'audio-transcripts') {
        setActiveView('reader');
      }
    }
  }, [activeView]);

  // Toggle Zen Immersive Read-Only Mode (Content-First, No Split Screen)
  const toggleImmersiveReading = useCallback((enable?: boolean) => {
    setIsImmersiveReading(prev => {
      const nextState = typeof enable === 'boolean' ? enable : !prev;
      if (nextState) {
        // Enforce single read-only reader view (strictly NO split screen)
        setPrimaryHub('reader');
        if (activeView === 'split-reader-note') {
          setActiveView('reader');
        } else if (activeView !== 'reader' && activeView !== 'audio-transcripts') {
          if (!selectedBook && books.length > 0) {
            setSelectedBook(books[0]);
          }
          setActiveView('reader');
        }
        setIsLeftSidebarOpen(false);
        setIsRightSidebarOpen(false);

        // Web Fullscreen API invocation with safe fallback
        if (typeof document !== 'undefined' && document.documentElement && !document.fullscreenElement) {
          try {
            document.documentElement.requestFullscreen().catch(() => {});
          } catch {}
        }
      } else {
        if (typeof document !== 'undefined' && document.fullscreenElement) {
          try {
            document.exitFullscreen().catch(() => {});
          } catch {}
        }
      }
      return nextState;
    });
  }, [activeView, selectedBook, books]);

  // Synchronize browser Fullscreen change events
  useEffect(() => {
    const handleFullscreenChange = () => {
      if (typeof document !== 'undefined' && !document.fullscreenElement && isImmersiveReading) {
        setIsImmersiveReading(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [isImmersiveReading]);

  // Note Selection Handler
  const handleSelectNote = useCallback((note: VaultNote) => {
    setSelectedNote(note);
    if (activeView === 'library' || activeView === 'graph') {
      setActiveView('note-editor');
    }
  }, [activeView]);

  // Create New Note
  const handleCreateNote = useCallback(async () => {
    const newNote: VaultNote = {
      id: `Untitled ${notes.length + 1}.md`,
      title: `Untitled ${notes.length + 1}`,
      path: `Untitled ${notes.length + 1}.md`,
      content: `# Untitled ${notes.length + 1}\n\nStart writing with [[wikilinks]] and #tags...\n`,
      tags: [],
      links: [],
      backlinks: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    await dbSaveNote(newNote);
    if (dirHandle) {
      await writeMarkdownFileToDir(dirHandle, newNote.path, newNote.content);
    }
    setNotes(prev => [newNote, ...prev]);
    setSelectedNote(newNote);
    setActiveView('note-editor');
    setSidebarTab('explorer');
  }, [notes.length, dirHandle]);

  // Save Note Updates
  const handleSaveNote = useCallback(async (updated: VaultNote) => {
    await dbSaveNote(updated);
    if (dirHandle) {
      await writeMarkdownFileToDir(dirHandle, updated.path, updated.content);
    }
    setNotes(prev => prev.map(n => n.id === updated.id ? updated : n));
    if (selectedNote?.id === updated.id) {
      setSelectedNote(updated);
    }
  }, [dirHandle, selectedNote?.id]);

  // Delete Note
  const handleDeleteNote = useCallback(async (noteId: string) => {
    await dbDeleteNote(noteId);
    setNotes(prev => prev.filter(n => n.id !== noteId));
    if (selectedNote?.id === noteId) {
      setSelectedNote(notes.find(n => n.id !== noteId) || null);
    }
  }, [selectedNote?.id, notes]);

  // Delete Book
  const handleDeleteBook = useCallback(async (bookId: string) => {
    await dbDeleteBook(bookId);
    setBooks(prev => {
      const remaining = prev.filter(b => b.id !== bookId);
      return connectSeriesEpisodes(remaining);
    });
    if (selectedBook?.id === bookId) {
      setSelectedBook(books.find(b => b.id !== bookId) || null);
    }
  }, [selectedBook?.id, books]);

  // Save Book Metadata & Re-link Series
  const handleSaveBookMetadata = useCallback(async (updatedBook: Book) => {
    await saveBook(updatedBook);
    setBooks(prev => {
      const merged = prev.map(b => b.id === updatedBook.id ? updatedBook : b);
      return connectSeriesEpisodes(merged);
    });
    if (selectedBook?.id === updatedBook.id) {
      setSelectedBook(updatedBook);
    }
  }, [selectedBook?.id]);

  // Add Highlight
  const handleAddHighlight = useCallback(async (hl: Omit<BookHighlight, 'id' | 'createdAt'>) => {
    const newHighlight: BookHighlight = {
      ...hl,
      id: `hl-${Date.now()}`,
      createdAt: Date.now()
    };
    await dbSaveHighlight(newHighlight);
    setHighlights(prev => [...prev, newHighlight]);
    setAllHighlights(prev => [...prev, newHighlight]);
  }, []);

  // Atelier Writing Studio: Save rated draft to Vault + IDB + Local Disk + Unified Habit Log
  const handleSaveWritingDraft = useCallback(async ({
    entry,
    updatedProfile,
    vaultNote,
    durationMinutes
  }: {
    entry: WritingEntry;
    updatedProfile: WritingProfile;
    vaultNote: VaultNote;
    durationMinutes: number;
  }) => {
    await dbSaveWritingEntry(entry);
    await dbSaveWritingProfile(updatedProfile);
    await dbSaveNote(vaultNote);
    if (dirHandle) {
      await writeMarkdownFileToDir(dirHandle, vaultNote.path, vaultNote.content);
    }

    setWritingEntries(prev => [entry, ...prev.filter(e => e.id !== entry.id)]);
    setWritingProfile(updatedProfile);
    setNotes(prev => [vaultNote, ...prev.filter(n => n.id !== vaultNote.id)]);
    setSelectedNote(vaultNote);

    await logWritingSession(
      durationMinutes,
      entry.analysis.metrics.wordCount,
      entry.xpEarned,
      entry.title,
      entry.dateKey
    );
    const updatedHabits = await getHabitLogs();
    setHabitLogs(updatedHabits);
  }, [dirHandle]);

  const handleToggleStarEntry = useCallback(async (entryId: string) => {
    const updated = writingEntries.map(e =>
      e.id === entryId ? { ...e, starred: !e.starred } : e
    );
    setWritingEntries(updated);
    await dbSaveWritingEntries(updated);
  }, [writingEntries]);

  // Save Spoken/Text Quote to Note
  const handleSaveQuoteToNote = useCallback(async (quote: string, locationRef: string | number) => {
    const locationString = typeof locationRef === 'number' 
      ? (selectedBook?.format === 'audio' ? `#t=${locationRef}` : `#page=${locationRef}`)
      : `#${locationRef}`;

    const quoteBlock = `\n> "${quote}"\n— [[${selectedBook?.title || 'Book'}${locationString}]]\n\n`;

    if (selectedNote) {
      const updated = {
        ...selectedNote,
        content: selectedNote.content + quoteBlock,
        links: Array.from(new Set([...selectedNote.links, selectedBook?.title || 'Book'])),
        updatedAt: Date.now()
      };
      await handleSaveNote(updated);
    } else {
      const newNote: VaultNote = {
        id: `Quotes from ${selectedBook?.title || 'Reading'}.md`,
        title: `Quotes from ${selectedBook?.title || 'Reading'}`,
        path: `Quotes from ${selectedBook?.title || 'Reading'}.md`,
        content: `# Quotes from ${selectedBook?.title || 'Reading'}\n${quoteBlock}`,
        tags: ['quotes', 'literature'],
        links: [selectedBook?.title || 'Book'],
        backlinks: [],
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await handleSaveNote(newNote);
      setSelectedNote(newNote);
    }
    setIsRightSidebarOpen(true);
  }, [selectedBook, selectedNote, handleSaveNote]);

  // Update Book Progress & Habit minutes
  const handleUpdateBookProgress = useCallback(async (progress: number, pageOrTime?: number) => {
    if (!selectedBook) return;
    const updated: Book = {
      ...selectedBook,
      progress,
      lastReadAt: Date.now(),
      currentPage: selectedBook.format === 'pdf' || selectedBook.format === 'cbz' ? pageOrTime : selectedBook.currentPage,
      currentAudioTime: selectedBook.format === 'audio' ? pageOrTime : selectedBook.currentAudioTime
    };
    await saveBook(updated);
    setBooks(prev => prev.map(b => b.id === updated.id ? updated : b));

    // Log progress towards habit meter
    await logReadingSession(1, 1, selectedBook.title);
    const logs = await getHabitLogs();
    setHabitLogs(logs);
  }, [selectedBook]);

  // Export Vault to ZIP (lazy-loads JSZip on demand)
  const handleExportVaultZip = useCallback(async () => {
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    for (const note of notes) {
      zip.file(note.path || `${note.title}.md`, note.content);
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Obsidian-Vault-Backup-${getLocalTodayIso()}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  }, [notes]);

  // Generate Daily Reading Note from Habit Meter
  const handleGenerateDailyReadingNote = useCallback(async () => {
    const markdownContent = generateDailyReadingMarkdownNote(habitStats, habitGoal);
    const todayKey = getLocalTodayIso();
    const dailyNote: VaultNote = {
      id: `Daily Reading Log - ${todayKey}.md`,
      title: `Daily Reading Log - ${todayKey}`,
      path: `Daily Reading Log - ${todayKey}.md`,
      content: markdownContent,
      tags: ['reading-log', 'habits', 'daily-notes'],
      links: ['Knowledge Graph', 'Habit Meter'],
      backlinks: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    await handleSaveNote(dailyNote);
    setSelectedNote(dailyNote);
    setActiveView('note-editor');
  }, [habitStats, habitGoal, handleSaveNote]);

  // Turso Encrypted Push Sync (lazy-loads @libsql/client/web on demand)
  const handleSyncTurso = useCallback(async (url: string, token: string, passphrase: string) => {
    try {
      const {
        getTursoClient,
        initTursoSchema,
        syncNotesToTurso,
        syncBooksToTurso,
        syncHabitsToTurso,
        syncWritingStateToTurso
      } = await import('@/lib/turso/tursoClient');
      const client = getTursoClient(url, token);
      await initTursoSchema(client);
      const noteCount = await syncNotesToTurso(client, notes, passphrase);
      const bookCount = await syncBooksToTurso(client, books, passphrase);
      const habitCount = await syncHabitsToTurso(client, Object.values(habitLogs), passphrase);
      await syncWritingStateToTurso(client, { entries: writingEntries, profile: writingProfile }, passphrase);

      setIsTursoConnected(true);
      return {
        success: true,
        message: `Successfully encrypted and pushed ${noteCount} notes, ${bookCount} books, ${habitCount} habit logs, and ${writingEntries.length} Atelier writing drafts to Turso!`
      };
    } catch (err: any) {
      console.error('Turso sync error:', err);
      return { success: false, message: `Turso sync error: ${err.message || 'Check database URL and token'}` };
    }
  }, [notes, books, habitLogs, writingEntries, writingProfile]);

  // Turso Encrypted Pull Sync (lazy-loads @libsql/client/web on demand)
  const handlePullTurso = useCallback(async (url: string, token: string, passphrase: string) => {
    try {
      const {
        getTursoClient,
        initTursoSchema,
        fetchNotesFromTurso,
        fetchBooksFromTurso,
        fetchHabitsFromTurso,
        fetchWritingStateFromTurso
      } = await import('@/lib/turso/tursoClient');
      const client = getTursoClient(url, token);
      await initTursoSchema(client);
      const pulledNotes = await fetchNotesFromTurso(client, passphrase);
      const pulledBooks = await fetchBooksFromTurso(client, passphrase);
      const pulledHabits = await fetchHabitsFromTurso(client, passphrase);
      const pulledWriting = await fetchWritingStateFromTurso(client, passphrase);

      for (const n of pulledNotes) await dbSaveNote(n);
      for (const b of pulledBooks) await saveBook(b);

      setNotes(pulledNotes);
      setBooks(pulledBooks);

      const habitMap: Record<string, HabitDayLog> = {};
      for (const h of pulledHabits) habitMap[h.date] = h;
      setHabitLogs(habitMap);

      if (pulledWriting) {
        await dbSaveWritingEntries(pulledWriting.entries);
        await dbSaveWritingProfile(pulledWriting.profile);
        setWritingEntries(pulledWriting.entries);
        setWritingProfile(pulledWriting.profile);
      }

      setIsTursoConnected(true);
      return {
        success: true,
        message: `Decrypted ${pulledNotes.length} notes, ${pulledBooks.length} books, ${pulledHabits.length} habit logs, and ${pulledWriting?.entries.length || 0} Atelier drafts from Turso.`
      };
    } catch (err: any) {
      console.error('Turso pull error:', err);
      return { success: false, message: `Turso pull error: ${err.message || 'Incorrect passphrase or database credentials'}` };
    }
  }, []);

  // Spaced Repetition (SM-2) Handlers
  const handleReviewCard = useCallback(async (cardId: string, grade: FlashcardGrade) => {
    const card = cards.find(c => c.id === cardId);
    if (!card) return;

    const updated = calculateNextReview(card, grade);
    const newCards = cards.map(c => c.id === cardId ? updated : c);
    setCards(newCards);
    await dbSaveFlashcards(newCards);

    // Reviewing flashcards logs active habit study time (1 min per card review)
    await logReadingSession(1, 0, `Flashcards: ${card.bookTitle || 'General'}`);
    const updatedHabits = await getHabitLogs();
    setHabitLogs(updatedHabits);
  }, [cards]);

  const handleCreateSampleCards = useCallback(async () => {
    const generated: Flashcard[] = highlights.map(h => {
      const book = books.find(b => b.id === h.bookId);
      return createFlashcardFromHighlight(h.text, book?.title || 'Unknown Book', `Highlight from ${book?.title || 'Book'}`);
    });

    if (generated.length === 0) {
      generated.push(
        createFlashcardFromHighlight(
          "Habits are the compound interest of self-improvement.",
          "Atomic Habits",
          "Chapter 1: The Fundamentals"
        ),
        createFlashcardFromHighlight(
          "Attention residue is the cost of rapid context switching.",
          "Deep Work",
          "Rule 1: Work Deeply"
        )
      );
    }

    const merged = [...cards, ...generated];
    setCards(merged);
    await dbSaveFlashcards(merged);
  }, [highlights, books, cards]);

  // Headway Daily Inspiration Handlers
  const handleAddInspirationToDeck = useCallback(async (inspiration: HeadwayInspiration) => {
    const todayStr = new Date().toISOString().split('T')[0];
    const newCard: Flashcard = {
      id: `card-insp-${Date.now()}`,
      bookTitle: inspiration.bookTitle,
      sourceQuote: inspiration.quote,
      citation: `${inspiration.author} • ${inspiration.category}`,
      front: `[${inspiration.bookTitle}] ${inspiration.headline}`,
      back: `${inspiration.insight}\n\nActionable Step: ${inspiration.actionableStep}`,
      repetitions: 0,
      interval: 1,
      easeFactor: 2.5,
      nextReviewDate: todayStr,
      createdAt: Date.now(),
      tags: [inspiration.category.toLowerCase(), 'headway', 'wisdom']
    };

    const newCards = [...cards, newCard];
    setCards(newCards);
    await dbSaveFlashcard(newCard);
  }, [cards]);

  // Live Speech Recognition Transcript Append Handler
  const handleAppendTranscriptCue = useCallback(async (cue: TranscriptCue) => {
    if (!selectedBook) return;
    const currentTranscript = transcripts[selectedBook.id] || {
      bookId: selectedBook.id,
      cues: []
    };
    const updated: AudiobookTranscript = {
      ...currentTranscript,
      cues: [...currentTranscript.cues, cue]
    };
    await dbSaveTranscript(updated);
    setTranscripts(prev => ({ ...prev, [selectedBook.id]: updated }));
  }, [selectedBook, transcripts]);

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isImmersiveReading) {
        e.preventDefault();
        toggleImmersiveReading(false);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        toggleImmersiveReading();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsSpotlightOpen(prev => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setIsCommandPaletteOpen(prev => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen(prev => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setPrimaryHub('vault');
        setActiveView('graph');
      } else if ((e.ctrlKey || e.metaKey) && e.key === '1') {
        e.preventDefault();
        setPrimaryHub('reader');
        setActiveView('library');
      } else if ((e.ctrlKey || e.metaKey) && e.key === '2') {
        e.preventDefault();
        setPrimaryHub('vault');
        setActiveView('note-editor');
      } else if ((e.ctrlKey || e.metaKey) && e.key === '3') {
        e.preventDefault();
        setPrimaryHub('growth');
        setActiveView('habits');
      } else if ((e.ctrlKey || e.metaKey) && e.key === '4') {
        e.preventDefault();
        setPrimaryHub('writing');
        setActiveView('writing-studio');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleCreateNote();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleCreateNote, isImmersiveReading, toggleImmersiveReading]);

  // Build Graph Data
  const graphData = useMemo(() => buildGraphData(books, notes), [books, notes]);

  if (!isLoaded) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#16161a] text-purple-400 font-mono text-sm">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-purple-500 border-t-transparent animate-spin" />
          <span>Loading Obsidian Vault...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[var(--bg-primary)] overflow-hidden">
      {/* Primary Workspace Row */}
      <div className="flex-1 flex overflow-hidden">
        {/* Obsidian Left Ribbon Bar */}
        {!isImmersiveReading && (
          <RibbonBar
            primaryHub={primaryHub}
            setPrimaryHub={setPrimaryHub}
            activeView={activeView}
            setActiveView={setActiveView}
            writingLevel={writingProfile.level}
            onOpenSpotlightSearch={() => setIsSpotlightOpen(true)}
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            onOpenImportModal={() => setIsImportModalOpen(true)}
            onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
            onStartTour={() => setIsTourOpen(true)}
            onLoadDemoData={handleLoadDemoData}
            hasBooksOrNotes={books.length > 0 || notes.length > 0 || writingEntries.length > 0}
            onClearSlate={() => setIsClearSlateModalOpen(true)}
            onOpenDeviceSync={() => setIsDeviceSyncModalOpen(true)}
            onOpenAskBook={() => {
              if (!selectedBook && books.length > 0) {
                setSelectedBook(books[0]);
              }
              setIsAskBookOpen(true);
            }}
          />
        )}

        {/* Left Collapsible Sidebar */}
        {!isImmersiveReading && isLeftSidebarOpen && (
          <LeftSidebar
            books={books}
            notes={notes}
            selectedBookId={selectedBook?.id || null}
            selectedNoteId={selectedNote?.id || null}
            onSelectBook={handleSelectBook}
            onSelectNote={handleSelectNote}
            onCreateNote={handleCreateNote}
            onDeleteNote={handleDeleteNote}
            onDeleteBook={handleDeleteBook}
            onConnectLocalFolder={handleConnectLocalFolder}
            hasFsaConnected={!!dirHandle}
            activeTab={sidebarTab}
            setActiveTab={setSidebarTab}
            onOpenImportModal={() => setIsImportModalOpen(true)}
          />
        )}

        {/* Central Panes */}
        <main className="flex-1 flex flex-col h-full bg-[var(--surface-pane)] overflow-hidden relative">
          {/* Top Bar for Hub Sub-Views & Sidebar Toggles */}
          {!isImmersiveReading && (
            <div className="h-9 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] flex items-center justify-between px-3 text-xs select-none z-10 shrink-0">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsLeftSidebarOpen(!isLeftSidebarOpen)}
                className="p-1 rounded text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]"
                title={isLeftSidebarOpen ? "Collapse Left Sidebar" : "Expand Left Sidebar"}
              >
                {isLeftSidebarOpen ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />}
              </button>

              <div className="w-px h-3.5 bg-[var(--border-subtle)]" />

              {/* Segmented Pill Switcher for Active Hub */}
              <div className="flex items-center bg-[var(--bg-primary)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
                {/* 1. READER HUB SUB-VIEWS */}
                {primaryHub === 'reader' && (
                  <>
                    <button
                      onClick={() => setActiveView('library')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                        activeView === 'library'
                          ? 'bg-[var(--accent)] text-white shadow-sm'
                          : 'text-[var(--text-muted)] hover:text-white'
                      }`}
                    >
                      <BookOpen className="w-3 h-3" />
                      <span>Library</span>
                    </button>

                    <button
                      onClick={() => {
                        if (selectedBook) {
                          if (selectedBook.format === 'audio') setActiveView('audio-transcripts');
                          else setActiveView('reader');
                        } else {
                          setActiveView('library');
                        }
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                        activeView === 'reader'
                          ? 'bg-[var(--accent)] text-white shadow-sm'
                          : 'text-[var(--text-muted)] hover:text-white'
                      }`}
                    >
                      <span>{selectedBook ? selectedBook.title : 'Reader'}</span>
                    </button>

                    <button
                      onClick={() => setActiveView('split-reader-note')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                        activeView === 'split-reader-note'
                          ? 'bg-[var(--accent)] text-white shadow-sm'
                          : 'text-[var(--text-muted)] hover:text-white'
                      }`}
                    >
                      <Columns className="w-3 h-3" />
                      <span>Split View</span>
                    </button>

                    <button
                      onClick={() => setActiveView('audio-transcripts')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                        activeView === 'audio-transcripts'
                          ? 'bg-amber-600 text-white shadow-sm'
                          : 'text-[var(--text-muted)] hover:text-amber-400'
                      }`}
                    >
                      <Headphones className="w-3 h-3" />
                      <span>Audiobook & Transcripts</span>
                    </button>

                    <button
                      onClick={() => {
                        if (selectedBook) {
                          setDrawerBook(selectedBook);
                          setIsDetailsDrawerOpen(true);
                        }
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 text-amber-300 hover:text-amber-200 bg-amber-950/40 hover:bg-amber-900/40 border border-amber-800/40 shadow-sm"
                      title="View Synopsis, Executive Takeaways & Flashcards"
                    >
                      <Sparkles className="w-3 h-3 text-amber-400" />
                      <span>Takeaways & Details</span>
                    </button>
                  </>
                )}

                {/* 2. VAULT HUB SUB-VIEWS */}
                {primaryHub === 'vault' && (
                  <>
                    <button
                      onClick={() => setActiveView('note-editor')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                        activeView === 'note-editor'
                          ? 'bg-purple-600 text-white shadow-sm'
                          : 'text-[var(--text-muted)] hover:text-white'
                      }`}
                    >
                      <FileText className="w-3 h-3" />
                      <span>{selectedNote ? selectedNote.title : 'Markdown Notes'}</span>
                    </button>

                    <button
                      onClick={() => setActiveView('graph')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                        activeView === 'graph'
                          ? 'bg-purple-600 text-white shadow-sm'
                          : 'text-[var(--text-muted)] hover:text-white'
                      }`}
                    >
                      <Share2 className="w-3 h-3" />
                      <span>Knowledge Graph</span>
                    </button>
                  </>
                )}

                {/* 3. WRITING STUDIO HUB SUB-VIEWS */}
                {primaryHub === 'writing' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveView('writing-studio')}
                      className="px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 bg-gradient-to-r from-amber-600 to-rose-600 text-white shadow-sm"
                    >
                      <Feather className="w-3 h-3" />
                      <span>Atelier Studio • Lv.{writingProfile.level} {writingProfile.rankTitle}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveView('graph')}
                      className="px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 text-[var(--text-muted)] hover:text-purple-300"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>Knowledge Graph</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveView('habits')}
                      className="px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 text-[var(--text-muted)] hover:text-amber-300"
                    >
                      <Flame className="w-3 h-3" />
                      <span>Unified Heatmap</span>
                    </button>
                  </>
                )}

                {/* 4. GROWTH HUB SUB-VIEWS */}
                {primaryHub === 'growth' && (
                  <>
                    <button
                      onClick={() => setActiveView('habits')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                        activeView === 'habits'
                          ? 'bg-amber-600 text-white shadow-sm'
                          : 'text-[var(--text-muted)] hover:text-amber-400'
                      }`}
                    >
                      <Flame className="w-3 h-3" />
                      <span>Habit Meter & Streaks</span>
                    </button>

                    <button
                      onClick={() => setActiveView('flashcards')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                        activeView === 'flashcards'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-[var(--text-muted)] hover:text-indigo-400'
                      }`}
                    >
                      <Brain className="w-3 h-3" />
                      <span>SM-2 Flashcards</span>
                    </button>

                    <button
                      onClick={() => setActiveView('inspirations')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                        activeView === 'inspirations'
                          ? 'bg-amber-500 text-white shadow-sm'
                          : 'text-[var(--text-muted)] hover:text-amber-300'
                      }`}
                    >
                      <Lightbulb className="w-3 h-3" />
                      <span>Headway Wisdom</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsImportModalOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--accent)] hover:opacity-90 text-white shadow-sm transition-all"
                title="Upload Content: EPUB, PDF, Audiobook, Comics, or Markdown notes"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Content</span>
              </button>

              <button
                onClick={() => setIsDeviceSyncModalOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-cyan-950/40 hover:bg-cyan-900/50 border border-cyan-800/40 text-cyan-300 transition-all shadow-sm"
                title="Cross-Device Vault Sync: Pair with Code & Access Books on Other Devices"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Device Sync</span>
              </button>

              <button
                onClick={() => toggleImmersiveReading(true)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium text-emerald-400 hover:text-emerald-300 bg-emerald-950/40 hover:bg-emerald-900/40 border border-emerald-800/40 transition-all shadow-sm"
                title="Enter Read-Only Zen Mode (Distraction-Free, No Split Screen)"
              >
                <Maximize2 className="w-3 h-3" />
                <span className="hidden md:inline font-sans">Zen Read-Only</span>
              </button>

              <button
                onClick={() => setIsSpotlightOpen(true)}
                className="flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] text-[var(--text-muted)] hover:text-purple-300 hover:bg-[var(--bg-tertiary)] border border-transparent hover:border-[var(--border-subtle)] transition-all"
                title="Global Spotlight Search (Ctrl+Shift+F)"
              >
                <Search className="w-3 h-3" />
                <span className="hidden sm:inline font-mono text-[10px]">Spotlight</span>
              </button>

              {(books.length > 0 || notes.length > 0) && (
                <button
                  onClick={() => setIsClearSlateModalOpen(true)}
                  className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-[var(--text-faint)] hover:text-rose-400 hover:bg-rose-950/30 transition-all"
                  title="Clear Slate: Reset to empty vault so you can add your content"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Clear Slate</span>
                </button>
              )}

              <button
                onClick={() => setIsRightSidebarOpen(!isRightSidebarOpen)}
                className={`p-1 rounded transition-colors ${
                  isRightSidebarOpen 
                    ? 'text-purple-400 bg-purple-950/30' 
                    : 'text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
                }`}
                title={isRightSidebarOpen ? "Collapse Context Sidebar" : "Expand Backlinks & Highlights"}
              >
                {isRightSidebarOpen ? <PanelRightClose className="w-3.5 h-3.5" /> : <PanelRightOpen className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
          )}

          {/* Floating Zen Read-Only Controls (Active during immersive reading) */}
          {isImmersiveReading && (
            <div className="fixed top-4 right-6 z-50 flex items-center gap-2 bg-[var(--bg-secondary)]/90 backdrop-blur-md border border-[var(--border-subtle)] px-3 py-1.5 rounded-full shadow-2xl opacity-40 hover:opacity-100 transition-all duration-300 group">
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] group-hover:text-[var(--text-normal)]">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="font-semibold text-[11px] uppercase tracking-wider text-emerald-400">Zen Read-Only</span>
                {selectedBook && (
                  <span className="hidden sm:inline text-xs text-[var(--text-faint)] border-l border-[var(--border-subtle)] pl-2 max-w-[200px] truncate">
                    {selectedBook.title}
                  </span>
                )}
              </div>
              <div className="w-px h-3.5 bg-[var(--border-subtle)] mx-0.5" />
              <button
                onClick={() => toggleImmersiveReading(false)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors shadow-sm"
                title="Exit Read-Only Mode (Esc)"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline font-sans">Exit (Esc)</span>
              </button>
            </div>
          )}

          {/* VIEW RENDERER */}
          <div className="flex-1 overflow-hidden relative">
            {/* 1. LIBRARY VIEW */}
            {activeView === 'library' && (
              <div className="h-full overflow-y-auto p-8">
                {books.length === 0 && notes.length === 0 ? (
                  <div className="max-w-2xl mx-auto py-12 text-center space-y-6">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-900 mx-auto flex items-center justify-center shadow-xl shadow-purple-950/50">
                      <Upload className="w-8 h-8 text-white" />
                    </div>

                    <div>
                      <span className="text-[10px] font-mono uppercase tracking-widest text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800/40">
                        Clean Slate Ready
                      </span>
                      <h1 className="text-2xl font-bold text-[var(--text-normal)] mt-2">
                        Add Your Reading Content
                      </h1>
                      <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto mt-2 leading-relaxed">
                        Your vault is completely fresh. Upload your books and notes to start reading, highlighting, and tracking reading streaks offline with zero-knowledge encryption.
                      </p>
                    </div>

                    {/* Supported Format Badges */}
                    <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-mono text-[var(--text-muted)] max-w-md mx-auto">
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-emerald-400">EPUB</span>
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-rose-400">PDF</span>
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-amber-400">MP3 / Audio</span>
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-cyan-400">CBZ / Manga</span>
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-purple-400">Markdown (.md)</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-xl mx-auto pt-2">
                      <button
                        onClick={() => setIsImportModalOpen(true)}
                        className="p-4 rounded-xl bg-[var(--accent)] hover:opacity-95 border border-purple-400/50 text-left transition-all group shadow-lg shadow-purple-950/50"
                      >
                        <Upload className="w-5 h-5 text-white mb-2 group-hover:scale-110 transition-transform" />
                        <div className="font-semibold text-xs text-white">Upload Content</div>
                        <div className="text-[11px] text-purple-200 mt-1">EPUB, PDF, MP3, CBZ, MD</div>
                      </button>

                      <button
                        onClick={() => setIsDeviceSyncModalOpen(true)}
                        className="p-4 rounded-xl bg-cyan-950/40 hover:bg-cyan-900/40 border border-cyan-800/50 text-left transition-all group shadow-sm"
                      >
                        <Smartphone className="w-5 h-5 text-cyan-400 mb-2 group-hover:scale-110 transition-transform" />
                        <div className="font-semibold text-xs text-cyan-200">Pair with Code</div>
                        <div className="text-[11px] text-cyan-400/80 mt-1">Get books from another device</div>
                      </button>

                      <button
                        onClick={handleConnectLocalFolder}
                        className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-focus)] text-left transition-all group"
                      >
                        <FolderOpen className="w-5 h-5 text-sky-400 mb-2 group-hover:scale-110 transition-transform" />
                        <div className="font-semibold text-xs text-white">Link Local Folder</div>
                        <div className="text-[11px] text-[var(--text-faint)] mt-1">Connect disk folder</div>
                      </button>
                    </div>

                    <div className="pt-2 flex flex-wrap items-center justify-center gap-4">
                      <button
                        type="button"
                        onClick={() => {
                          setPrimaryHub('writing');
                          setActiveView('writing-studio');
                        }}
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-rose-600 hover:opacity-95 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md"
                      >
                        <Feather className="w-3.5 h-3.5" />
                        <span>Open Atelier Writing Studio (Quests &amp; Rater)</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleLoadDemoData}
                        className="text-xs text-[var(--text-faint)] hover:text-purple-300 underline transition-colors"
                      >
                        Want to test features first? Load interactive demo examples.
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6 max-w-6xl mx-auto">
                    <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
                      <div>
                        <h1 className="text-xl font-bold text-[var(--text-normal)]">Your Reading Vault</h1>
                        <p className="text-xs text-[var(--text-muted)] mt-0.5">
                          {books.length} Books & Media • {notes.length} Obsidian Notes • 🔥 {habitStats.currentStreak} Day Streak
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setIsImportModalOpen(true)}
                          className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload Content</span>
                        </button>

                        <button
                          onClick={() => setIsClearSlateModalOpen(true)}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-faint)] hover:text-rose-400 hover:border-rose-800/40 text-xs font-medium flex items-center gap-1.5 transition-all"
                          title="Clear slate so you can start completely fresh"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Clear Slate</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPrimaryHub('writing');
                            setActiveView('writing-studio');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-rose-600 hover:opacity-95 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all"
                        >
                          <Feather className="w-3.5 h-3.5" />
                          <span>Writing Studio (Lv.{writingProfile.level})</span>
                        </button>

                        <button
                          onClick={() => setActiveView('habits')}
                          className="px-3 py-1.5 rounded-lg bg-amber-950/40 border border-amber-800/40 text-amber-300 text-xs font-medium flex items-center gap-1.5 hover:bg-amber-900/40"
                        >
                          <Flame className="w-3.5 h-3.5 text-amber-400" />
                          <span>Habit Meter ({habitStats.todayMinutes}m)</span>
                        </button>
                      </div>
                    </div>

                    {/* Format & Series Filter Bar */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
                      {[
                        { id: 'all', label: 'All Items', count: books.length },
                        { id: 'series', label: '⚡ Series & Episodes', count: books.filter(b => !!b.seriesTitle).length },
                        { id: 'epub', label: 'EPUB', count: books.filter(b => b.format === 'epub').length },
                        { id: 'pdf', label: 'PDF', count: books.filter(b => b.format === 'pdf').length },
                        { id: 'audio', label: 'Audio', count: books.filter(b => b.format === 'audio').length },
                        { id: 'cbz', label: 'Comics (CBZ)', count: books.filter(b => b.format === 'cbz').length }
                      ].map(tab => (
                        <button
                          key={tab.id}
                          onClick={() => setLibraryFilter(tab.id as any)}
                          className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 shrink-0 ${
                            libraryFilter === tab.id
                              ? 'bg-[var(--accent)] text-white shadow-sm'
                              : 'bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-white'
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${libraryFilter === tab.id ? 'bg-white/20' : 'bg-[var(--bg-tertiary)]'}`}>
                            {tab.count}
                          </span>
                        </button>
                      ))}
                    </div>

                    {/* Book Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                      {books
                        .filter(book => {
                          if (libraryFilter === 'all') return true;
                          if (libraryFilter === 'series') return !!book.seriesTitle;
                          return book.format === libraryFilter;
                        })
                        .map((book, index) => (
                          <div
                            key={book.id}
                            onClick={() => !book.isProcessing && handleSelectBook(book)}
                            className={`p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] transition-all flex flex-col justify-between group relative ${
                              index >= 8 ? 'mwg-deferred-book-card' : ''
                            } ${
                              book.isProcessing 
                                ? 'cursor-not-allowed opacity-80 border-purple-500/50' 
                                : 'hover:border-[var(--accent)] hover:shadow-xl cursor-pointer'
                            }`}
                          >
                            {book.isProcessing && (
                              <div className="absolute inset-0 bg-black/80 backdrop-blur-[2px] rounded-xl flex flex-col items-center justify-center p-4 z-20 text-center animate-in fade-in">
                                <div className="w-8 h-8 rounded-full border-2 border-purple-500 border-t-transparent animate-spin mb-2" />
                                <span className="font-semibold text-xs text-white">Uploading & Processing</span>
                                <span className="font-mono text-sm text-purple-300 font-bold mt-0.5">{book.uploadProgress || 0}%</span>
                                <div className="w-full max-w-[130px] mt-2">
                                  <progress
                                    value={book.uploadProgress || 0}
                                    max={100}
                                    className="w-full h-1.5 rounded-full overflow-hidden bg-zinc-800 text-purple-500 accent-purple-500"
                                  />
                                </div>
                                <span className="text-[10px] text-amber-300 mt-1 font-mono">Locked until 100%</span>
                              </div>
                            )}
                            <div>
                              <div className="flex items-center justify-between mb-2.5">
                                <div className="flex items-center gap-1.5">
                                  <BookFormatBadge format={book.format} />
                                  {book.publishYear && (
                                    <span className="text-[10px] font-mono text-[var(--text-faint)]">
                                      {book.publishYear}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1">
                                  <span className="text-[11px] font-mono text-[var(--accent)]">
                                    {Math.round((book.progress || 0) * 100)}%
                                  </span>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setDrawerBook(book);
                                      setIsDetailsDrawerOpen(true);
                                    }}
                                    className="p-1 rounded text-amber-400/90 hover:text-amber-300 hover:bg-amber-950/40 transition-colors ml-1"
                                    title="View Synopsis & Executive Takeaways"
                                  >
                                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setMetadataTargetBook(book);
                                      setIsMetadataModalOpen(true);
                                    }}
                                    className="p-1 rounded text-[var(--text-faint)] hover:text-purple-300 hover:bg-purple-950/40 transition-colors"
                                    title="Edit Metadata & Cover Artwork"
                                  >
                                    <Palette className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Cover Artwork (Modern Web Guidance: lazy loading + fetchpriority + fallback) */}
                              <BookCoverImage book={book} index={index} />

                              {/* Multi-Episode / Series Badge */}
                              {book.seriesTitle && (
                                <div className="mb-1.5 flex items-center justify-between">
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-950/70 text-amber-300 border border-amber-800/50 truncate max-w-[85%]">
                                    ⚡ {book.seriesTitle} {book.episodeNumber ? `• Ep ${book.episodeNumber}${book.totalEpisodes ? `/${book.totalEpisodes}` : ''}` : ''}
                                  </span>
                                  {book.nextEpisodeId && (
                                    <span className="text-[11px] text-amber-400 font-mono font-bold" title="Has next episode">→</span>
                                  )}
                                </div>
                              )}

                              <h3 className="font-semibold text-sm text-[var(--text-normal)] line-clamp-1 group-hover:text-[var(--accent)] transition-colors">
                                {book.title}
                              </h3>
                              <p className="text-xs text-[var(--text-faint)] mt-0.5 line-clamp-1">
                                {book.author}
                              </p>
                            </div>

                            <div className="mt-4 pt-3 border-t border-[var(--border-subtle)]">
                              <div className="w-full bg-[var(--bg-primary)] h-1 rounded-full overflow-hidden">
                                <div 
                                  className="bg-[var(--accent)] h-full"
                                  style={{ width: `${Math.round((book.progress || 0) * 100)}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 2. FULLSCREEN READER VIEW */}
            {activeView === 'reader' && selectedBook && (
              <div className="h-full flex flex-col overflow-hidden">
                {/* Connected Series Episodes Bar if part of a multi-episode collection */}
                {selectedBook.seriesTitle && (
                  <div className="h-8 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] px-4 flex items-center justify-between text-xs select-none shrink-0 z-10">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-950/60 text-amber-300 border border-amber-800/40 font-semibold shrink-0">
                        SERIES
                      </span>
                      <span className="font-semibold text-[var(--text-normal)] truncate">
                        {selectedBook.seriesTitle}
                      </span>
                      {selectedBook.episodeNumber && (
                        <span className="text-[var(--text-faint)] shrink-0">
                          • Episode {selectedBook.episodeNumber}{selectedBook.totalEpisodes ? ` of ${selectedBook.totalEpisodes}` : ''}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {selectedBook.prevEpisodeId && (
                        <button
                          onClick={() => {
                            const prevEp = books.find(b => b.id === selectedBook.prevEpisodeId);
                            if (prevEp) handleSelectBook(prevEp);
                          }}
                          className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-[var(--bg-tertiary)] hover:bg-[var(--accent)] hover:text-white text-[var(--text-muted)] text-[11px] transition-colors"
                          title="Switch to previous episode"
                        >
                          <span>← Prev Ep</span>
                        </button>
                      )}

                      {selectedBook.nextEpisodeId && (
                        <button
                          onClick={() => {
                            const nextEp = books.find(b => b.id === selectedBook.nextEpisodeId);
                            if (nextEp) handleSelectBook(nextEp);
                          }}
                          className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-medium text-[11px] transition-colors shadow-sm"
                          title="Switch to next episode"
                        >
                          <span>Next Ep →</span>
                        </button>
                      )}

                      <button
                        onClick={() => {
                          setMetadataTargetBook(selectedBook);
                          setIsMetadataModalOpen(true);
                        }}
                        className="p-1 rounded text-[var(--text-faint)] hover:text-purple-300 hover:bg-purple-950/40 text-[11px] transition-colors ml-1"
                        title="Enrich Metadata & Cover Artwork"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => {
                          setAskBookSelectedText('');
                          setIsAskBookOpen(true);
                        }}
                        className="flex items-center gap-1 px-2 py-0.5 rounded bg-purple-950/70 border border-purple-700/50 text-purple-300 hover:text-white hover:bg-purple-900/60 text-[11px] font-medium transition-colors ml-1"
                        title="Ask this Book (AI Assistant)"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                        <span className="hidden sm:inline">Ask AI</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex-1 overflow-hidden">
                  <ActiveReader
                    book={selectedBook}
                    allBooks={books}
                    parsedEpub={parsedEpub}
                    bookBlobUrl={bookBlobUrl}
                    highlights={highlights}
                    transcripts={transcripts}
                    isImmersiveMode={isImmersiveReading}
                    onToggleImmersiveMode={() => toggleImmersiveReading()}
                    onAddHighlight={handleAddHighlight}
                    onSaveQuoteToNote={handleSaveQuoteToNote}
                    onUpdateProgress={handleUpdateBookProgress}
                    onReuploadPdf={handleReuploadPdf}
                    onReuploadEpub={handleReuploadEpub}
                    onSelectBook={handleSelectBook}
                    onAudioPlaybackUpdate={(time, dur) => {
                      setAudioPlayback(prev => ({ ...prev, currentTime: time, duration: dur }));
                    }}
                    onAppendTranscriptCue={handleAppendTranscriptCue}
                    isWhispersyncActive={isWhispersyncActive}
                    onToggleWhispersync={() => setIsWhispersyncActive(prev => !prev)}
                    whispersyncTime={audioPlayback.currentTime}
                    onOpenAskAi={(txt) => {
                      setAskBookSelectedText(txt || '');
                      setIsAskBookOpen(true);
                    }}
                  />
                </div>
              </div>
            )}

            {/* 3. SPLIT WORKSPACE VIEW */}
            {activeView === 'split-reader-note' && (
              <div className="h-full flex overflow-hidden">
                <div className="w-1/2 h-full border-r border-[var(--border-subtle)]">
                  {selectedBook ? (
                    <ActiveReader
                      book={selectedBook}
                      allBooks={books}
                      parsedEpub={parsedEpub}
                      bookBlobUrl={bookBlobUrl}
                      highlights={highlights}
                      transcripts={transcripts}
                      onAddHighlight={handleAddHighlight}
                      onSaveQuoteToNote={handleSaveQuoteToNote}
                      onUpdateProgress={handleUpdateBookProgress}
                      onReuploadPdf={handleReuploadPdf}
                      onReuploadEpub={handleReuploadEpub}
                      onSelectBook={handleSelectBook}
                      onAudioPlaybackUpdate={(time, dur) => {
                        setAudioPlayback(prev => ({ ...prev, currentTime: time, duration: dur }));
                      }}
                      onAppendTranscriptCue={handleAppendTranscriptCue}
                      isWhispersyncActive={isWhispersyncActive}
                      onToggleWhispersync={() => setIsWhispersyncActive(prev => !prev)}
                      whispersyncTime={audioPlayback.currentTime}
                      onOpenAskAi={(txt) => {
                        setAskBookSelectedText(txt || '');
                        setIsAskBookOpen(true);
                      }}
                    />
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-[var(--text-faint)]">
                      Select a book from the Library to read side-by-side.
                    </div>
                  )}
                </div>

                <div className="w-1/2 h-full">
                  {selectedNote ? (
                    <MarkdownEditor
                      note={selectedNote}
                      allNoteTitles={notes.map(n => n.title)}
                      allBookTitles={books.map(b => b.title)}
                      onSaveNote={handleSaveNote}
                      onNavigateWikilink={(target) => {
                        const targetNote = notes.find(n => n.title.toLowerCase() === target.toLowerCase());
                        if (targetNote) setSelectedNote(targetNote);
                      }}
                    />
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
                      <FileText className="w-8 h-8 text-[var(--text-faint)] mb-2" />
                      <p>No note selected.</p>
                      <button
                        onClick={handleCreateNote}
                        className="mt-2 text-[var(--accent)] hover:underline"
                      >
                        + Create a literature note
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 4. OBSIDIAN MARKDOWN EDITOR VIEW */}
            {activeView === 'note-editor' && (
              <div className="h-full">
                {selectedNote ? (
                  <MarkdownEditor
                    note={selectedNote}
                    allNoteTitles={notes.map(n => n.title)}
                    allBookTitles={books.map(b => b.title)}
                    onSaveNote={handleSaveNote}
                    onNavigateWikilink={(target) => {
                      const targetNote = notes.find(n => n.title.toLowerCase() === target.toLowerCase());
                      if (targetNote) setSelectedNote(targetNote);
                    }}
                  />
                ) : (
                  <div className="h-full flex flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
                    <FileText className="w-10 h-10 text-[var(--text-faint)] mb-2" />
                    <p className="font-semibold text-sm">No Note Selected</p>
                    <button
                      onClick={handleCreateNote}
                      className="mt-4 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium shadow-sm"
                    >
                      + Create Note
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 5. KNOWLEDGE GRAPH VIEW */}
            {activeView === 'graph' && (
              <div className="h-full">
                <KnowledgeGraphView
                  graphData={graphData}
                  onSelectNode={(node) => {
                    if (node.type === 'book') {
                      const book = books.find(b => b.id === node.dataRef);
                      if (book) handleSelectBook(book);
                    } else if (node.type === 'note') {
                      const note = notes.find(n => n.id === node.dataRef || n.title === node.label);
                      if (note) handleSelectNote(note);
                    }
                  }}
                />
              </div>
            )}

            {/* 6. AUDIOBOOK & SYNCED TRANSCRIPTS VIEW */}
            {activeView === 'audio-transcripts' && (
              <div className="h-full">
                {selectedBook && selectedBook.format === 'audio' ? (
                  <ActiveReader
                    book={selectedBook}
                    allBooks={books}
                    parsedEpub={parsedEpub}
                    bookBlobUrl={bookBlobUrl}
                    highlights={highlights}
                    transcripts={transcripts}
                    onAddHighlight={handleAddHighlight}
                    onSaveQuoteToNote={handleSaveQuoteToNote}
                    onUpdateProgress={handleUpdateBookProgress}
                    onSelectBook={handleSelectBook}
                    onAudioPlaybackUpdate={(time: number, dur: number) => {
                      setAudioPlayback(prev => ({ ...prev, currentTime: time, duration: dur }));
                    }}
                    onAppendTranscriptCue={handleAppendTranscriptCue}
                    onOpenAskAi={(txt) => {
                      setAskBookSelectedText(txt || '');
                      setIsAskBookOpen(true);
                    }}
                  />
                ) : (
                  <div className="h-full flex flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
                    <Headphones className="w-10 h-10 text-amber-400/60 mb-2" />
                    <p className="font-semibold text-sm">Select an Audiobook</p>
                    {books.some(b => b.format === 'audio') ? (
                      <button
                        onClick={() => {
                          const audioBook = books.find(b => b.format === 'audio');
                          if (audioBook) handleSelectBook(audioBook);
                        }}
                        className="mt-4 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium"
                      >
                        Open Audiobook
                      </button>
                    ) : (
                      <button
                        onClick={handleLoadDemoData}
                        className="mt-4 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium"
                      >
                        Load Demo Audiobook with Transcripts
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 7. READING & WRITING UNIFIED HABIT METER */}
            {activeView === 'habits' && (
              <div className="h-full overflow-y-auto">
                <HabitMeter
                  stats={habitStats}
                  goal={habitGoal}
                  onUpdateGoal={async (newGoal) => {
                    setHabitGoal(newGoal);
                    await saveHabitGoal(newGoal);
                  }}
                  onLogMinutes={async (mins) => {
                    await logReadingSession(mins, 0, selectedBook?.title);
                    const logs = await getHabitLogs();
                    setHabitLogs(logs);
                  }}
                  onGenerateDailyNote={handleGenerateDailyReadingNote}
                  onOpenStreakCard={() => setIsStreakModalOpen(true)}
                  onOpenWritingStudio={() => {
                    setPrimaryHub('writing');
                    setActiveView('writing-studio');
                  }}
                />
              </div>
            )}

            {/* 8. SPACED REPETITION FLASHCARDS (SM-2) */}
            {activeView === 'flashcards' && (
              <div className="h-full overflow-y-auto">
                <FlashcardDeck
                  cards={cards}
                  onReviewCard={handleReviewCard}
                  onCreateSampleCards={handleCreateSampleCards}
                />
              </div>
            )}

            {/* 9. HEADWAY DAILY INSPIRATIONS & WISDOM */}
            {activeView === 'inspirations' && (
              <div className="h-full overflow-y-auto">
                <DailyInspirations
                  onAddCardToDeck={handleAddInspirationToDeck}
                  onSaveQuoteToNote={(quote, source) => handleSaveQuoteToNote(quote, source)}
                />
              </div>
            )}

            {/* 10. ATELIER GAMIFIED WRITING STUDIO (Quests, Oracle, RPG Levels, Weekly Trial & Vault Sync) */}
            {activeView === 'writing-studio' && (
              <WritingStudio
                books={books}
                notes={notes}
                highlights={allHighlights.length > 0 ? allHighlights : highlights}
                writingEntries={writingEntries}
                writingProfile={writingProfile}
                habitStats={habitStats}
                onSaveWritingDraft={handleSaveWritingDraft}
                onOpenVaultNote={(noteId) => {
                  const target = notes.find(n => n.id === noteId);
                  if (target) {
                    setSelectedNote(target);
                    setPrimaryHub('vault');
                    setActiveView('note-editor');
                  }
                }}
                onToggleStarEntry={handleToggleStarEntry}
              />
            )}
          </div>
        </main>

        {/* Right Context Sidebar */}
        {!isImmersiveReading && isRightSidebarOpen && (
          <RightSidebar
            currentNote={selectedNote}
            currentBook={selectedBook}
            allNotes={notes}
            highlights={highlights}
            onSelectNoteByTitle={(title) => {
              const note = notes.find(n => n.title.toLowerCase() === title.toLowerCase());
              if (note) setSelectedNote(note);
            }}
            onSelectBookById={(id) => {
              const book = books.find(b => b.id === id);
              if (book) handleSelectBook(book);
            }}
            audioState={audioPlayback.book ? {
              isPlaying: audioPlayback.isPlaying,
              currentTime: audioPlayback.currentTime,
              duration: audioPlayback.duration,
              bookTitle: audioPlayback.book.title,
              onTogglePlay: () => setAudioPlayback(prev => ({ ...prev, isPlaying: !prev.isPlaying })),
              onOpenAudioView: () => {
                if (audioPlayback.book) handleSelectBook(audioPlayback.book);
                setActiveView('audio-transcripts');
              }
            } : undefined}
          />
        )}
      </div>

      {/* Obsidian Bottom Status Bar (with live Temporal clock + Atelier Level) */}
      {!isImmersiveReading && (
        <StatusBar
          currentBook={selectedBook}
          currentNote={selectedNote}
          hasFsaConnected={!!dirHandle}
          hasTursoConnected={isTursoConnected}
          writingLevel={writingProfile.level}
          writingRank={writingProfile.rankTitle}
          writingXp={writingProfile.totalXp}
          onOpenWritingStudio={() => {
            setPrimaryHub('writing');
            setActiveView('writing-studio');
          }}
          audioState={audioPlayback.book ? {
            isPlaying: audioPlayback.isPlaying,
            currentTime: audioPlayback.currentTime,
            duration: audioPlayback.duration,
            bookTitle: audioPlayback.book.title
          } : undefined}
          onStartTour={() => setIsTourOpen(true)}
          onLoadDemoData={handleLoadDemoData}
        />
      )}

      {/* MODALS (Conditionally mounted so dynamic chunks never download on initial load) */}
      {isCommandPaletteOpen && (
        <CommandPalette
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
          books={books}
          notes={notes}
          setActiveView={setActiveView}
          onSelectBook={handleSelectBook}
          onSelectNote={handleSelectNote}
          onOpenImportModal={() => setIsImportModalOpen(true)}
          onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
          onStartTour={() => setIsTourOpen(true)}
          onLoadDemoData={handleLoadDemoData}
          onConnectLocalFolder={handleConnectLocalFolder}
          onOpenSpotlightSearch={() => setIsSpotlightOpen(true)}
          onToggleImmersiveReading={() => toggleImmersiveReading()}
          onClearSlate={() => setIsClearSlateModalOpen(true)}
          onOpenDeviceSync={() => setIsDeviceSyncModalOpen(true)}
        />
      )}

      {isImportModalOpen && (
        <ImportModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onImportBook={async (book, buffer) => {
            await saveBook(book);
            if (buffer) {
              await saveBookContent(book.id, buffer);
            }
            setBooks(prev => {
              const updated = connectSeriesEpisodes([book, ...prev.filter(b => b.id !== book.id)]);
              return updated;
            });
            if (!book.isProcessing) {
              handleSelectBook(book);
            }
          }}
          onImportNote={async (note) => {
            await dbSaveNote(note);
            setNotes(prev => [note, ...prev]);
            setSelectedNote(note);
          }}
          onImportTranscript={async (transcript) => {
            await dbSaveTranscript(transcript);
            setTranscripts(prev => ({ ...prev, [transcript.bookId]: transcript }));
          }}
          onConnectLocalFolder={handleConnectLocalFolder}
        />
      )}

      {isSettingsModalOpen && (
        <SettingsModal
          isOpen={isSettingsModalOpen}
          onClose={() => setIsSettingsModalOpen(false)}
          settings={settings}
          onUpdateSettings={async (newSettings) => {
            setSettings(newSettings);
            await dbSaveSettings(newSettings);
          }}
          onClearAllData={handleClearAll}
          onExportVaultZip={handleExportVaultZip}
          onSyncTurso={handleSyncTurso}
          onPullTurso={handlePullTurso}
          onOpenDeviceSync={() => {
            setIsSettingsModalOpen(false);
            setIsDeviceSyncModalOpen(true);
          }}
        />
      )}

      {/* Cross-Device Vault Sync Modal (Pair with Code) */}
      {isDeviceSyncModalOpen && (
        <DeviceSyncModal
          isOpen={isDeviceSyncModalOpen}
          onClose={() => setIsDeviceSyncModalOpen(false)}
          settings={settings}
          onUpdateSettings={async (newSettings) => {
            setSettings(newSettings);
            await dbSaveSettings(newSettings);
          }}
          onSyncComplete={async () => {
            if (settings.tursoUrl && settings.tursoAuthToken && settings.encryptionPassphrase) {
              await handlePullTurso(settings.tursoUrl, settings.tursoAuthToken, settings.encryptionPassphrase);
            }
            const updatedBooks = await getBooks();
            const updatedNotes = await getNotes();
            const updatedHabits = await getHabitLogs();
            setBooks(updatedBooks);
            setNotes(updatedNotes);
            setHabitLogs(updatedHabits);
            if (updatedBooks.length > 0) {
              setSelectedBook(updatedBooks[0]);
            }
          }}
          booksCount={books.length}
          notesCount={notes.length}
          initialCode={syncInitialCode}
        />
      )}

      {isTourOpen && (
        <GuidedTour
          isOpen={isTourOpen}
          onClose={() => setIsTourOpen(false)}
          onLoadDemoData={handleLoadDemoData}
          onOpenImportModal={() => setIsImportModalOpen(true)}
        />
      )}

      {/* Streak Infographic Card Modal */}
      {isStreakModalOpen && (
        <StreakInfographicCard
          stats={habitStats}
          goal={habitGoal}
          isOpen={isStreakModalOpen}
          onClose={() => setIsStreakModalOpen(false)}
        />
      )}

      {/* Global Spotlight Full-Text Search Modal */}
      {isSpotlightOpen && (
        <SpotlightSearchModal
          isOpen={isSpotlightOpen}
          onClose={() => setIsSpotlightOpen(false)}
          onNavigateToBook={(bookId) => {
            const book = books.find(b => b.id === bookId);
            if (book) handleSelectBook(book);
          }}
          onNavigateToNote={(noteId) => {
            const note = notes.find(n => n.id === noteId);
            if (note) handleSelectNote(note);
          }}
          onNavigateToAudioCue={(bookId, timestamp) => {
            const book = books.find(b => b.id === bookId);
            if (book) {
              handleSelectBook(book);
              setAudioPlayback(prev => ({
                ...prev,
                book,
                currentTime: timestamp,
                isPlaying: true
              }));
              setActiveView('audio-transcripts');
            }
          }}
          onNavigateToFlashcards={() => {
            setPrimaryHub('growth');
            setActiveView('flashcards');
          }}
        />
      )}

      {/* Clear Slate Confirmation Modal (Native <dialog> per modern-web-guidance) */}
      <dialog
        ref={clearSlateDialogRef}
        aria-labelledby="clear-slate-title"
        {...({ closedby: 'any' } as Record<string, string>)}
        onClose={(e) => {
          const dlg = e.currentTarget;
          const choice = dlg.returnValue;
          dlg.returnValue = '';
          setIsClearSlateModalOpen(false);
          if (choice === 'clear') {
            handleClearAll();
          }
        }}
        className="mwg-dialog w-full"
      >
        <div className="w-full max-w-md bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl p-6 text-xs text-[var(--text-normal)] space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-rose-950/60 border border-rose-800/50 flex items-center justify-center text-rose-400 shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h2 id="clear-slate-title" className="text-sm font-bold text-[var(--text-normal)]">
                Reset to Clean Slate?
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Start completely fresh with your own content.
              </p>
            </div>
          </div>

          <p className="text-xs text-[var(--text-muted)] leading-relaxed bg-[var(--bg-primary)] p-3 rounded-lg border border-[var(--border-subtle)]">
            This will remove all books, notes, flashcards, Atelier writing drafts, RPG levels, and reading records from local storage so you can begin on a clean slate.
          </p>

          <form method="dialog" className="flex items-center justify-end gap-2 pt-2">
            {/* Safe action receives autofocus per modern-web-guidance dialog guide */}
            <button
              value="cancel"
              autoFocus
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
            >
              Cancel
            </button>
            <button
              value="clear"
              className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-sm transition-colors flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Yes, Clear Slate</span>
            </button>
          </form>
        </div>
      </dialog>

      {/* Metadata & Cover Thumbnail Enrichment Modal */}
      {isMetadataModalOpen && (
        <MetadataEnrichModal
          isOpen={isMetadataModalOpen}
          onClose={() => {
            setIsMetadataModalOpen(false);
            setMetadataTargetBook(null);
          }}
          book={metadataTargetBook}
          allBooks={books}
          onSaveBook={handleSaveBookMetadata}
          onSelectBook={(ep: Book) => {
            setIsMetadataModalOpen(false);
            setMetadataTargetBook(null);
            handleSelectBook(ep);
          }}
        />
      )}

      {/* Book Details, Synopsis & Executive Takeaways Slide-over Drawer */}
      {isDetailsDrawerOpen && (
        <BookDetailsDrawer
          isOpen={isDetailsDrawerOpen}
          onClose={() => {
            setIsDetailsDrawerOpen(false);
            setDrawerBook(null);
          }}
          book={drawerBook}
          highlights={highlights}
          geminiApiKey={settings.geminiApiKey}
          onSaveBook={async (updated) => {
            await saveBook(updated);
            setBooks(prev => prev.map(b => b.id === updated.id ? updated : b));
            if (selectedBook?.id === updated.id) {
              setSelectedBook(updated);
            }
          }}
          onExportNote={async (note) => {
            await dbSaveNote(note);
            setNotes(prev => [note, ...prev.filter(n => n.id !== note.id)]);
            setSelectedNote(note);
          }}
          onAddFlashcards={async (newCards) => {
            for (const card of newCards) {
              await dbSaveFlashcard(card);
            }
            setCards(prev => [...newCards, ...prev]);
          }}
          onOpenReader={(b) => {
            handleSelectBook(b);
            setActiveView(b.format === 'markdown' ? 'note-editor' : 'reader');
          }}
        />
      )}

      {/* Ask this Book - Interactive AI Assistant & Knowledge Drawer */}
      {isAskBookOpen && (
        <AskBookDrawer
          isOpen={isAskBookOpen}
          onClose={() => {
            setIsAskBookOpen(false);
            setAskBookSelectedText('');
          }}
          book={selectedBook || drawerBook || (books.length > 0 ? books[0] : null)}
          selectedText={askBookSelectedText}
          onClearSelectedText={() => setAskBookSelectedText('')}
          apiKey={settings.geminiApiKey}
          onSaveApiKey={async (key) => {
            const updatedSettings = { ...settings, geminiApiKey: key };
            setSettings(updatedSettings);
            await dbSaveSettings(updatedSettings);
          }}
          onAppendToActiveNote={async (markdownText) => {
            const targetBook = selectedBook || drawerBook || (books.length > 0 ? books[0] : null);
            if (selectedNote) {
              const updated: VaultNote = {
                ...selectedNote,
                content: selectedNote.content + markdownText,
                updatedAt: Date.now()
              };
              await dbSaveNote(updated);
              setNotes(prev => prev.map(n => n.id === updated.id ? updated : n));
              setSelectedNote(updated);
            } else {
              const newNote: VaultNote = {
                id: `note-${Date.now()}`,
                title: `${targetBook ? targetBook.title : 'Book'} - Notes`,
                content: `# ${targetBook ? targetBook.title : 'Reading'} Notes\n${markdownText}`,
                path: `Notes/${targetBook ? targetBook.title : 'Book'}.md`,
                createdAt: Date.now(),
                updatedAt: Date.now(),
                tags: ['reading', 'ai-insight'],
                links: [],
                backlinks: [],
                bookId: targetBook?.id
              };
              await dbSaveNote(newNote);
              setNotes(prev => [newNote, ...prev]);
              setSelectedNote(newNote);
            }
          }}
          onCreateLiteratureNote={async (title, markdownContent) => {
            const targetBook = selectedBook || drawerBook || (books.length > 0 ? books[0] : null);
            const newNote: VaultNote = {
              id: `lit-${Date.now()}`,
              title,
              content: markdownContent,
              path: `Literature/${title}.md`,
              createdAt: Date.now(),
              updatedAt: Date.now(),
              tags: ['reading-vault', 'ai-insight', 'literature-note'],
              links: [],
              backlinks: [],
              bookId: targetBook?.id
            };
            await dbSaveNote(newNote);
            setNotes(prev => [newNote, ...prev]);
            setSelectedNote(newNote);
            setActiveView('split-reader-note');
          }}
          onCreateFlashcard={async (question, answer) => {
            const targetBook = selectedBook || drawerBook || (books.length > 0 ? books[0] : null);
            const newCard: Flashcard = {
              id: `card-${Date.now()}`,
              front: question,
              back: answer,
              bookId: targetBook?.id,
              bookTitle: targetBook?.title,
              tags: ['ai-generated', 'reading'],
              createdAt: Date.now(),
              interval: 1,
              repetitions: 0,
              easeFactor: 2.5,
              nextReviewDate: getLocalTodayIso()
            };
            await dbSaveFlashcard(newCard);
            setCards(prev => [newCard, ...prev]);
          }}
        />
      )}
    </div>
  );
}
