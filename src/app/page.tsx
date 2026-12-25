'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import dynamic from 'next/dynamic';
import { 
  BookOpen, 
  FileText, 
  Star,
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
  ShieldCheck,
  CloudUpload,
  Feather,
  ExternalLink,
  ArrowLeft,
  ArrowRight,
  Command,
  Download,
  X,
  Bookmark
} from 'lucide-react';

// Types
import { Book, BookHighlight, BookBookmark, BookQuoteSnippet, ReadingStatus } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { AudiobookTranscript, TranscriptCue } from '@/types/transcript';
import { PrimaryHub, ActiveView, SidebarTab, WorkspaceSettings } from '@/types/workspace';
import { HabitGoal, HabitStats, HabitDayLog } from '@/types/habit';
import { Flashcard, FlashcardGrade, HeadwayInspiration, WisdomState } from '@/types/flashcard';
import { WritingEntry, WritingProfile, PodcastEpisode, PodcastFormat } from '@/types/writing';
import { SearchIndexItem } from '@/workers/cryptoSearchWorker';
import { workerBuildSearchIndex, workerEncryptData, workerDecryptData } from '@/lib/workers/workerBridge';
import { formatTime } from '@/lib/parsers/audioParser';
import { mergeTranscriptCues } from '@/lib/audio/audioTranscriber';
import { ensureModernWebPolyfills, getLocalTodayIso, getTemporalContext, TimeOfDayPhase, yieldToMain } from '@/lib/modernWeb';
import { createEmptyWritingProfile } from '@/lib/writing/gamification';
import {
  IS_WRITER_APP,
  buildCrossAppUrl,
  navigateToCompanionApp,
  SolisReflectionPayload
} from '@/lib/appLinks';
import { buildReadingSuggestions, findNextBookInSeries, formatResumeSpot } from '@/lib/readers/readingSuggestions';
import {
  getEffectiveReadingStatus,
  getGroupReadingStatus,
  getReadingStatusMeta,
  LibraryStatusFilter,
  READING_STATUS_OPTIONS,
} from '@/lib/readers/bookStatus';
import {
  BookSortDirection,
  BookSortField,
  compareSortableLibraryItems,
  describeSortOrder,
  getDefaultSortDirection,
  loadBookSortPreference,
  saveBookSortPreference,
  sortBooks,
} from '@/lib/readers/bookSort';

// Storage, Crypto & Turso Database
import { 
  getBooks, 
  saveBook, 
  saveBooksList,
  saveBookContent,
  getBookBlob,
  getBookContent,
  deleteBook as dbDeleteBook,
  getNotes, 
  saveNote as dbSaveNote, 
  getHighlights,
  getAllHighlights,
  saveHighlight as dbSaveHighlight,
  updateHighlight as dbUpdateHighlight,
  deleteHighlight as dbDeleteHighlight,
  getBookmarks,
  saveBookmark as dbSaveBookmark,
  deleteBookmark as dbDeleteBookmark,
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
  getWisdomState,
  saveWisdomState as dbSaveWisdomState,
  getNotificationsInbox,
  saveNotificationsInbox as dbSaveNotificationsInbox,
  getLastOpenedBook,
  saveLastOpenedBook,
  clearLastOpenedBook,
  clearAllData as dbClearAllData,
  getSyncTombstones,
  saveSyncTombstones,
  recordBookDeletionTombstone,
  recordHighlightDeletionTombstone,
  clearHighlightDeletionTombstone,
  replaceAllHighlights as dbReplaceAllHighlights,
  getPodcastEpisodes,
  savePodcastEpisode as dbSavePodcastEpisode,
  savePodcastEpisodes as dbSavePodcastEpisodes,
  deletePodcastEpisode as dbDeletePodcastEpisode,
  buildRssSyncState,
  applyMergedRssSyncState,
  defaultSettings
} from '@/lib/storage/idb';
import { mergePodcastLists } from '@/lib/audio/podcastScriptService';
import { mergeRssSyncState } from '@/lib/rss/rssParser';
import type { PodcastSeedRequest } from '@/components/audio/PodcastStudioView';
import { PodcastMiniPlayer, ActiveMiniPodcastState } from '@/components/audio/PodcastMiniPlayer';
import { deleteNoteEverywhere, deleteWritingEntryEverywhere } from '@/lib/vault/noteMutations';
import type { ReaderJumpTarget } from '@/components/readers/HighlightPreviewPill';
import { pickVaultDirectory, readMarkdownFilesFromDir, writeMarkdownFileToDir } from '@/lib/storage/fsa';
import { DEMO_BOOKS, DEMO_NOTES, DEMO_TRANSCRIPT, getDemoEpubKafka } from '@/lib/demoData';
import type { ParsedEpub } from '@/lib/parsers/epubParser';
import { connectSeriesEpisodes, normalizeSeriesKey, compareNatural } from '@/lib/metadata/seriesDetector';
import { autoEnrichBook } from '@/lib/metadata/metadataService';
import {
  createEmptyWisdomState,
  mergeWisdomStates,
  selectBooksEligibleForAutoWisdom,
  synthesizeBookWisdoms,
} from '@/lib/ai/wisdomService';
import {
  AppNotificationItem,
  deliverOsNotification,
  evaluateScheduledNotifications,
  normalizeNotificationPrefs,
  requestOsNotificationPermission,
  trimNotificationInbox,
} from '@/lib/notifications/notificationEngine';
import { 
  getHabitLogs,
  saveHabitLogs,
  getHabitGoal, 
  saveHabitGoal, 
  logReadingSession, 
  logWritingSession,
  computeHabitStats, 
  generateDailyReadingMarkdownNote,
  defaultGoal 
} from '@/lib/habits/habitTracker';
import { 
  getTursoClient, 
  initTursoSchema, 
  syncNotesToTurso, 
  fetchNotesFromTurso, 
  syncBooksToTurso, 
  fetchBooksFromTurso, 
  syncHabitsToTurso, 
  fetchHabitsFromTurso,
  syncHighlightsToTurso,
  fetchHighlightsFromTurso,
  uploadEncryptedBookToTurso,
  downloadEncryptedBookFromTurso,
  getSyncedBookIdsFromTurso,
  syncWritingStateToTurso,
  fetchWritingStateFromTurso,
  deleteBookFromTurso,
  deleteHighlightFromTurso,
  decodeDirectSyncCode,
  MANAGED_TURSO_URL
} from '@/lib/turso/tursoClient';
import { calculateNextReview, isCardDue, createFlashcardFromHighlight } from '@/lib/spacedRepetition/sm2';
import { HEADWAY_INSPIRATIONS } from '@/lib/inspirations/headwayInspirations';

// Lightweight Core Chrome (always visible above-the-fold)
import { LeftSidebar } from '@/components/layout/LeftSidebar';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import {
  BackgroundTaskDock,
  LocalUploadStatus,
  TursoCloudQueueStatus,
  EnrichmentStatus
} from '@/components/layout/BackgroundTaskDock';
import { BookCoverImage } from '@/components/common/BookCoverImage';
import { BookFormatBadge } from '@/components/common/BookFormatBadge';
import { LunarisLogo, SolisLogo } from '@/components/common/BrandMark';
import { OverflowMenu, OverflowMenuItem } from '@/components/common/OverflowMenu';
import { ContinueReadingBanner } from '@/components/readers/ContinueReadingBanner';
import { DailyHighlightResurfaceCard } from '@/components/readers/DailyHighlightResurfaceCard';
import { LibrarySortControl } from '@/components/readers/LibrarySortControl';
import { WarmNoticeStrip } from '@/components/common/WarmNoticeStrip';
import { PwaUpdateManager } from '@/components/pwa/PwaUpdateManager';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { NotificationToast } from '@/components/notifications/NotificationToast';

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
const CommonplaceHighlightsHub = dynamic(() => import('@/components/notes/CommonplaceHighlightsHub').then(m => m.CommonplaceHighlightsHub), { ssr: false, loading: ViewLoader });
const PodcastStudioView = dynamic(() => import('@/components/audio/PodcastStudioView').then(m => m.PodcastStudioView), { ssr: false, loading: ViewLoader });
const WritingStudio = dynamic(() => import('@/components/writing/WritingStudio').then(m => m.WritingStudio), { ssr: false, loading: ViewLoader });
const StandaloneWriterApp = dynamic(() => import('@/components/writing/StandaloneWriterApp').then(m => m.StandaloneWriterApp), { ssr: false, loading: ViewLoader });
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
  if (IS_WRITER_APP) {
    return <StandaloneWriterApp />;
  }
  return <ObsidianReaderWorkspace />;
}

function ObsidianReaderWorkspace() {
  // Core Data
  const [books, setBooks] = useState<Book[]>([]);
  const [notes, setNotes] = useState<VaultNote[]>([]);
  const [highlights, setHighlights] = useState<BookHighlight[]>([]);
  const [allHighlights, setAllHighlights] = useState<BookHighlight[]>([]);
  const [bookmarks, setBookmarks] = useState<BookBookmark[]>([]);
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
  const [isWhatsNewOpen, setIsWhatsNewOpen] = useState(false);
  const [wisdomState, setWisdomState] = useState<WisdomState>(() => createEmptyWisdomState());
  const [isGeneratingWisdom, setIsGeneratingWisdom] = useState(false);
  const [notificationsInbox, setNotificationsInbox] = useState<AppNotificationItem[]>([]);
  const [activeToast, setActiveToast] = useState<AppNotificationItem | null>(null);
  const wisdomStateRef = useRef<WisdomState>(wisdomState);
  const notificationsInboxRef = useRef<AppNotificationItem[]>([]);
  const autoWisdomRanRef = useRef<Set<string>>(new Set());
  const [isLoaded, setIsLoaded] = useState(false);
  const [isTursoConnected, setIsTursoConnected] = useState(false);
  const [readerJumpTarget, setReaderJumpTarget] = useState<ReaderJumpTarget | null>(null);
  const [podcastEpisodes, setPodcastEpisodes] = useState<PodcastEpisode[]>([]);
  const podcastEpisodesRef = useRef<PodcastEpisode[]>([]);
  const [podcastSeed, setPodcastSeed] = useState<PodcastSeedRequest | null>(null);
  const [hasVisitedBriefings, setHasVisitedBriefings] = useState(false);
  const [miniPodcast, setMiniPodcast] = useState<(ActiveMiniPodcastState & {
    togglePlay: () => void;
    skip: (deltaSec: number) => void;
    stop: () => void;
  }) | null>(null);
  const clearSlateDialogRef = React.useRef<HTMLDialogElement>(null);

  // 4-Hub Architecture & View Selection
  const [primaryHub, setPrimaryHub] = useState<PrimaryHub>('reader');
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [lastOpenedBookId, setLastOpenedBookId] = useState<string | null>(null);
  const [justReturnedFromBookId, setJustReturnedFromBookId] = useState<string | null>(null);
  const [isContinueBannerDismissed, setIsContinueBannerDismissed] = useState(false);
  const [resumeWelcomeNotice, setResumeWelcomeNotice] = useState<{ bookTitle: string; resumeSpot: string } | null>(null);
  const [dismissedSeriesNudgeBookId, setDismissedSeriesNudgeBookId] = useState<string | null>(null);
  const [timePhase, setTimePhase] = useState<TimeOfDayPhase>('afternoon');
  const [clientNowMs, setClientNowMs] = useState<number>(0);
  const [selectedNote, setSelectedNote] = useState<VaultNote | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>('library');
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('books');
  const [libraryFilter, setLibraryFilter] = useState<'all' | 'epub' | 'pdf' | 'audio' | 'cbz' | 'series'>('all');
  const [libraryStatusFilter, setLibraryStatusFilter] = useState<LibraryStatusFilter>('all');
  const [librarySortField, setLibrarySortField] = useState<BookSortField>('recent');
  const [librarySortDir, setLibrarySortDir] = useState<BookSortDirection>('desc');
  const [sortAnnouncement, setSortAnnouncement] = useState('');
  const libraryGridRef = useRef<HTMLDivElement>(null);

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

  // Multi-part grouping & seamless playback states
  const [groupSeriesInLibrary, setGroupSeriesInLibrary] = useState(true);
  const [autoPlayNextAudio, setAutoPlayNextAudio] = useState(false);

  // Real binary book content & loaded reader states
  const [parsedEpub, setParsedEpub] = useState<ParsedEpub | null>(null);
  const [bookBlobUrl, setBookBlobUrl] = useState<string | null>(null);
  const [isLoadingBookContent, setIsLoadingBookContent] = useState(false);
  const [cloudDownloadPercent, setCloudDownloadPercent] = useState<number | null>(null);

  // Non-blocking Background Dock statuses (Uploads, Turso E2EE Sync, Cover Enrichment)
  const [localUploadStatus, setLocalUploadStatus] = useState<LocalUploadStatus>({
    isActive: false,
    currentFileName: '',
    completedCount: 0,
    totalFilesCount: 0,
    percent: 0,
    stage: ''
  });
  const [tursoQueueStatus, setTursoQueueStatus] = useState<TursoCloudQueueStatus>({
    isActive: false,
    isPaused: false,
    currentBookTitle: '',
    currentPercent: 0,
    completedBooks: 0,
    totalBooks: 0,
    lastError: null
  });
  const [enrichmentStatus, setEnrichmentStatus] = useState<EnrichmentStatus>({
    isActive: false,
    remainingCount: 0,
    currentTitle: ''
  });

  // Stable refs for async queues & throttled persistence
  const booksRef = useRef<Book[]>(books);
  booksRef.current = books;
  const selectedBookRef = useRef<Book | null>(selectedBook);
  selectedBookRef.current = selectedBook;
  const settingsRef = useRef<WorkspaceSettings>(settings);
  settingsRef.current = settings;
  const lastHabitLogMsRef = useRef<number>(0);

  // Resumable Turso Encrypted Chunk Upload Queue Refs
  const tursoQueueRef = useRef<string[]>([]);
  const tursoCompletedCountRef = useRef<number>(0);
  const tursoTotalCountRef = useRef<number>(0);
  const tursoRunningRef = useRef<boolean>(false);
  const tursoPausedRef = useRef<boolean>(false);
  const tursoAbortRef = useRef<AbortController | null>(null);

  const isTursoEncryptionReady = Boolean(
    settings.tursoUrl?.trim() &&
    settings.tursoAuthToken?.trim() &&
    settings.encryptionPassphrase?.trim()
  );

  // Background Queue Runner: Encrypt & upload books in 512KB AES-256-GCM chunks to Turso
  const runTursoUploadQueue = useCallback(async () => {
    if (tursoRunningRef.current || tursoPausedRef.current) return;
    const cfg = settingsRef.current;
    if (!cfg.tursoUrl?.trim() || !cfg.tursoAuthToken?.trim() || !cfg.encryptionPassphrase?.trim()) {
      return;
    }

    tursoRunningRef.current = true;
    const client = getTursoClient(cfg.tursoUrl, cfg.tursoAuthToken);

    try {
      while (tursoQueueRef.current.length > 0 && !tursoPausedRef.current) {
        const bookId = tursoQueueRef.current[0];
        const targetBook = booksRef.current.find(b => b.id === bookId);
        if (!targetBook) {
          tursoQueueRef.current.shift();
          continue;
        }

        const blob = await getBookBlob(bookId, targetBook.mimeType);
        if (!blob) {
          tursoQueueRef.current.shift();
          continue;
        }

        const controller = new AbortController();
        tursoAbortRef.current = controller;

        setTursoQueueStatus({
          isActive: true,
          isPaused: false,
          currentBookTitle: targetBook.title,
          currentPercent: 0,
          completedBooks: tursoCompletedCountRef.current,
          totalBooks: Math.max(tursoTotalCountRef.current, tursoCompletedCountRef.current + tursoQueueRef.current.length),
          lastError: null
        });

        setBooks(prev =>
          prev.map(b => (b.id === bookId ? { ...b, cloudSyncStatus: 'syncing', cloudSyncProgress: 0 } : b))
        );

        const res = await uploadEncryptedBookToTurso(
          client,
          targetBook,
          blob,
          cfg.encryptionPassphrase,
          {
            signal: controller.signal,
            onProgress: (pct) => {
              setTursoQueueStatus(prev => ({
                ...prev,
                isActive: true,
                currentPercent: pct
              }));
              setBooks(prev =>
                prev.map(b => (b.id === bookId ? { ...b, cloudSyncStatus: 'syncing', cloudSyncProgress: pct } : b))
              );
            }
          }
        );

        if (res.aborted) {
          // Keep item at head of queue for instant idempotent resume!
          break;
        }

        // Mark synced in state + IndexedDB
        const syncedBook: Book = {
          ...targetBook,
          cloudSyncStatus: 'synced',
          cloudSyncProgress: 100,
          cloudChunksCount: res.totalChunks
        };
        await saveBook(syncedBook);
        setBooks(prev => prev.map(b => (b.id === bookId ? { ...b, cloudSyncStatus: 'synced', cloudSyncProgress: 100, cloudChunksCount: res.totalChunks } : b)));
        if (selectedBookRef.current?.id === bookId) {
          setSelectedBook(prev => (prev ? { ...prev, cloudSyncStatus: 'synced', cloudSyncProgress: 100, cloudChunksCount: res.totalChunks } : prev));
        }

        tursoQueueRef.current.shift();
        tursoCompletedCountRef.current += 1;
      }

      if (tursoQueueRef.current.length === 0) {
        setTursoQueueStatus({
          isActive: false,
          isPaused: false,
          currentBookTitle: '',
          currentPercent: 100,
          completedBooks: tursoCompletedCountRef.current,
          totalBooks: tursoTotalCountRef.current,
          lastError: null
        });
        tursoCompletedCountRef.current = 0;
        tursoTotalCountRef.current = 0;
      }
    } catch (err: any) {
      console.error('Encrypted Turso chunk upload error:', err);
      tursoPausedRef.current = true;
      setTursoQueueStatus(prev => ({
        ...prev,
        isActive: false,
        isPaused: true,
        lastError: err?.message || 'Connection interrupted. Click Play to resume.'
      }));
    } finally {
      tursoRunningRef.current = false;
      tursoAbortRef.current = null;
    }
  }, []);

  const enqueueTursoEncryptedUpload = useCallback((targetBooks: Book[]) => {
    const cfg = settingsRef.current;
    if (!cfg.tursoUrl?.trim() || !cfg.tursoAuthToken?.trim() || !cfg.encryptionPassphrase?.trim()) {
      return;
    }
    const existingSet = new Set(tursoQueueRef.current);
    let added = 0;
    for (const b of targetBooks) {
      if (!b.id.startsWith('demo-') && !existingSet.has(b.id)) {
        tursoQueueRef.current.push(b.id);
        existingSet.add(b.id);
        added++;
      }
    }
    if (added > 0) {
      tursoTotalCountRef.current += added;
      tursoPausedRef.current = false;
      runTursoUploadQueue();
    }
  }, [runTursoUploadQueue]);

  const handlePauseTursoQueue = useCallback(() => {
    tursoPausedRef.current = true;
    tursoAbortRef.current?.abort();
    setTursoQueueStatus(prev => ({ ...prev, isActive: false, isPaused: true }));
  }, []);

  const handleResumeTursoQueue = useCallback(() => {
    tursoPausedRef.current = false;
    setTursoQueueStatus(prev => ({ ...prev, isPaused: false, lastError: null }));
    runTursoUploadQueue();
  }, [runTursoUploadQueue]);

  const handleCancelTursoQueue = useCallback(() => {
    tursoPausedRef.current = false;
    tursoAbortRef.current?.abort();
    tursoQueueRef.current = [];
    tursoCompletedCountRef.current = 0;
    tursoTotalCountRef.current = 0;
    setTursoQueueStatus({
      isActive: false,
      isPaused: false,
      currentBookTitle: '',
      currentPercent: 0,
      completedBooks: 0,
      totalBooks: 0,
      lastError: null
    });
  }, []);

  // Non-blocking background cover/metadata enrichment (opt-in only; deduplicated per series, 4s timeout)
  const enqueueBackgroundEnrichment = useCallback(async (targetBooks: Book[]) => {
    if (targetBooks.length === 0) return;
    if (settingsRef.current.allowExternalMetadataLookup !== true) return;

    // Group by series key so a 20-part audiobook only enriches 1 representative query
    const remaining = [...targetBooks];
    let idx = 0;

    while (idx < remaining.length) {
      const current = remaining[idx];
      idx++;
      const needsCover = !current.coverUrl || current.coverUrl.startsWith('blob:');
      const isGenericAuthor =
        !current.author ||
        ['Unknown Author', 'Audiobook', 'Document', 'Comic Artist'].includes(current.author);

      if (!needsCover && !isGenericAuthor) continue;

      setEnrichmentStatus({
        isActive: true,
        remainingCount: remaining.length - idx + 1,
        currentTitle: current.seriesTitle || current.title
      });

      try {
        const enriched = await autoEnrichBook(current);
        const changed =
          enriched.coverUrl !== current.coverUrl ||
          enriched.author !== current.author ||
          enriched.description !== current.description;

        if (changed) {
          const updatedAll = connectSeriesEpisodes(
            booksRef.current.map(b => {
              if (b.id === enriched.id) {
                return {
                  ...b,
                  seriesTitle: b.seriesTitle || enriched.seriesTitle,
                  episodeNumber: b.episodeNumber ?? enriched.episodeNumber,
                  seasonNumber: b.seasonNumber ?? enriched.seasonNumber,
                  coverUrl: b.coverUrl && !b.coverUrl.startsWith('blob:') ? b.coverUrl : (enriched.coverUrl || b.coverUrl),
                  author:
                    (!b.author || ['Unknown Author', 'Audiobook', 'Document', 'Comic Artist'].includes(b.author)) && enriched.author
                      ? enriched.author
                      : b.author,
                  description: b.description || enriched.description,
                  publishYear: b.publishYear || enriched.publishYear,
                  publisher: b.publisher || enriched.publisher,
                  isbn: b.isbn || enriched.isbn,
                  tags: Array.from(new Set([...(b.tags || []), ...(enriched.tags || [])])),
                };
              }
              // Share discovered cover & author across sibling parts of the same series immediately
              if (
                enriched.seriesTitle &&
                b.seriesTitle &&
                normalizeSeriesKey(b.seriesTitle) === normalizeSeriesKey(enriched.seriesTitle)
              ) {
                return {
                  ...b,
                  coverUrl: b.coverUrl && !b.coverUrl.startsWith('blob:') ? b.coverUrl : enriched.coverUrl,
                  author:
                    ['Unknown Author', 'Audiobook', 'Document', 'Comic Artist'].includes(b.author)
                      ? enriched.author
                      : b.author,
                  description: b.description || enriched.description,
                  publishYear: b.publishYear || enriched.publishYear
                };
              }
              return b;
            })
          );
          setBooks(updatedAll);
          await saveBooksList(updatedAll);
          if (selectedBookRef.current) {
            const refreshedSel = updatedAll.find(b => b.id === selectedBookRef.current?.id);
            if (refreshedSel) setSelectedBook(refreshedSel);
          }
        }
      } catch (err) {
        console.warn('Background enrichment warning:', err);
      }
    }

    setEnrichmentStatus({ isActive: false, remainingCount: 0, currentTitle: '' });
  }, []);

  // Load real binary book Blob from IndexedDB (or decrypt on-demand from Turso if paired device!)
  useEffect(() => {
    let isMounted = true;
    let createdUrl: string | null = null;
    const downloadAbort = new AbortController();

    async function loadBookPayload() {
      if (!selectedBook) {
        setParsedEpub(null);
        setBookBlobUrl(null);
        setCloudDownloadPercent(null);
        return;
      }

      setIsLoadingBookContent(true);
      setCloudDownloadPercent(null);

      try {
        const defaultMime =
          selectedBook.mimeType ||
          (selectedBook.format === 'pdf'
            ? 'application/pdf'
            : selectedBook.format === 'audio'
            ? 'audio/mpeg'
            : 'application/octet-stream');

        let blob = await getBookBlob(selectedBook.id, defaultMime);

        // On-demand encrypted Turso download if missing locally on this device
        const cfg = settingsRef.current;
        if (
          !blob &&
          !selectedBook.id.startsWith('demo-') &&
          cfg.tursoUrl?.trim() &&
          cfg.tursoAuthToken?.trim() &&
          cfg.encryptionPassphrase?.trim()
        ) {
          try {
            setCloudDownloadPercent(1);
            const client = getTursoClient(cfg.tursoUrl, cfg.tursoAuthToken);
            const downloaded = await downloadEncryptedBookFromTurso(
              client,
              selectedBook.id,
              cfg.encryptionPassphrase,
              (pct) => {
                if (isMounted) setCloudDownloadPercent(pct);
              },
              downloadAbort.signal
            );
            if (downloaded && isMounted) {
              await saveBookContent(selectedBook.id, downloaded);
              blob = downloaded;
            }
          } catch (cloudErr) {
            console.warn('On-demand Turso decryption skipped:', cloudErr);
          } finally {
            if (isMounted) setCloudDownloadPercent(null);
          }
        }

        if (!isMounted) return;

        if (selectedBook.format === 'epub') {
          if (blob) {
            const { parseEpub } = await import('@/lib/parsers/epubParser');
            const parsed = await parseEpub(blob);
            if (isMounted) setParsedEpub(parsed);
          } else if (selectedBook.id === 'demo-epub-1') {
            if (isMounted) setParsedEpub(getDemoEpubKafka());
          } else {
            if (isMounted) setParsedEpub(null);
          }
          if (isMounted) setBookBlobUrl(null);
        } else if (selectedBook.format === 'pdf') {
          if (blob) {
            createdUrl = URL.createObjectURL(blob);
            if (isMounted) setBookBlobUrl(createdUrl);
          } else {
            if (isMounted) setBookBlobUrl(null);
          }
          if (isMounted) setParsedEpub(null);
        } else if (selectedBook.format === 'audio') {
          if (blob) {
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
        console.error('Failed to load book content:', err);
      } finally {
        if (isMounted) {
          setIsLoadingBookContent(false);
          setCloudDownloadPercent(null);
        }
      }
    }

    loadBookPayload();

    return () => {
      isMounted = false;
      downloadAbort.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [selectedBook?.id, selectedBook?.format, selectedBook?.mimeType]);

  // Load Initial Data from IndexedDB + conditional Modern Web polyfills (Temporal, Popover, Invoker)
  useEffect(() => {
    async function init() {
      await ensureModernWebPolyfills();

      let storedSettings = await getSettings();
      // Pure BYOK mode: clear any legacy server-managed Turso placeholder so user configures their personal Turso DB
      if (storedSettings.tursoUrl?.trim() === MANAGED_TURSO_URL) {
        storedSettings = {
          ...storedSettings,
          tursoUrl: '',
          tursoAuthToken: ''
        };
        await dbSaveSettings(storedSettings).catch(() => {});
      }
      settingsRef.current = storedSettings;
      setSettings(storedSettings);
      document.documentElement.setAttribute('data-theme', storedSettings.theme);
      try {
        localStorage.setItem('lunaris-theme', storedSettings.theme);
        const isLightTheme =
          storedSettings.theme === 'solis-light' ||
          storedSettings.theme === 'light' ||
          storedSettings.theme === 'paper';
        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta) meta.setAttribute('content', isLightTheme ? 'light' : 'dark');
      } catch {
        // Ignore storage errors
      }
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
      const storedLastOpened = await getLastOpenedBook();
      const [storedWisdom, storedNotifs] = await Promise.all([
        getWisdomState(),
        getNotificationsInbox(),
      ]);

      setBooks(linkedBooks);
      setNotes(storedNotes);
      setHabitLogs(storedHabits);
      setHabitGoal(storedGoal);
      setCards(storedCards);
      setWritingEntries(storedWritingEntries);
      setWritingProfile(storedWritingProfile);
      setAllHighlights(storedAllHighlights);
      setWisdomState(storedWisdom);
      wisdomStateRef.current = storedWisdom;
      setNotificationsInbox(storedNotifs);
      notificationsInboxRef.current = storedNotifs;
      setTimePhase(getTemporalContext().phase);
      setClientNowMs(Date.now());

      let initialBook: Book | null = null;
      if (linkedBooks.length > 0) {
        initialBook =
          (storedLastOpened?.bookId
            ? linkedBooks.find(b => b.id === storedLastOpened.bookId)
            : undefined) ||
          [...linkedBooks].sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0))[0] ||
          linkedBooks[0];

        setSelectedBook(initialBook);
        setLastOpenedBookId(initialBook.id);
        const [bookHighlights, bookBookmarks] = await Promise.all([
          getHighlights(initialBook.id),
          getBookmarks(initialBook.id)
        ]);
        setHighlights(bookHighlights);
        setBookmarks(bookBookmarks);
      }
      if (storedNotes.length > 0) {
        setSelectedNote(storedNotes[0]);
      }
      let requestedNoteId: string | null = null;
      let handoffSettings: WorkspaceSettings | null = null;

      if (typeof window !== 'undefined') {
        // Collapse left sidebar by default on phones/small tablets so main content gets full viewport width
        if (!window.matchMedia('(min-width: 768px)').matches) {
          setIsLeftSidebarOpen(false);
        }

        const urlParams = new URLSearchParams(window.location.search);
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        requestedNoteId = urlParams.get('noteId');

        // 1. Silent 1-tap handoff from linked Atelier Writer PWA (#handoff=OBSYNC1_...)
        const handoffToken = hashParams.get('handoff');
        if (handoffToken) {
          const decoded = decodeDirectSyncCode(handoffToken);
          if (decoded && decoded.tursoUrl && decoded.tursoAuthToken && decoded.encryptionPassphrase) {
            handoffSettings = {
              ...storedSettings,
              tursoUrl: decoded.tursoUrl.trim(),
              tursoAuthToken: decoded.tursoAuthToken.trim(),
              encryptionPassphrase: decoded.encryptionPassphrase.trim()
            };
            settingsRef.current = handoffSettings;
            setSettings(handoffSettings);
            await dbSaveSettings(handoffSettings);
            setIsTursoConnected(true);
          }
          window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`);
        } else {
          // 2. Explicit Device Sync QR / Magic Link (#sync=... or ?sync=...)
          const codeParam =
            hashParams.get('sync') ||
            hashParams.get('code') ||
            urlParams.get('sync') ||
            urlParams.get('code');

          if (codeParam) {
            setSyncInitialCode(codeParam);
            setIsDeviceSyncModalOpen(true);
            // Immediately scrub the encrypted pairing payload from URL / browser history
            urlParams.delete('sync');
            urlParams.delete('code');
            const cleanQuery = urlParams.toString();
            const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}`;
            window.history.replaceState({}, '', cleanUrl);
          }
        }

        const viewParam = urlParams.get('view');
        if (viewParam === 'writing-studio') {
          setPrimaryHub('writing');
          setActiveView('writing-studio');
        } else if (viewParam === 'habits') {
          setPrimaryHub('growth');
          setActiveView('habits');
        } else if (viewParam === 'flashcards') {
          setPrimaryHub('growth');
          setActiveView('flashcards');
        } else if (viewParam === 'inspirations' || viewParam === 'wisdom') {
          setPrimaryHub('growth');
          setActiveView('inspirations');
        } else if (viewParam === 'highlights') {
          setPrimaryHub('vault');
          setActiveView('highlights');
        } else if (viewParam === 'note-editor') {
          setPrimaryHub('vault');
          setActiveView('note-editor');
          if (requestedNoteId) {
            const match = storedNotes.find(n => n.id === requestedNoteId);
            if (match) setSelectedNote(match);
          }
        } else if (
          initialBook &&
          !initialBook.isProcessing &&
          storedLastOpened?.bookId === initialBook.id &&
          (storedLastOpened.lastView === 'reader' ||
            storedLastOpened.lastView === 'audio-transcripts' ||
            storedLastOpened.lastView === 'split-reader-note')
        ) {
          // Remembered book was open when user left — resume straight back into it with a warm welcome notice
          const resumedView =
            initialBook.format === 'audio' ? 'audio-transcripts' : storedLastOpened.lastView;
          setPrimaryHub('reader');
          setActiveView(resumedView);
          if (initialBook.format === 'audio') {
            setAudioPlayback(prev => ({
              ...prev,
              book: initialBook,
              currentTime: initialBook!.currentAudioTime || 0,
              duration: initialBook!.totalAudioDuration || 180
            }));
          }
          setResumeWelcomeNotice({
            bookTitle: initialBook.title,
            resumeSpot: formatResumeSpot(initialBook)
          });
          // Seed a Library base entry beneath the auto-resumed reader so OS/touch Back lands on Library instead of exiting
          try {
            if (!window.history.state?.lunarisReader) {
              window.history.replaceState({ lunarisLibrary: true }, '');
              window.history.pushState({ lunarisReader: true, bookId: initialBook.id }, '');
            }
          } catch {
            // Ignore history restrictions in sandboxed iframes
          }
        }
      }

      const savedSort = loadBookSortPreference();
      setLibrarySortField(savedSort.field);
      setLibrarySortDir(savedSort.direction);

      setIsLoaded(true);

      // Silently pull latest Atelier drafts, notes, and habits when arriving via #handoff= or already paired
      const syncCfg = handoffSettings || storedSettings;
      if (handoffSettings && syncCfg.tursoUrl && syncCfg.tursoAuthToken && syncCfg.encryptionPassphrase) {
        try {
          const client = getTursoClient(syncCfg.tursoUrl, syncCfg.tursoAuthToken);
          await initTursoSchema(client);
          const [pulledNotes, pulledHabits, pulledWriting] = await Promise.all([
            fetchNotesFromTurso(client, syncCfg.encryptionPassphrase),
            fetchHabitsFromTurso(client, syncCfg.encryptionPassphrase),
            fetchWritingStateFromTurso(client, syncCfg.encryptionPassphrase)
          ]);

          if (pulledNotes.length > 0) {
            const noteMap = new Map<string, VaultNote>(storedNotes.map(n => [n.id, n]));
            for (const n of pulledNotes) {
              const prev = noteMap.get(n.id);
              if (!prev || (n.updatedAt || 0) >= (prev.updatedAt || 0)) {
                noteMap.set(n.id, n);
                await dbSaveNote(n);
              }
            }
            const mergedNotes = Array.from(noteMap.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
            setNotes(mergedNotes);
            if (requestedNoteId) {
              const target = mergedNotes.find(n => n.id === requestedNoteId);
              if (target) setSelectedNote(target);
            }
          }

          if (pulledHabits.length > 0) {
            const mergedHabits = { ...storedHabits };
            for (const h of pulledHabits) mergedHabits[h.date] = h;
            await saveHabitLogs(mergedHabits);
            setHabitLogs(mergedHabits);
          }

          if (pulledWriting) {
            await dbSaveWritingEntries(pulledWriting.entries);
            await dbSaveWritingProfile(pulledWriting.profile);
            setWritingEntries(pulledWriting.entries);
            setWritingProfile(pulledWriting.profile);
            if (pulledWriting.wisdom) {
              const mergedWisdom = mergeWisdomStates(wisdomStateRef.current, pulledWriting.wisdom);
              wisdomStateRef.current = mergedWisdom;
              setWisdomState(mergedWisdom);
              await dbSaveWisdomState(mergedWisdom);
            }
            if (pulledWriting.notifications) {
              const nextCfg = {
                ...settingsRef.current,
                notifications: normalizeNotificationPrefs(pulledWriting.notifications),
              };
              settingsRef.current = nextCfg;
              setSettings(nextCfg);
              await dbSaveSettings(nextCfg);
            }
          }
        } catch (err) {
          console.warn('Silent cross-app handoff pull warning:', err);
        }
      }

      // Persist linked series chain cleanly on boot
      if (linkedBooks.length > 0) {
        await saveBooksList(linkedBooks);
        // Run sequential series-deduplicated background cover enrichment without blocking UI
        enqueueBackgroundEnrichment(linkedBooks);
      }
    }
    init();
  }, [enqueueBackgroundEnrichment]);

  // Listen for #sync= Magic Link hash changes when the PWA tab is already open
  useEffect(() => {
    const handleHashSync = () => {
      if (typeof window === 'undefined' || !window.location.hash) return;
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const codeParam = hashParams.get('sync') || hashParams.get('code');
      if (codeParam) {
        setSyncInitialCode(codeParam);
        setIsDeviceSyncModalOpen(true);
        window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`);
      }
    };
    window.addEventListener('hashchange', handleHashSync);
    return () => window.removeEventListener('hashchange', handleHashSync);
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

  useEffect(() => { wisdomStateRef.current = wisdomState; }, [wisdomState]);
  useEffect(() => { notificationsInboxRef.current = notificationsInbox; }, [notificationsInbox]);

  // Synchronize primaryHub with activeView
  useEffect(() => {
    if (activeView === 'library' || activeView === 'reader' || activeView === 'split-reader-note' || activeView === 'audio-transcripts') {
      setPrimaryHub('reader');
    } else if (activeView === 'note-editor' || activeView === 'highlights') {
      setPrimaryHub('vault');
      if (activeView === 'note-editor') setSidebarTab('explorer');
    } else if (activeView === 'writing-studio') {
      setPrimaryHub('writing');
    } else if (activeView === 'habits' || activeView === 'flashcards' || activeView === 'inspirations' || activeView === 'briefings') {
      setPrimaryHub('growth');
    }
  }, [activeView]);

  // Background AI Automatic Wisdom synthesis for books read (>=10% / finished / highlighted)
  useEffect(() => {
    if (!isLoaded || books.length === 0) return;
    const eligible = selectBooksEligibleForAutoWisdom(books, allHighlights, wisdomStateRef.current, 2)
      .filter((b) => !autoWisdomRanRef.current.has(b.id));
    if (eligible.length === 0) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      for (const b of eligible) autoWisdomRanRef.current.add(b.id);
      setIsGeneratingWisdom(true);
      try {
        let nextState = wisdomStateRef.current;
        for (const targetBook of eligible) {
          if (cancelled) break;
          const generated = await synthesizeBookWisdoms(targetBook, {
            apiKey: settingsRef.current.geminiApiKey,
            highlights: allHighlights,
            reflections: writingEntries,
            count: 2,
            existingHeadlines: nextState.items.map((w) => w.headline),
          });
          if (generated.length > 0) {
            const deletedSet = new Set(nextState.deletedIds);
            const fresh = generated.filter((g) => !deletedSet.has(g.id));
            nextState = {
              ...nextState,
              items: [...fresh, ...nextState.items],
              generatedBookIds: Array.from(new Set([...nextState.generatedBookIds, targetBook.id])),
            };
          } else {
            nextState = {
              ...nextState,
              generatedBookIds: Array.from(new Set([...nextState.generatedBookIds, targetBook.id])),
            };
          }
        }
        if (!cancelled) {
          wisdomStateRef.current = nextState;
          setWisdomState(nextState);
          await dbSaveWisdomState(nextState);
        }
      } catch (err) {
        console.warn('Background auto-wisdom generation skipped:', err);
      } finally {
        if (!cancelled) setIsGeneratingWisdom(false);
      }
    }, 1200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isLoaded, books, allHighlights, writingEntries]);

  // Evaluate local-first scheduled gentle notifications on load & visibility return
  useEffect(() => {
    if (!isLoaded) return;
    const runCheck = () => {
      const prefs = normalizeNotificationPrefs(settingsRef.current.notifications);
      const { created, osPayloads } = evaluateScheduledNotifications({
        app: 'lunaris',
        prefs,
        books,
        highlights: allHighlights,
        wisdomItems: wisdomStateRef.current.items.filter(
          (w) => !wisdomStateRef.current.deletedIds.includes(w.id)
        ),
        cards,
        habitLogs,
        habitStats,
      });
      if (created.length > 0) {
        const merged = trimNotificationInbox([...created, ...notificationsInboxRef.current]);
        notificationsInboxRef.current = merged;
        setNotificationsInbox(merged);
        setActiveToast(created[0]);
        void dbSaveNotificationsInbox(merged);
        if (prefs.osNotificationsEnabled) {
          for (const p of osPayloads) {
            void deliverOsNotification(p.title, p.body, { tag: p.tag, url: p.url, icon: p.icon });
          }
        }
      }
    };

    const timer = window.setTimeout(runCheck, 1500);
    const interval = window.setInterval(runCheck, 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') runCheck();
    };
    const onFocusOrOnline = () => runCheck();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type !== 'LUNARIS_NOTIFICATION_NAVIGATE' || typeof event.data.url !== 'string') return;
      try {
        const parsed = new URL(event.data.url, window.location.origin);
        const view = parsed.searchParams.get('view');
        if (view === 'highlights') {
          setPrimaryHub('vault');
          setActiveView('highlights');
        } else if (view === 'inspirations') {
          setPrimaryHub('growth');
          setActiveView('inspirations');
        } else if (view === 'flashcards') {
          setPrimaryHub('growth');
          setActiveView('flashcards');
        } else if (view === 'habits') {
          setPrimaryHub('growth');
          setActiveView('habits');
        } else if (view === 'briefings') {
          setPrimaryHub('growth');
          setHasVisitedBriefings(true);
          setActiveView('briefings');
        }
      } catch {
        // ignore invalid URL
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [isLoaded, books, allHighlights, cards, habitLogs, habitStats, settings.notifications]);

  // Background Web Worker Search Index Builder (debounced + yields every 50ms via scheduler.yield() for low INP)
  useEffect(() => {
    if (!isLoaded) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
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
          content: `${b.title} by ${b.author}. ${b.seriesTitle || ''} Format: ${b.format.toUpperCase()}. ${b.chapters?.map(c => c.title).join(' ') || ''}`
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
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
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
        front: 'What is the primary purpose of capturing highlights and rough notes in a flat Messy Vault?',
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
    setLastOpenedBookId(linkedDemoBooks[0]?.id || null);
    if (linkedDemoBooks[0]) {
      void saveLastOpenedBook({
        bookId: linkedDemoBooks[0].id,
        openedAt: Date.now(),
        lastView: 'library',
        bookTitle: linkedDemoBooks[0].title
      });
    }
    setSelectedNote(DEMO_NOTES[0]);
    setActiveView('library');
  }, []);

  // Clear all data (Clean Slate)
  const handleClearAll = useCallback(async (options?: { includeCredentials?: boolean }) => {
    const includeCredentials = options?.includeCredentials ?? false;
    await dbClearAllData({ includeCredentials });
    if (includeCredentials) {
      setSettings(await getSettings());
      setIsTursoConnected(false);
    }
    setDirHandle(null);
    setBooks([]);
    setNotes([]);
    setHighlights([]);
    setAllHighlights([]);
    setBookmarks([]);
    setTranscripts({});
    setCards([]);
    setHabitLogs({});
    setWritingEntries([]);
    setWritingProfile(createEmptyWritingProfile());
    setWisdomState(createEmptyWisdomState());
    wisdomStateRef.current = createEmptyWisdomState();
    setNotificationsInbox([]);
    notificationsInboxRef.current = [];
    setPodcastEpisodes([]);
    podcastEpisodesRef.current = [];
    setMiniPodcast(null);
    autoWisdomRanRef.current.clear();
    setSelectedBook(null);
    setLastOpenedBookId(null);
    setResumeWelcomeNotice(null);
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

  // Re-attach content handlers for offline storage restoration (store Blob directly)
  const handleReuploadPdf = async (file: File, _buffer: ArrayBuffer) => {
    if (!selectedBook) return;
    await saveBookContent(selectedBook.id, file);
    const url = URL.createObjectURL(file);
    setBookBlobUrl(url);
    enqueueTursoEncryptedUpload([selectedBook]);
  };

  const handleReuploadEpub = async (file: File, _buffer: ArrayBuffer) => {
    if (!selectedBook) return;
    await saveBookContent(selectedBook.id, file);
    const { parseEpub } = await import('@/lib/parsers/epubParser');
    const parsed = await parseEpub(file);
    setParsedEpub(parsed);
    enqueueTursoEncryptedUpload([selectedBook]);
  };

  const activeViewRef = useRef<ActiveView>(activeView);
  activeViewRef.current = activeView;

  // Safe unified Home / Back to Library navigation (exits focus/fullscreen & remembers last book)
  const returnToLibrary = useCallback((fromPopState = false) => {
    setIsImmersiveReading(false);
    setResumeWelcomeNotice(null);
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      try {
        document.exitFullscreen().catch(() => {});
      } catch {
        // Ignore fullscreen exit errors
      }
    }
    setPrimaryHub('reader');
    setActiveView('library');
    setIsContinueBannerDismissed(false);

    const active = selectedBookRef.current;
    if (active) {
      setLastOpenedBookId(active.id);
      setJustReturnedFromBookId(active.id);
      void saveLastOpenedBook({
        bookId: active.id,
        openedAt: Date.now(),
        lastView: 'library',
        bookTitle: active.title
      });
    }
    // Reconcile history state cleanly when returning via UI Home button (never push inside popstate)
    if (!fromPopState && typeof window !== 'undefined' && window.history.state?.lunarisReader) {
      try {
        window.history.replaceState({ lunarisLibrary: true }, '');
      } catch {
        // Ignore history restrictions in sandboxed iframes
      }
    }
    if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 768px)').matches) {
      setIsLeftSidebarOpen(false);
      setIsRightSidebarOpen(false);
    }
  }, []);

  const handleGoHomeToLibrary = useCallback(() => {
    returnToLibrary(false);
  }, [returnToLibrary]);

  // Intercept browser / mobile hardware Back button while reading so it returns cleanly to Library
  useEffect(() => {
    const onPopState = () => {
      const v = activeViewRef.current;
      if (v === 'reader' || v === 'split-reader-note' || v === 'audio-transcripts') {
        returnToLibrary(true);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [returnToLibrary]);

  // Keep tab / history title in sync with active book vs Lunaris Home (per stack-drill-down guidance)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const reading =
      activeView === 'reader' || activeView === 'split-reader-note' || activeView === 'audio-transcripts';
    document.title =
      reading && selectedBook?.title
        ? `${selectedBook.title} | Lunaris`
        : 'Lunaris ☾ — Quiet Night Reader & Messy Vault';
  }, [activeView, selectedBook?.title]);

  // Auto-hide the gentle welcome-back pill after auto-reopening the last book
  useEffect(() => {
    if (!resumeWelcomeNotice) return;
    const t = setTimeout(() => setResumeWelcomeNotice(null), 7000);
    return () => clearTimeout(t);
  }, [resumeWelcomeNotice]);

  // Book Selection Handler (Guards against unfinished uploads, remembers last-opened book & supports auto-advance playback)
  const handleSelectBook = useCallback((book: Book, autoPlayAudio = false) => {
    if (book.isProcessing) {
      alert(`"${book.title}" is still saving (${book.uploadProgress || 0}%). Please wait until 100% complete before opening.`);
      return;
    }
    const now = Date.now();
    const touchedBook: Book = { ...book, lastReadAt: now };
    setReaderJumpTarget(null);
    setAutoPlayNextAudio(autoPlayAudio);
    setSelectedBook(touchedBook);
    selectedBookRef.current = touchedBook;
    setLastOpenedBookId(touchedBook.id);
    setResumeWelcomeNotice(null);
    setBooks(prev => prev.map(b => (b.id === touchedBook.id ? touchedBook : b)));
    void saveBook(touchedBook);

    const wasReading =
      activeView === 'reader' || activeView === 'split-reader-note' || activeView === 'audio-transcripts';

    let targetView: 'reader' | 'audio-transcripts' | 'split-reader-note' = 'reader';
    if (touchedBook.format === 'audio') {
      targetView = 'audio-transcripts';
      setActiveView('audio-transcripts');
      setAudioPlayback(prev => ({
        ...prev,
        book: touchedBook,
        currentTime: touchedBook.currentAudioTime || 0,
        duration: touchedBook.totalAudioDuration || 180
      }));
    } else if (activeView === 'split-reader-note') {
      targetView = 'split-reader-note';
    } else {
      targetView = 'reader';
      setActiveView('reader');
    }

    if (!wasReading && typeof window !== 'undefined' && !window.history.state?.lunarisReader) {
      try {
        window.history.pushState({ lunarisReader: true, bookId: touchedBook.id }, '');
      } catch {
        // Ignore history restrictions in sandboxed iframes
      }
    }

    setPrimaryHub('reader');
    void saveLastOpenedBook({
      bookId: touchedBook.id,
      openedAt: now,
      lastView: targetView,
      bookTitle: touchedBook.title
    });

    if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 768px)').matches) {
      setIsLeftSidebarOpen(false);
    }
  }, [activeView]);

  // Open a book at a highlight WITHOUT overwriting the saved reading position.
  // The reader shows a "Return to … / Stay here" pill and suppresses progress saves until the user chooses.
  const handleOpenBookAtLocation = useCallback(
    (book: Book, loc: { page?: number; chapterIndex?: number; highlightId?: string }) => {
      handleSelectBook(book);
      const page = book.format === 'pdf' && loc.page && loc.page > 0 ? loc.page : undefined;
      const chapterIndex =
        book.format === 'epub' && typeof loc.chapterIndex === 'number' && loc.chapterIndex >= 0
          ? loc.chapterIndex
          : undefined;
      if (page === undefined && chapterIndex === undefined) return;
      setReaderJumpTarget({ bookId: book.id, page, chapterIndex, highlightId: loc.highlightId, nonce: Date.now() });
    },
    [handleSelectBook]
  );

  const handleOpenAudioBriefing = useCallback(
    (opts: { format: PodcastFormat; bookIds?: string[]; highlightIds?: string[] }) => {
      setPodcastSeed({
        nonce: Date.now(),
        format: opts.format,
        bookIds: opts.bookIds,
        highlightIds: opts.highlightIds,
      });
      setHasVisitedBriefings(true);
      setPrimaryHub('growth');
      setActiveView('briefings');
    },
    []
  );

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
    if (activeView !== 'split-reader-note') {
      setActiveView('note-editor');
    }
    if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 768px)').matches) {
      setIsLeftSidebarOpen(false);
    }
  }, [activeView]);

  // Create New Note (collision-free Untitled N)
  const handleCreateNote = useCallback(async () => {
    let num = notes.length + 1;
    while (notes.some(n => n.id === `Untitled ${num}.md`)) num++;
    const newNote: VaultNote = {
      id: `Untitled ${num}.md`,
      title: `Untitled ${num}`,
      path: `Untitled ${num}.md`,
      content: `# Untitled ${num}\n\nStart writing with [[wikilinks]] and #tags...\n`,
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
    if (activeView !== 'split-reader-note') setActiveView('note-editor');
    setSidebarTab('explorer');
  }, [notes, dirHandle, activeView]);

  // Save Note Updates
  const handleSaveNote = useCallback(async (updated: VaultNote) => {
    const stamped = { ...updated, updatedAt: Date.now() };
    await dbSaveNote(stamped);
    if (dirHandle) {
      await writeMarkdownFileToDir(dirHandle, stamped.path, stamped.content);
    }
    setNotes(prev => prev.map(n => n.id === stamped.id ? stamped : n));
    if (selectedNote?.id === stamped.id) {
      setSelectedNote(stamped);
    }
  }, [dirHandle, selectedNote?.id]);

  // Delete Note (local IndexedDB + best-effort Turso cloud deletion)
  const handleDeleteNote = useCallback(async (noteId: string) => {
    await deleteNoteEverywhere(noteId, settingsRef.current);
    const fallback = notes.find(n => n.id !== noteId) || null;
    setNotes(prev => prev.filter(n => n.id !== noteId));
    setSelectedNote(curr => (curr?.id === noteId ? fallback : curr));
  }, [notes]);

  // Delete Book (local IndexedDB + tombstone + best-effort Turso deletion)
  const handleDeleteBook = useCallback(async (bookId: string) => {
    await dbDeleteBook(bookId);
    await recordBookDeletionTombstone(bookId);
    const { tursoUrl, tursoAuthToken } = settingsRef.current;
    if (tursoUrl?.trim() && tursoAuthToken?.trim()) {
      void deleteBookFromTurso(getTursoClient(tursoUrl.trim(), tursoAuthToken.trim()), bookId).catch(() => {});
    }
    const updated = connectSeriesEpisodes(booksRef.current.filter(b => b.id !== bookId));
    setBooks(updated);
    await saveBooksList(updated);
    if (selectedBookRef.current?.id === bookId) {
      const nextFallback = updated[0] || null;
      setSelectedBook(nextFallback);
      setLastOpenedBookId(nextFallback?.id || null);
      if (nextFallback) {
        void saveLastOpenedBook({
          bookId: nextFallback.id,
          openedAt: Date.now(),
          lastView: 'library',
          bookTitle: nextFallback.title
        });
      } else {
        void clearLastOpenedBook();
      }
    }
  }, []);

  // Save Book Metadata & Re-link Series (persisted to IndexedDB)
  const handleSaveBookMetadata = useCallback(async (updatedBook: Book) => {
    const merged = booksRef.current.map(b => b.id === updatedBook.id ? updatedBook : b);
    const linked = connectSeriesEpisodes(merged);
    setBooks(linked);
    await saveBooksList(linked);
    const refreshed = linked.find(b => b.id === updatedBook.id) || updatedBook;
    if (selectedBookRef.current?.id === updatedBook.id) {
      setSelectedBook(refreshed);
    }
  }, []);

  // Manual Series Linking & Part Reordering
  const handleUpdateSeriesOrder = useCallback(async (seriesTitle: string, orderedIds: string[]) => {
    const cleanSeries = seriesTitle.trim();
    if (!cleanSeries || orderedIds.length === 0) return;

    const orderMap = new Map<string, number>();
    orderedIds.forEach((id, idx) => orderMap.set(id, idx + 1));

    const updated = booksRef.current.map(b => {
      const epNum = orderMap.get(b.id);
      if (epNum !== undefined) {
        return {
          ...b,
          seriesTitle: cleanSeries,
          episodeNumber: epNum,
          seasonNumber: b.seasonNumber || 1
        };
      }
      return b;
    });

    const linked = connectSeriesEpisodes(updated);
    setBooks(linked);
    await saveBooksList(linked);

    if (selectedBookRef.current) {
      const refreshed = linked.find(b => b.id === selectedBookRef.current?.id);
      if (refreshed) setSelectedBook(refreshed);
    }
  }, []);

  // Add Highlight (and auto-push to shared Turso Cloud for Solis Citations Drawer)
  const handleAddHighlight = useCallback(async (hl: Omit<BookHighlight, 'id' | 'createdAt'>) => {
    const newHighlight: BookHighlight = {
      ...hl,
      id: `hl-${Date.now()}`,
      createdAt: Date.now()
    };
    await dbSaveHighlight(newHighlight);
    setHighlights(prev => [...prev, newHighlight]);
    setAllHighlights(prev => [...prev, newHighlight]);

    const cfg = settingsRef.current;
    if (cfg.tursoUrl && cfg.tursoAuthToken && cfg.encryptionPassphrase) {
      try {
        const client = getTursoClient(cfg.tursoUrl, cfg.tursoAuthToken);
        await initTursoSchema(client);
        await syncHighlightsToTurso(client, [newHighlight], cfg.encryptionPassphrase);
      } catch (err) {
        console.warn('Background highlight sync skipped:', err);
      }
    }
  }, []);

  // Keep per-book highlights & bookmarks freshly hydrated whenever switching books
  useEffect(() => {
    const activeId = selectedBook?.id;
    if (!activeId) {
      setHighlights([]);
      setBookmarks([]);
      return;
    }
    let cancelled = false;
    Promise.all([getHighlights(activeId), getBookmarks(activeId)])
      .then(([hlList, bmList]) => {
        if (!cancelled) {
          setHighlights(hlList);
          setBookmarks(bmList);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedBook?.id]);

  // Update an existing highlight (e.g. recolor inline in EPUB or PDF Text View)
  const handleUpdateHighlight = useCallback(async (updated: BookHighlight) => {
    await dbUpdateHighlight(updated);
    setHighlights(prev => prev.map(h => (h.id === updated.id ? updated : h)));
    setAllHighlights(prev => prev.map(h => (h.id === updated.id ? updated : h)));

    const cfg = settingsRef.current;
    if (cfg.tursoUrl && cfg.tursoAuthToken && cfg.encryptionPassphrase) {
      try {
        const client = getTursoClient(cfg.tursoUrl, cfg.tursoAuthToken);
        await initTursoSchema(client);
        await syncHighlightsToTurso(client, [updated], cfg.encryptionPassphrase);
      } catch (err) {
        console.warn('Background highlight update sync skipped:', err);
      }
    }
  }, []);

  // Delete an existing highlight from active book
  const handleDeleteHighlight = useCallback(async (highlightId: string) => {
    const activeBookId = selectedBookRef.current?.id;
    if (!activeBookId) return;
    await dbDeleteHighlight(activeBookId, highlightId);
    await recordHighlightDeletionTombstone(highlightId);
    const { tursoUrl, tursoAuthToken } = settingsRef.current;
    if (tursoUrl?.trim() && tursoAuthToken?.trim()) {
      void deleteHighlightFromTurso(getTursoClient(tursoUrl.trim(), tursoAuthToken.trim()), highlightId).catch(() => {});
    }
    setHighlights(prev => prev.filter(h => h.id !== highlightId));
    setAllHighlights(prev => prev.filter(h => h.id !== highlightId));
  }, []);

  // Delete or restore any highlight by explicit bookId (used by Commonplace Highlights Hub)
  const handleDeleteHighlightByBook = useCallback(async (bookId: string, highlightId: string) => {
    await dbDeleteHighlight(bookId, highlightId);
    await recordHighlightDeletionTombstone(highlightId);
    const { tursoUrl, tursoAuthToken } = settingsRef.current;
    if (tursoUrl?.trim() && tursoAuthToken?.trim()) {
      void deleteHighlightFromTurso(getTursoClient(tursoUrl.trim(), tursoAuthToken.trim()), highlightId).catch(() => {});
    }
    setHighlights(prev => prev.filter(h => h.id !== highlightId));
    setAllHighlights(prev => prev.filter(h => h.id !== highlightId));
  }, []);

  const handleRestoreHighlight = useCallback(async (hl: BookHighlight) => {
    await dbSaveHighlight(hl);
    await clearHighlightDeletionTombstone(hl.id);
    setAllHighlights(prev => [hl, ...prev.filter(h => h.id !== hl.id)]);
    if (selectedBookRef.current?.id === hl.bookId) {
      setHighlights(prev => [hl, ...prev.filter(h => h.id !== hl.id)]);
    }
  }, []);

  // AI Automatic & On-Demand Book Wisdom Handlers
  const handleGenerateWisdomForBook = useCallback(async (targetBook: Book): Promise<string> => {
    setIsGeneratingWisdom(true);
    try {
      const generated = await synthesizeBookWisdoms(targetBook, {
        apiKey: settingsRef.current.geminiApiKey,
        highlights: allHighlights,
        reflections: writingEntries,
        count: 2,
        existingHeadlines: wisdomStateRef.current.items.map((w) => w.headline),
      });
      if (generated.length > 0) {
        const now = Date.now();
        const nextState: WisdomState = {
          ...wisdomStateRef.current,
          items: [...generated, ...wisdomStateRef.current.items],
          suppressedBookIds: wisdomStateRef.current.suppressedBookIds.filter((id) => id !== targetBook.id),
          generatedBookIds: Array.from(new Set([...wisdomStateRef.current.generatedBookIds, targetBook.id])),
          unsuppressedBookAt: {
            ...(wisdomStateRef.current.unsuppressedBookAt || {}),
            [targetBook.id]: now,
          },
        };
        wisdomStateRef.current = nextState;
        setWisdomState(nextState);
        await dbSaveWisdomState(nextState);
        return `Added ${generated.length} new wisdom card${generated.length === 1 ? '' : 's'} from "${targetBook.title}".`;
      }
      return `No new unique insights available for "${targetBook.title}". Add more highlights or configure a Gemini API key in Settings for fresh AI cards.`;
    } finally {
      setIsGeneratingWisdom(false);
    }
  }, [allHighlights, writingEntries]);

  const handleGenerateAutoWisdomBatch = useCallback(async (): Promise<string> => {
    setIsGeneratingWisdom(true);
    try {
      const suppressedSet = new Set(wisdomStateRef.current.suppressedBookIds);
      let eligible = selectBooksEligibleForAutoWisdom(books, allHighlights, wisdomStateRef.current, 3);
      if (eligible.length === 0 && books.length > 0) {
        eligible = [...books]
          .filter((b) => b.id && b.title?.trim() && !suppressedSet.has(b.id))
          .sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0))
          .slice(0, 2);
      }
      if (eligible.length === 0) {
        return books.length === 0
          ? 'Add a book to your library first to generate wisdom cards.'
          : 'All books in your library are currently suppressed from auto-scan. Pick a specific book above and tap "Generate More" to re-enable it.';
      }
      let nextState = wisdomStateRef.current;
      let totalAdded = 0;
      for (const b of eligible) {
        const generated = await synthesizeBookWisdoms(b, {
          apiKey: settingsRef.current.geminiApiKey,
          highlights: allHighlights,
          reflections: writingEntries,
          count: 1,
          existingHeadlines: nextState.items.map((w) => w.headline),
        });
        if (generated.length > 0) {
          totalAdded += generated.length;
          nextState = {
            ...nextState,
            items: [...generated, ...nextState.items],
            generatedBookIds: Array.from(new Set([...nextState.generatedBookIds, b.id])),
          };
        }
      }
      wisdomStateRef.current = nextState;
      setWisdomState(nextState);
      await dbSaveWisdomState(nextState);
      if (totalAdded > 0) {
        return `Synthesized ${totalAdded} new wisdom card${totalAdded === 1 ? '' : 's'} from your library.`;
      }
      return 'All eligible books already have their offline wisdom cards. Add new highlights or set a Gemini API key in Settings to generate fresh cards.';
    } finally {
      setIsGeneratingWisdom(false);
    }
  }, [books, allHighlights, writingEntries]);

  const handleDeleteWisdom = useCallback((item: HeadwayInspiration) => {
    const prev = wisdomStateRef.current;
    const now = Date.now();
    const nextState: WisdomState = {
      ...prev,
      items: prev.items.filter((w) => w.id !== item.id),
      deletedIds: Array.from(new Set([...prev.deletedIds, item.id])),
      suppressedBookIds: item.bookId
        ? Array.from(new Set([...prev.suppressedBookIds, item.bookId]))
        : prev.suppressedBookIds,
      deletedAt: { ...(prev.deletedAt || {}), [item.id]: now },
      suppressedBookAt: item.bookId
        ? { ...(prev.suppressedBookAt || {}), [item.bookId]: now }
        : prev.suppressedBookAt,
    };
    wisdomStateRef.current = nextState;
    setWisdomState(nextState);
    void dbSaveWisdomState(nextState);
  }, []);

  const handleUndoDeleteWisdom = useCallback((_item: HeadwayInspiration, prevState: WisdomState) => {
    wisdomStateRef.current = prevState;
    setWisdomState(prevState);
    void dbSaveWisdomState(prevState);
  }, []);

  const handleRestoreWisdomStarters = useCallback(() => {
    const starterIds = new Set(HEADWAY_INSPIRATIONS.map((s) => s.id));
    const prev = wisdomStateRef.current;
    const now = Date.now();
    const nextRestoredAt: Record<string, number> = { ...(prev.restoredAt || {}) };
    starterIds.forEach((id) => {
      nextRestoredAt[id] = now;
    });
    const nextState: WisdomState = {
      ...prev,
      deletedIds: prev.deletedIds.filter((id) => !starterIds.has(id)),
      restoredAt: nextRestoredAt,
      showStarters: true,
    };
    wisdomStateRef.current = nextState;
    setWisdomState(nextState);
    void dbSaveWisdomState(nextState);
  }, []);

  const handleToggleShowStarters = useCallback((show: boolean) => {
    const nextState: WisdomState = { ...wisdomStateRef.current, showStarters: show };
    wisdomStateRef.current = nextState;
    setWisdomState(nextState);
    void dbSaveWisdomState(nextState);
  }, []);

  // Local-First Notifications & Live Timer Alerts
  const pushLocalNotification = useCallback(
    async (item: AppNotificationItem, osUrl?: string) => {
      const merged = trimNotificationInbox([item, ...notificationsInboxRef.current]);
      notificationsInboxRef.current = merged;
      setNotificationsInbox(merged);
      setActiveToast(item);
      await dbSaveNotificationsInbox(merged);
      const prefs = normalizeNotificationPrefs(settingsRef.current.notifications);
      if (prefs.enabled && prefs.osNotificationsEnabled) {
        await deliverOsNotification(item.title, item.body, {
          tag: item.id,
          url: osUrl || '/',
          icon: '/icons/lunaris-icon.svg',
        });
      }
    },
    []
  );

  const handleAudioSleepTimerFinished = useCallback(
    (book: Book, minutes: number) => {
      const prefs = normalizeNotificationPrefs(settingsRef.current.notifications);
      if (!prefs.enabled || !prefs.timerCompletions) return;
      void pushLocalNotification(
        {
          id: `notif-sleep-${Date.now()}`,
          category: 'timer-complete',
          app: 'lunaris',
          title: `Sleep timer paused "${book.title}"`,
          body: `Your ${minutes}-minute listening session ended cleanly and saved your exact bookmark.`,
          createdAt: Date.now(),
          read: false,
          badgeLabel: 'Sleep Timer',
          action: { kind: 'book', bookId: book.id },
        },
        '/'
      );
    },
    [pushLocalNotification]
  );

  const handleSprintCompleteNotification = useCallback(
    (wordCount: number, minutes: number) => {
      const prefs = normalizeNotificationPrefs(settingsRef.current.notifications);
      if (!prefs.enabled || !prefs.timerCompletions) return;
      void pushLocalNotification(
        {
          id: `notif-sprint-${Date.now()}`,
          category: 'timer-complete',
          app: 'lunaris',
          title: `Writing sprint complete (${minutes}m)`,
          body: `You wrote ${wordCount} words in this calm sprint. Save or polish whenever you're ready.`,
          createdAt: Date.now(),
          read: false,
          badgeLabel: 'Sprint Done',
          action: { kind: 'studio' },
        },
        '/?view=writing-studio'
      );
    },
    [pushLocalNotification]
  );

  const handleEnableOsAlerts = useCallback(async () => {
    const nextPerm = await requestOsNotificationPermission();
    const prefs = normalizeNotificationPrefs(settingsRef.current.notifications);
    const updated: WorkspaceSettings = {
      ...settingsRef.current,
      notifications: {
        ...prefs,
        enabled: true,
        osNotificationsEnabled: nextPerm === 'granted',
      },
    };
    settingsRef.current = updated;
    setSettings(updated);
    await dbSaveSettings(updated);
    return nextPerm;
  }, []);

  const handleSendTestNotification = useCallback(async () => {
    const item: AppNotificationItem = {
      id: `notif-test-${Date.now()}`,
      category: 'test',
      app: 'lunaris',
      title: 'Lunaris reminders are ready',
      body: 'Calm local notifications are working. Tap to jump into your Commonplace Highlights.',
      createdAt: Date.now(),
      read: false,
      badgeLabel: 'Test',
      action: { kind: 'highlights' },
    };
    const merged = trimNotificationInbox([item, ...notificationsInboxRef.current]);
    notificationsInboxRef.current = merged;
    setNotificationsInbox(merged);
    setActiveToast(item);
    await dbSaveNotificationsInbox(merged);
    await deliverOsNotification(item.title, item.body, {
      tag: item.id,
      url: '/?view=highlights',
      icon: '/icons/lunaris-icon.svg',
    });
  }, []);

  // Add a persistent bookmark for the active book
  const handleToggleBookmark = useCallback(async (bm: Omit<BookBookmark, 'id' | 'createdAt'>) => {
    const newBookmark: BookBookmark = {
      ...bm,
      id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now()
    };
    await dbSaveBookmark(newBookmark);
    setBookmarks(prev => [newBookmark, ...prev]);
  }, []);

  // Delete a bookmark from the active book
  const handleDeleteBookmark = useCallback(async (bookmarkId: string) => {
    const activeBookId = selectedBookRef.current?.id;
    if (!activeBookId) return;
    await dbDeleteBookmark(activeBookId, bookmarkId);
    setBookmarks(prev => prev.filter(b => b.id !== bookmarkId));
  }, []);

  // Solis Writing Studio: Save rated draft to Vault + IDB + Local Disk + Unified Habit Log + Turso Auto-Sync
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

    const nextEntries = [entry, ...writingEntries.filter(e => e.id !== entry.id)];
    setWritingEntries(nextEntries);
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

    // Push newly saved Solis draft + note + habits to shared Turso Cloud so standalone Solis Writer stays synced
    const cfg = settingsRef.current;
    if (cfg.tursoUrl && cfg.tursoAuthToken && cfg.encryptionPassphrase) {
      try {
        const client = getTursoClient(cfg.tursoUrl, cfg.tursoAuthToken);
        await initTursoSchema(client);
        await Promise.all([
          syncNotesToTurso(client, [vaultNote], cfg.encryptionPassphrase),
          syncHabitsToTurso(client, Object.values(updatedHabits), cfg.encryptionPassphrase),
          syncWritingStateToTurso(
            client,
            { entries: nextEntries, profile: updatedProfile },
            cfg.encryptionPassphrase
          )
        ]);
        setIsTursoConnected(true);
      } catch (err) {
        console.warn('Background Turso push for Solis draft skipped:', err);
      }
    }
  }, [dirHandle, writingEntries]);

  const handleToggleStarEntry = useCallback(async (entryId: string) => {
    const updated = writingEntries.map(e =>
      e.id === entryId ? { ...e, starred: !e.starred } : e
    );
    setWritingEntries(updated);
    await dbSaveWritingEntries(updated);
  }, [writingEntries]);

  const handleDeleteWritingEntry = useCallback(async (entryId: string) => {
    const { nextEntries, deletedNoteId } = await deleteWritingEntryEverywhere({
      entryId,
      entries: writingEntries,
      profile: writingProfile,
      settings: settingsRef.current
    });
    setWritingEntries(nextEntries);
    if (deletedNoteId) {
      const fallback = notes.find(n => n.id !== deletedNoteId) || null;
      setNotes(prev => prev.filter(n => n.id !== deletedNoteId));
      setSelectedNote(curr => (curr?.id === deletedNoteId ? fallback : curr));
    }
  }, [writingEntries, writingProfile, notes]);

  // Launch linked standalone Solis Writer PWA on Vercel with silent #handoff= sync
  const pushVaultSnapshotToTurso = useCallback(() => {
    const cfg = settingsRef.current;
    if (cfg.tursoUrl && cfg.tursoAuthToken && cfg.encryptionPassphrase) {
      const client = getTursoClient(cfg.tursoUrl, cfg.tursoAuthToken);
      void initTursoSchema(client)
        .then(() =>
          Promise.all([
            syncNotesToTurso(client, notes, cfg.encryptionPassphrase!),
            syncBooksToTurso(client, booksRef.current, cfg.encryptionPassphrase!),
            syncHighlightsToTurso(client, allHighlights, cfg.encryptionPassphrase!),
            syncHabitsToTurso(client, Object.values(habitLogs), cfg.encryptionPassphrase!),
            syncWritingStateToTurso(
              client,
              { entries: writingEntries, profile: writingProfile },
              cfg.encryptionPassphrase!
            )
          ])
        )
        .catch(() => {});
    }
  }, [notes, allHighlights, habitLogs, writingEntries, writingProfile]);

  const handleOpenWriterApp = useCallback(() => {
    pushVaultSnapshotToTurso();
    const url = buildCrossAppUrl('writer', settingsRef.current, {
      booksCount: booksRef.current.length,
      notesCount: notes.length
    });
    navigateToCompanionApp(url);
  }, [notes.length, pushVaultSnapshotToTurso]);

  // Swap into Solis with a privacy-safe #reflect= book/passage payload (works even without Turso sync)
  const handleReflectInSolis = useCallback((reflection: SolisReflectionPayload) => {
    pushVaultSnapshotToTurso();
    const url = buildCrossAppUrl('writer', settingsRef.current, {
      booksCount: booksRef.current.length,
      notesCount: notes.length,
      reflection,
    });
    navigateToCompanionApp(url);
  }, [notes.length, pushVaultSnapshotToTurso]);

  // Toggle ★ Favorite flag cleanly on a single book or grouped series card
  const handleToggleFavoriteBook = useCallback(async (targetBooks: Book[]) => {
    if (!targetBooks.length) return;
    const nextFav = !targetBooks.some((b) => Boolean(b.isFavorite));
    const targetIds = new Set(targetBooks.map((b) => b.id));
    const updatedBooks: Book[] = [];

    setBooks((prev) =>
      prev.map((b) => {
        if (!targetIds.has(b.id)) return b;
        const next: Book = { ...b, isFavorite: nextFav };
        updatedBooks.push(next);
        return next;
      })
    );

    if (selectedBookRef.current && targetIds.has(selectedBookRef.current.id)) {
      const updatedSel = { ...selectedBookRef.current, isFavorite: nextFav };
      selectedBookRef.current = updatedSel;
      setSelectedBook(updatedSel);
    }

    for (const b of updatedBooks) {
      await saveBook(b);
    }
  }, []);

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

  // Update Book Progress & Habit minutes (Ref-stabilized + 60s habit throttle to eliminate freezing)
  const handleUpdateBookProgress = useCallback(async (
    progress: number,
    pageOrTime?: number,
    totalDuration?: number,
    _forcePersist?: boolean,
    cfi?: string
  ) => {
    const current = selectedBookRef.current;
    if (!current) return;

    const clampedProgress = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
    const updated: Book = {
      ...current,
      progress: clampedProgress,
      lastReadAt: Date.now(),
      currentPage:
        current.format === 'pdf' ||
        current.format === 'cbz' ||
        current.format === 'cbr' ||
        current.format === 'epub'
          ? (pageOrTime ?? current.currentPage)
          : current.currentPage,
      totalPages:
        (current.format === 'pdf' || current.format === 'cbz' || current.format === 'cbr') &&
        totalDuration &&
        totalDuration > 0
          ? Math.round(totalDuration)
          : current.totalPages,
      currentCfi: cfi ?? current.currentCfi,
      currentAudioTime: current.format === 'audio' ? pageOrTime : current.currentAudioTime,
      totalAudioDuration:
        current.format === 'audio' && totalDuration && totalDuration > 0
          ? Math.round(totalDuration)
          : current.totalAudioDuration
    };

    selectedBookRef.current = updated;
    setSelectedBook(prev => (prev && prev.id === updated.id ? updated : prev));
    setBooks(prev => prev.map(b => (b.id === updated.id ? updated : b)));
    await saveBook(updated);

    // Log habit reading minute at most once every 60 seconds so audio playback never spams IndexedDB
    const now = Date.now();
    if (now - lastHabitLogMsRef.current >= 60_000) {
      lastHabitLogMsRef.current = now;
      await logReadingSession(1, current.format === 'audio' ? 0 : 1, current.title);
      const logs = await getHabitLogs();
      setHabitLogs(logs);
    }
  }, []);

  // Cache up to 3 spoiler-free hooks from the last few pages read directly on Book metadata
  const handleCacheBookQuotes = useCallback(async (bookId: string, quotes: BookQuoteSnippet[]) => {
    if (!quotes.length) return;
    const target =
      (selectedBookRef.current?.id === bookId ? selectedBookRef.current : null) ||
      booksRef.current.find(b => b.id === bookId);
    if (!target) return;
    const prevKey = (target.recentQuotes || []).map(q => q.text).join('|');
    const nextKey = quotes.map(q => q.text).join('|');
    if (prevKey === nextKey) return;
    const updated: Book = { ...target, recentQuotes: quotes.slice(0, 3) };
    if (selectedBookRef.current?.id === bookId) {
      selectedBookRef.current = updated;
      setSelectedBook(prev => (prev && prev.id === bookId ? updated : prev));
    }
    setBooks(prev => prev.map(b => (b.id === bookId ? updated : b)));
    await saveBook(updated);
  }, []);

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
    a.download = `Lunaris-Vault-Backup-${getLocalTodayIso()}.zip`;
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
      links: ['Obsidian Vault', 'Habit Meter'],
      backlinks: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    await handleSaveNote(dailyNote);
    setSelectedNote(dailyNote);
    setActiveView('note-editor');
  }, [habitStats, habitGoal, handleSaveNote]);

  // Turso Encrypted Push Sync (Notes, Habits, Book Metadata + Queued AES-256-GCM Binary Chunks)
  const handleSyncTurso = useCallback(async (url: string, token: string, passphrase: string) => {
    try {
      const client = getTursoClient(url, token);
      await initTursoSchema(client);
      const localTombstones = await getSyncTombstones();
      for (const deletedBookId of Object.keys(localTombstones.deletedBookIds)) {
        await deleteBookFromTurso(client, deletedBookId).catch(() => {});
      }
      for (const deletedHighlightId of Object.keys(localTombstones.deletedHighlightIds)) {
        await deleteHighlightFromTurso(client, deletedHighlightId).catch(() => {});
      }
      const noteCount = await syncNotesToTurso(client, notes, passphrase);
      const bookCount = await syncBooksToTurso(client, books, passphrase);
      const habitCount = await syncHabitsToTurso(client, Object.values(habitLogs), passphrase);
      await syncHighlightsToTurso(client, allHighlights, passphrase);
      const localRssState = await buildRssSyncState();
      await syncWritingStateToTurso(
        client,
        {
          entries: writingEntries,
          profile: writingProfile,
          wisdom: wisdomStateRef.current,
          notifications: settingsRef.current.notifications,
          podcasts: podcastEpisodesRef.current.map(({ hasLocalAudio: _h, ...rest }) => rest),
          rss: localRssState,
          tombstones: localTombstones,
        },
        passphrase
      );

      // Detect which non-demo books still need encrypted binary chunks uploaded
      const syncedIds = await getSyncedBookIdsFromTurso(client);
      const booksNeedingBinarySync = books.filter(
        b => !b.id.startsWith('demo-') && !syncedIds.has(b.id)
      );

      // Update local state for already-synced books
      if (syncedIds.size > 0) {
        const updatedBooks = books.map(b =>
          syncedIds.has(b.id) ? { ...b, cloudSyncStatus: 'synced' as const, cloudSyncProgress: 100 } : b
        );
        setBooks(updatedBooks);
        await saveBooksList(updatedBooks);
      }

      // Queue background AES-256-GCM chunked binary uploads (non-blocking, pausable & resumable)
      if (booksNeedingBinarySync.length > 0) {
        settingsRef.current = {
          ...settingsRef.current,
          tursoUrl: url,
          tursoAuthToken: token,
          encryptionPassphrase: passphrase
        };
        enqueueTursoEncryptedUpload(booksNeedingBinarySync);
      }

      setIsTursoConnected(true);
      return {
        success: true,
        message:
          booksNeedingBinarySync.length > 0
            ? `Pushed ${noteCount} notes, ${bookCount} books, ${allHighlights.length} highlights, ${habitCount} habit days & ${writingEntries.length} Solis drafts. Encrypting ${booksNeedingBinarySync.length} book files in background!`
            : `All ${noteCount} notes, ${bookCount} books, ${allHighlights.length} highlights, ${habitCount} habit days & ${writingEntries.length} Solis drafts are synced to Turso!`
      };
    } catch (err: any) {
      console.error('Turso sync error:', err);
      return { success: false, message: `Turso sync error: ${err.message || 'Check database URL and token'}` };
    }
  }, [notes, books, allHighlights, habitLogs, writingEntries, writingProfile, enqueueTursoEncryptedUpload]);

  // Turso Encrypted Pull Sync (Re-links connected series & marks cloud-backed books for on-demand decryption)
  const handlePullTurso = useCallback(async (url: string, token: string, passphrase: string) => {
    try {
      const client = getTursoClient(url, token);
      await initTursoSchema(client);
      const [pulledNotes, pulledBooks, pulledHabits, pulledHighlights, syncedBookIds, pulledWriting] = await Promise.all([
        fetchNotesFromTurso(client, passphrase),
        fetchBooksFromTurso(client, passphrase),
        fetchHabitsFromTurso(client, passphrase),
        fetchHighlightsFromTurso(client, passphrase),
        getSyncedBookIdsFromTurso(client),
        fetchWritingStateFromTurso(client, passphrase)
      ]);

      const localTombstones = await getSyncTombstones();
      const mergedTombstones = {
        deletedBookIds: { ...localTombstones.deletedBookIds, ...(pulledWriting?.tombstones?.deletedBookIds || {}) },
        deletedHighlightIds: { ...localTombstones.deletedHighlightIds, ...(pulledWriting?.tombstones?.deletedHighlightIds || {}) },
        deletedPodcastIds: { ...(localTombstones.deletedPodcastIds || {}), ...(pulledWriting?.tombstones?.deletedPodcastIds || {}) },
        deletedFeedIds: { ...(localTombstones.deletedFeedIds || {}), ...(pulledWriting?.tombstones?.deletedFeedIds || {}) },
      };
      await saveSyncTombstones(mergedTombstones);

      const liveBooks = pulledBooks.filter(b => !(b.id in mergedTombstones.deletedBookIds));
      const flaggedBooks = connectSeriesEpisodes(
        liveBooks.map(b => ({
          ...b,
          cloudSyncStatus: syncedBookIds.has(b.id) ? ('synced' as const) : b.cloudSyncStatus || 'local',
          cloudSyncProgress: syncedBookIds.has(b.id) ? 100 : b.cloudSyncProgress
        }))
      );

      for (const n of pulledNotes) await dbSaveNote(n);
      await saveBooksList(flaggedBooks);

      setNotes(pulledNotes);
      setBooks(flaggedBooks);

      const liveHighlights = pulledHighlights.filter(
        h => !(h.id in mergedTombstones.deletedHighlightIds) && !(h.bookId in mergedTombstones.deletedBookIds)
      );
      await dbReplaceAllHighlights(liveHighlights);
      setAllHighlights(liveHighlights);
      if (selectedBookRef.current) {
        setHighlights(liveHighlights.filter(h => h.bookId === selectedBookRef.current?.id));
      }

      const habitMap: Record<string, HabitDayLog> = {};
      for (const h of pulledHabits) habitMap[h.date] = h;
      await saveHabitLogs(habitMap);
      setHabitLogs(habitMap);

      if (pulledWriting) {
        await dbSaveWritingEntries(pulledWriting.entries);
        await dbSaveWritingProfile(pulledWriting.profile);
        setWritingEntries(pulledWriting.entries);
        setWritingProfile(pulledWriting.profile);
        if (pulledWriting.podcasts || pulledWriting.tombstones?.deletedPodcastIds) {
          const mergedPods = mergePodcastLists(
            podcastEpisodesRef.current,
            pulledWriting.podcasts,
            mergedTombstones.deletedPodcastIds || {}
          );
          await dbSavePodcastEpisodes(mergedPods);
          podcastEpisodesRef.current = mergedPods;
          setPodcastEpisodes(mergedPods);
        }
        if (pulledWriting.rss || pulledWriting.tombstones?.deletedFeedIds) {
          const localRss = await buildRssSyncState();
          const mergedRss = mergeRssSyncState(
            { ...localRss, deletedFeedIds: mergedTombstones.deletedFeedIds },
            pulledWriting.rss
          );
          await applyMergedRssSyncState(mergedRss);
        }
        if (pulledWriting.wisdom) {
          const mergedWisdom = mergeWisdomStates(wisdomStateRef.current, pulledWriting.wisdom);
          wisdomStateRef.current = mergedWisdom;
          setWisdomState(mergedWisdom);
          await dbSaveWisdomState(mergedWisdom);
        }
        if (pulledWriting.notifications) {
          const nextCfg = {
            ...settingsRef.current,
            notifications: normalizeNotificationPrefs(pulledWriting.notifications),
          };
          settingsRef.current = nextCfg;
          setSettings(nextCfg);
          await dbSaveSettings(nextCfg);
        }
      }

      setIsTursoConnected(true);
      return {
        success: true,
        message: `Decrypted ${pulledNotes.length} notes, ${flaggedBooks.length} books (${syncedBookIds.size} encrypted in cloud), ${pulledHighlights.length} highlights, ${pulledHabits.length} habit days & ${pulledWriting?.entries.length || 0} Solis drafts from Turso.`
      };
    } catch (err: any) {
      console.error('Turso pull error:', err);
      return { success: false, message: `Turso pull error: ${err.message || 'Incorrect passphrase or database credentials'}` };
    }
  }, []);

  // Offline Zero-Server Encrypted .vaultsync File Export (AirDrop / Email / Files transfer)
  const handleExportVaultSyncFile = useCallback(async (passphrase: string) => {
    const bundle = {
      version: 1,
      exportedAt: Date.now(),
      notes,
      books,
      habitLogs,
      cards,
      writingEntries,
      writingProfile
    };
    const encrypted = await workerEncryptData(bundle, passphrase);
    const envelope = {
      format: 'obsidian-vaultsync',
      version: 1,
      exportedAt: bundle.exportedAt,
      payload: encrypted
    };
    const blob = new Blob([JSON.stringify(envelope)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `obsidian-vault-${getLocalTodayIso()}.vaultsync`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [notes, books, habitLogs, cards, writingEntries, writingProfile]);

  // Offline Zero-Server Encrypted .vaultsync File Import
  const handleImportVaultSyncFile = useCallback(
    async (file: File, passphrase: string): Promise<{ success: boolean; message: string }> => {
      try {
        const rawText = await file.text();
        const parsed = JSON.parse(rawText);
        const encryptedPayload = parsed?.payload ?? parsed;
        if (!encryptedPayload?.ciphertext || !encryptedPayload?.iv || !encryptedPayload?.salt) {
          return { success: false, message: 'Invalid .vaultsync file format.' };
        }

        const decrypted = await workerDecryptData<{
          notes?: VaultNote[];
          books?: Book[];
          habitLogs?: Record<string, HabitDayLog>;
          cards?: Flashcard[];
          writingEntries?: WritingEntry[];
          writingProfile?: WritingProfile;
        }>(encryptedPayload, passphrase);

        // 1. Merge Notes
        const mergedNotesMap = new Map<string, VaultNote>(notes.map(n => [n.id, n]));
        for (const n of decrypted.notes || []) {
          mergedNotesMap.set(n.id, n);
          await dbSaveNote(n);
        }
        const mergedNotes = Array.from(mergedNotesMap.values());
        setNotes(mergedNotes);

        // 2. Merge Books & reconnect series episodes
        const mergedBooksMap = new Map<string, Book>(booksRef.current.map(b => [b.id, b]));
        for (const b of decrypted.books || []) {
          mergedBooksMap.set(b.id, b);
        }
        const linkedBooks = connectSeriesEpisodes(Array.from(mergedBooksMap.values()));
        await saveBooksList(linkedBooks);
        setBooks(linkedBooks);

        // 3. Merge Habit Logs
        const mergedHabits: Record<string, HabitDayLog> = {
          ...habitLogs,
          ...(decrypted.habitLogs || {})
        };
        await saveHabitLogs(mergedHabits);
        setHabitLogs(mergedHabits);

        // 4. Merge Flashcards
        const mergedCardsMap = new Map<string, Flashcard>(cards.map(c => [c.id, c]));
        for (const c of decrypted.cards || []) {
          mergedCardsMap.set(c.id, c);
        }
        const mergedCards = Array.from(mergedCardsMap.values());
        await dbSaveFlashcards(mergedCards);
        setCards(mergedCards);

        // 5. Merge Atelier Writing Studio entries & profile
        const mergedWritingMap = new Map<string, WritingEntry>(writingEntries.map(e => [e.id, e]));
        for (const e of decrypted.writingEntries || []) {
          mergedWritingMap.set(e.id, e);
        }
        const mergedWriting = Array.from(mergedWritingMap.values());
        await dbSaveWritingEntries(mergedWriting);
        setWritingEntries(mergedWriting);

        if (decrypted.writingProfile && decrypted.writingProfile.totalXp >= writingProfile.totalXp) {
          await dbSaveWritingProfile(decrypted.writingProfile);
          setWritingProfile(decrypted.writingProfile);
        }

        if (linkedBooks.length > 0 && !selectedBookRef.current) {
          setSelectedBook(linkedBooks[0]);
        }

        return {
          success: true,
          message: `Imported ${decrypted.notes?.length || 0} notes, ${decrypted.books?.length || 0} books, ${Object.keys(decrypted.habitLogs || {}).length} habit days, ${decrypted.cards?.length || 0} flashcards, and ${decrypted.writingEntries?.length || 0} Atelier drafts.`
        };
      } catch (err: any) {
        console.error('VaultSync import error:', err);
        return {
          success: false,
          message: 'Could not decrypt .vaultsync file. Check your passphrase and try again.'
        };
      }
    },
    [notes, habitLogs, cards, writingEntries, writingProfile]
  );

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
    const activeBook = selectedBookRef.current;
    if (!activeBook) return;
    setTranscripts(prev => {
      const currentTranscript = prev[activeBook.id] || {
        id: `tr-${activeBook.id}`,
        bookId: activeBook.id,
        format: 'json' as const,
        cues: []
      };
      const updated: AudiobookTranscript = {
        ...currentTranscript,
        cues: mergeTranscriptCues(currentTranscript.cues, [cue])
      };
      void dbSaveTranscript(updated);
      return { ...prev, [activeBook.id]: updated };
    });
  }, []);

  const handleMergeTranscriptCues = useCallback(async (incomingCues: TranscriptCue[], replaceAll = false) => {
    const activeBook = selectedBookRef.current;
    if (!activeBook) return;
    setTranscripts(prev => {
      const currentTranscript = prev[activeBook.id] || {
        id: `tr-${activeBook.id}`,
        bookId: activeBook.id,
        format: 'json' as const,
        cues: []
      };
      const nextCues = replaceAll
        ? [...incomingCues].sort((a, b) => a.startTime - b.startTime)
        : mergeTranscriptCues(currentTranscript.cues, incomingCues);
      const updated: AudiobookTranscript = {
        ...currentTranscript,
        cues: nextCues
      };
      void dbSaveTranscript(updated);
      return { ...prev, [activeBook.id]: updated };
    });
  }, []);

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
      } else if ((e.ctrlKey || e.metaKey) && e.key === '1') {
        e.preventDefault();
        handleGoHomeToLibrary();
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
        handleOpenWriterApp();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleCreateNote();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleCreateNote, handleGoHomeToLibrary, handleOpenWriterApp, isImmersiveReading, toggleImmersiveReading]);

  // PWA Install availability (modern Web Install API + beforeinstallprompt fallback)
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [isPwaInstallable, setIsPwaInstallable] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) return;

    if ('install' in navigator && typeof (navigator as Navigator & { install?: () => Promise<void> }).install === 'function') {
      setIsPwaInstallable(true);
    }
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
      setIsPwaInstallable(true);
    };
    const onInstalled = () => {
      setIsPwaInstallable(false);
      setDeferredInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstallPwa = useCallback(async () => {
    try {
      const navWithInstall = navigator as Navigator & { install?: () => Promise<void> };
      if (typeof navWithInstall.install === 'function') {
        await navWithInstall.install();
        setIsPwaInstallable(false);
        return;
      }
      if (deferredInstallPrompt?.prompt) {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice?.outcome === 'accepted') setIsPwaInstallable(false);
        setDeferredInstallPrompt(null);
      }
    } catch {
      // Ignore user cancellation
    }
  }, [deferredInstallPrompt]);

  const hasVaultContent = books.length > 0 || notes.length > 0 || writingEntries.length > 0;

  const lunarisMenuItems = useMemo<OverflowMenuItem[]>(() => {
    const items: OverflowMenuItem[] = [
      {
        type: 'item',
        id: 'device-sync',
        label: 'Device Sync (QR / Code)',
        icon: <Smartphone className="w-3.5 h-3.5 text-cyan-400" />,
        badge: isTursoConnected ? 'Synced' : undefined,
        onSelect: () => setIsDeviceSyncModalOpen(true),
      },
      {
        type: 'item',
        id: 'ask-book',
        label: 'Ask this Book (AI)',
        icon: <Sparkles className="w-3.5 h-3.5 text-purple-400" />,
        onSelect: () => {
          if (!selectedBook && books.length > 0) setSelectedBook(books[0]);
          setIsAskBookOpen(true);
        },
      },
      {
        type: 'item',
        id: 'command-palette',
        label: 'Command Palette',
        icon: <Command className="w-3.5 h-3.5" />,
        hint: '⌘K',
        onSelect: () => setIsCommandPaletteOpen(true),
      },
      { type: 'separator', id: 'sep-prefs' },
      {
        type: 'item',
        id: 'settings',
        label: 'Settings & Themes',
        icon: <Settings className="w-3.5 h-3.5" />,
        onSelect: () => setIsSettingsModalOpen(true),
      },
      {
        type: 'item',
        id: 'demo-data',
        label: hasVaultContent ? 'Reload Demo Library' : 'Load Demo Library',
        icon: <BookOpen className="w-3.5 h-3.5 text-purple-400" />,
        onSelect: handleLoadDemoData,
      },
      {
        type: 'item',
        id: 'tour',
        label: 'Interactive Tour',
        icon: <HelpCircle className="w-3.5 h-3.5" />,
        onSelect: () => setIsTourOpen(true),
      },
    ];

    if (isPwaInstallable) {
      items.push({
        type: 'item',
        id: 'install-pwa',
        label: 'Install Lunaris PWA',
        icon: <Download className="w-3.5 h-3.5 text-emerald-400" />,
        accent: true,
        onSelect: handleInstallPwa,
      });
    }

    if (hasVaultContent) {
      items.push(
        { type: 'separator', id: 'sep-danger' },
        {
          type: 'item',
          id: 'clear-slate',
          label: 'Clear Slate',
          icon: <Trash2 className="w-3.5 h-3.5 text-rose-400" />,
          danger: true,
          onSelect: () => setIsClearSlateModalOpen(true),
        }
      );
    }
    return items;
  }, [books, handleInstallPwa, handleLoadDemoData, hasVaultContent, isPwaInstallable, isTursoConnected, selectedBook]);

  // Sort books by user's selected Library sort preference (defaulting to remembered last-opened + most recently read)
  const orderedBooks = useMemo(
    () => sortBooks(books, librarySortField, librarySortDir, lastOpenedBookId),
    [books, librarySortField, librarySortDir, lastOpenedBookId]
  );

  interface LibraryDisplayEntry {
    key: string;
    primaryBook: Book;
    parts: Book[];
    isGrouped: boolean;
    isLastOpened: boolean;
    displayTitle: string;
    unifiedProgress: number;
    readingStatus: ReadingStatus;
    isFavorite: boolean;
    totalDurationSec: number;
    maxAddedAt: number;
    maxLastReadAt: number;
    isProcessingAny: boolean;
    minUploadProgress: number;
    cloudState: 'synced' | 'syncing' | 'local';
  }

  // Build format-filtered, optionally grouped + sorted Library entries before applying status/favorites pills
  const libraryEntriesByFormat = useMemo<LibraryDisplayEntry[]>(() => {
    const filtered = orderedBooks.filter((book) => {
      if (libraryFilter === 'all') return true;
      if (libraryFilter === 'series') return !!book.seriesTitle;
      return book.format === libraryFilter;
    });

    const entries: LibraryDisplayEntry[] = [];

    if (!groupSeriesInLibrary) {
      for (const b of filtered) {
        entries.push({
          key: b.id,
          primaryBook: b,
          parts: [b],
          isGrouped: false,
          isLastOpened: Boolean(lastOpenedBookId && b.id === lastOpenedBookId),
          displayTitle: b.title,
          unifiedProgress: b.progress || 0,
          readingStatus: getEffectiveReadingStatus(b),
          isFavorite: Boolean(b.isFavorite),
          totalDurationSec: b.totalAudioDuration || 0,
          maxAddedAt: b.addedAt || 0,
          maxLastReadAt: b.lastReadAt || b.addedAt || 0,
          isProcessingAny: Boolean(b.isProcessing),
          minUploadProgress: b.uploadProgress || 0,
          cloudState:
            b.cloudSyncStatus === 'synced'
              ? 'synced'
              : b.cloudSyncStatus === 'syncing'
              ? 'syncing'
              : 'local',
        });
      }
      return entries;
    }

    const groupMap = new Map<string, Book[]>();
    const seenKeys = new Set<string>();

    for (const b of filtered) {
      const gKey = b.seriesTitle
        ? `${b.format}:${normalizeSeriesKey(b.seriesTitle)}`
        : `single:${b.id}`;
      const arr = groupMap.get(gKey) || [];
      arr.push(b);
      groupMap.set(gKey, arr);
    }

    for (const b of filtered) {
      const gKey = b.seriesTitle
        ? `${b.format}:${normalizeSeriesKey(b.seriesTitle)}`
        : `single:${b.id}`;
      if (seenKeys.has(gKey)) continue;
      seenKeys.add(gKey);

      const parts = [...(groupMap.get(gKey) || [b])].sort((a, c) => {
        const sA = a.seasonNumber || 1;
        const sC = c.seasonNumber || 1;
        if (sA !== sC) return sA - sC;
        const eA = a.episodeNumber ?? Number.MAX_SAFE_INTEGER;
        const eC = c.episodeNumber ?? Number.MAX_SAFE_INTEGER;
        if (eA !== eC) return eA - eC;
        return compareNatural(a.originalFileName || a.title, c.originalFileName || c.title);
      });

      const isGrouped = parts.length > 1;
      const rememberedPart = lastOpenedBookId
        ? parts.find((p) => p.id === lastOpenedBookId)
        : undefined;
      // Prefer the remembered last-opened part, else most active unfinished part, else part #1
      const activePart =
        rememberedPart ||
        parts.find((p) => (p.progress || 0) > 0.01 && (p.progress || 0) < 0.97) ||
        parts.find((p) => (p.progress || 0) < 0.97) ||
        parts[0];

      let totalDur = 0;
      let elapsedDur = 0;
      let avgProg = 0;
      if (activePart.format === 'audio') {
        for (const p of parts) {
          const d = p.totalAudioDuration || 300;
          totalDur += d;
          elapsedDur += Math.min(d, p.currentAudioTime || (p.progress || 0) * d);
        }
        avgProg = totalDur > 0 ? elapsedDur / totalDur : 0;
      } else {
        avgProg = parts.reduce((acc, p) => acc + (p.progress || 0), 0) / parts.length;
      }

      const isProcessingAny = parts.some((p) => p.isProcessing);
      const minUploadProgress = isProcessingAny
        ? Math.round(
            parts.reduce((acc, p) => acc + (p.isProcessing ? p.uploadProgress || 0 : 100), 0) /
              parts.length
          )
        : 100;

      const allSynced = parts.every((p) => p.cloudSyncStatus === 'synced');
      const anySyncing = parts.some((p) => p.cloudSyncStatus === 'syncing');
      const maxAddedAt = parts.reduce((m, p) => Math.max(m, p.addedAt || 0), 0);
      const maxLastReadAt = parts.reduce((m, p) => Math.max(m, p.lastReadAt || p.addedAt || 0), 0);

      entries.push({
        key: isGrouped ? `grp-${gKey}` : activePart.id,
        primaryBook: activePart,
        parts,
        isGrouped,
        isLastOpened: Boolean(rememberedPart),
        displayTitle: isGrouped ? activePart.seriesTitle || activePart.title : activePart.title,
        unifiedProgress: avgProg,
        readingStatus: getGroupReadingStatus(parts, avgProg),
        isFavorite: parts.some((p) => Boolean(p.isFavorite)),
        totalDurationSec: totalDur,
        maxAddedAt,
        maxLastReadAt,
        isProcessingAny,
        minUploadProgress,
        cloudState: allSynced ? 'synced' : anySyncing ? 'syncing' : 'local',
      });
    }

    if (entries.length > 1) {
      entries.sort((a, b) =>
        compareSortableLibraryItems(
          {
            id: a.primaryBook.id,
            title: a.displayTitle,
            author: a.primaryBook.author,
            format: a.primaryBook.format,
            addedAt: a.maxAddedAt,
            lastReadAt: a.maxLastReadAt,
            progress: a.unifiedProgress,
            seriesTitle: a.primaryBook.seriesTitle,
            seasonNumber: a.primaryBook.seasonNumber,
            episodeNumber: a.primaryBook.episodeNumber,
            isLastOpened: a.isLastOpened,
          },
          {
            id: b.primaryBook.id,
            title: b.displayTitle,
            author: b.primaryBook.author,
            format: b.primaryBook.format,
            addedAt: b.maxAddedAt,
            lastReadAt: b.maxLastReadAt,
            progress: b.unifiedProgress,
            seriesTitle: b.primaryBook.seriesTitle,
            seasonNumber: b.primaryBook.seasonNumber,
            episodeNumber: b.primaryBook.episodeNumber,
            isLastOpened: b.isLastOpened,
          },
          librarySortField,
          librarySortDir,
          lastOpenedBookId
        )
      );
    }

    return entries;
  }, [orderedBooks, libraryFilter, groupSeriesInLibrary, lastOpenedBookId, librarySortField, librarySortDir]);

  const libraryStatusCounts = useMemo(
    () => ({
      all: libraryEntriesByFormat.length,
      reading: libraryEntriesByFormat.filter((e) => e.readingStatus === 'reading').length,
      'want-to-read': libraryEntriesByFormat.filter((e) => e.readingStatus === 'want-to-read').length,
      finished: libraryEntriesByFormat.filter((e) => e.readingStatus === 'finished').length,
      favorites: libraryEntriesByFormat.filter((e) => e.isFavorite).length,
    }),
    [libraryEntriesByFormat]
  );

  const libraryDisplayEntries = useMemo(() => {
    if (libraryStatusFilter === 'all') return libraryEntriesByFormat;
    if (libraryStatusFilter === 'favorites') return libraryEntriesByFormat.filter((e) => e.isFavorite);
    return libraryEntriesByFormat.filter((e) => e.readingStatus === libraryStatusFilter);
  }, [libraryEntriesByFormat, libraryStatusFilter]);

  // Apply dynamic Library sort with scoped/document View Transition fallback, reduced-motion check, and single SR announcement
  const applyLibrarySortChange = useCallback(
    (nextField: BookSortField, nextDir: BookSortDirection) => {
      saveBookSortPreference(nextField, nextDir);

      const updateOrder = () => {
        flushSync(() => {
          setLibrarySortField(nextField);
          setLibrarySortDir(nextDir);
        });
      };

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const shouldAnimate =
        activeView === 'library' &&
        !prefersReducedMotion &&
        libraryDisplayEntries.length > 1 &&
        libraryDisplayEntries.length <= 120;

      if (shouldAnimate && typeof document !== 'undefined') {
        type ViewTransitionHost = { startViewTransition?: (cb: () => void) => unknown };
        const gridHost = libraryGridRef.current as (HTMLDivElement & ViewTransitionHost) | null;
        const docHost = document as Document & ViewTransitionHost;
        if (typeof gridHost?.startViewTransition === 'function') {
          gridHost.startViewTransition(updateOrder);
        } else if (typeof docHost.startViewTransition === 'function') {
          docHost.startViewTransition(updateOrder);
        } else {
          setLibrarySortField(nextField);
          setLibrarySortDir(nextDir);
        }
      } else {
        setLibrarySortField(nextField);
        setLibrarySortDir(nextDir);
      }

      const itemCount = activeView === 'library' ? libraryDisplayEntries.length : books.length;
      setSortAnnouncement(describeSortOrder(nextField, nextDir, itemCount));
    },
    [activeView, books.length, libraryDisplayEntries.length]
  );

  const handleChangeLibrarySortField = useCallback(
    (nextField: BookSortField) => {
      applyLibrarySortChange(nextField, getDefaultSortDirection(nextField));
    },
    [applyLibrarySortChange]
  );

  const handleToggleLibrarySortDir = useCallback(() => {
    applyLibrarySortChange(librarySortField, librarySortDir === 'asc' ? 'desc' : 'asc');
  }, [applyLibrarySortChange, librarySortField, librarySortDir]);

  const readingSuggestions = useMemo(
    () =>
      buildReadingSuggestions({
        books: orderedBooks,
        lastOpenedBookId: lastOpenedBookId || selectedBook?.id || null,
        phase: timePhase,
        nowMs: clientNowMs || undefined,
      }),
    [orderedBooks, lastOpenedBookId, selectedBook?.id, timePhase, clientNowMs]
  );

  if (!isLoaded) {
    return (
      <div className="h-[100dvh] w-[100dvw] flex items-center justify-center bg-[#111119] text-purple-300 font-mono text-sm">
        <div className="flex flex-col items-center gap-3.5">
          <LunarisLogo className="w-12 h-12 animate-pulse" />
          <span className="tracking-wide">Opening Lunaris ☾ — Night Reading &amp; Messy Vault...</span>
        </div>
      </div>
    );
  }

  const isReadingActive =
    activeView === 'reader' || activeView === 'split-reader-note' || activeView === 'audio-transcripts';

  return (
    <div className="h-[100dvh] w-[100dvw] flex flex-col bg-[var(--bg-primary)] overflow-hidden">
      {/* Unified Single Topbar (Exact Twin Architecture with Solis) */}
      {!isImmersiveReading && (
        <header className="min-h-12 safe-top bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] px-2.5 sm:px-4 grid grid-cols-[1fr_auto] md:grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs select-none shrink-0 z-20">
          {/* Left: Sidebar Drawer Toggle + Lunaris Identity */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setIsLeftSidebarOpen(!isLeftSidebarOpen)}
              className="touch-target md:min-w-0 md:min-h-0 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] shrink-0 flex items-center justify-center transition-colors"
              title={isLeftSidebarOpen ? 'Hide Sidebar' : 'Show Sidebar'}
              aria-label={isLeftSidebarOpen ? 'Hide Sidebar' : 'Show Sidebar'}
            >
              {isLeftSidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleGoHomeToLibrary}
              className="touch-target md:min-w-0 md:min-h-0 flex items-center gap-2 min-w-0 px-1 py-1 rounded-lg hover:bg-[var(--bg-tertiary)]/60 focus-visible:outline-2 focus-visible:outline-[var(--accent)] transition-colors"
              aria-label="Lunaris Home"
            >
              <LunarisLogo className="w-7 h-7 shrink-0 shadow-sm rounded-xl" />
              <span className="font-bold text-sm text-[var(--text-normal)] tracking-tight truncate">
                Lunaris
              </span>
            </button>
          </div>

          {/* Center (Desktop md+ only — mobile uses the 4-tab bottom nav, zero duplication) */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-1 bg-[var(--bg-primary)]/80 p-0.5 rounded-xl border border-[var(--border-subtle)]"
          >
            <button
              type="button"
              aria-current={primaryHub === 'reader' ? 'page' : undefined}
              onClick={handleGoHomeToLibrary}
              className={`topbar-nav-tab px-3 py-1 rounded-lg text-xs flex items-center gap-1.5 transition-colors ${
                primaryHub === 'reader'
                  ? 'bg-[var(--bg-secondary)] text-purple-300 shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Library</span>
            </button>

            <button
              type="button"
              aria-current={primaryHub === 'vault' ? 'page' : undefined}
              onClick={() => {
                setPrimaryHub('vault');
                if (activeView !== 'highlights') {
                  setActiveView('note-editor');
                }
              }}
              className={`topbar-nav-tab px-3 py-1 rounded-lg text-xs flex items-center gap-1.5 transition-colors ${
                primaryHub === 'vault'
                  ? 'bg-[var(--bg-secondary)] text-purple-300 shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Vault</span>
            </button>

            <button
              type="button"
              aria-current={primaryHub === 'growth' ? 'page' : undefined}
              onClick={() => {
                setPrimaryHub('growth');
                if (activeView !== 'flashcards' && activeView !== 'inspirations') {
                  setActiveView('habits');
                }
              }}
              className={`topbar-nav-tab px-3 py-1 rounded-lg text-xs flex items-center gap-1.5 transition-colors ${
                primaryHub === 'growth'
                  ? 'bg-[var(--bg-secondary)] text-amber-400 shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Growth</span>
            </button>
          </nav>

          {/* Right: Calm Controls (+ Upload + Search + Bell + ⋯ OverflowMenu + Solis ↗ on desktop) */}
          <div className="flex items-center justify-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent)] hover:opacity-90 text-white shadow-xs transition-all"
              title="Upload Books, Audiobooks, Comics, or Notes"
              aria-label="Upload Content"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Upload</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSpotlightOpen(true)}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
              title="Search Vault (Ctrl+Shift+F)"
              aria-label="Search Vault"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
            </button>

            <NotificationBell
              appName="Lunaris"
              items={notificationsInbox}
              prefs={settings.notifications}
              onSelectItem={(item) => {
                const next = notificationsInboxRef.current.map((n) =>
                  n.id === item.id ? { ...n, read: true } : n
                );
                notificationsInboxRef.current = next;
                setNotificationsInbox(next);
                void dbSaveNotificationsInbox(next);
                const action = item.action;
                if (!action) return;
                if (action.kind === 'highlights') {
                  setPrimaryHub('vault');
                  setActiveView('highlights');
                } else if (action.kind === 'wisdom') {
                  setPrimaryHub('growth');
                  setActiveView('inspirations');
                } else if (action.kind === 'flashcards') {
                  setPrimaryHub('growth');
                  setActiveView('flashcards');
                } else if (action.kind === 'habits') {
                  setPrimaryHub('growth');
                  setActiveView('habits');
                } else if (action.kind === 'studio') {
                  setPrimaryHub('writing');
                  setActiveView('writing-studio');
                } else if (action.kind === 'book') {
                  const target = books.find((b) => b.id === action.bookId);
                  if (target) handleSelectBook(target);
                } else if (action.kind === 'solis-reflect') {
                  handleReflectInSolis(action.reflection);
                }
              }}
              onMarkAllRead={() => {
                const next = notificationsInboxRef.current.map((n) => ({ ...n, read: true }));
                notificationsInboxRef.current = next;
                setNotificationsInbox(next);
                void dbSaveNotificationsInbox(next);
              }}
              onClearAll={() => {
                notificationsInboxRef.current = [];
                setNotificationsInbox([]);
                void dbSaveNotificationsInbox([]);
              }}
              onEnableOsAlerts={handleEnableOsAlerts}
              onOpenSettings={() => setIsSettingsModalOpen(true)}
            />

            <OverflowMenu
              label="Lunaris tools and settings"
              items={lunarisMenuItems}
              statusDot={isTursoConnected ? 'synced' : 'none'}
            />

            <button
              type="button"
              onClick={handleOpenWriterApp}
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-950/60 hover:bg-amber-900/60 border border-amber-600/40 text-amber-200 font-semibold text-xs shadow-xs transition-all"
              title="Open Solis — Sunlit Atelier Writer PWA (auto-synced via shared Turso Cloud)"
            >
              <SolisLogo className="w-4 h-4 shrink-0" />
              <span>Solis</span>
              <ExternalLink className="w-3 h-3 shrink-0 text-amber-300" aria-hidden="true" />
            </button>
          </div>
        </header>
      )}

      {/* Primary Workspace Row */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Left Collapsible Sidebar (Slide-over drawer on mobile, static rail on md+) */}
        {!isImmersiveReading && isLeftSidebarOpen && (
          <div
            className="fixed inset-0 z-40 flex bg-black/60 backdrop-blur-xs md:static md:inset-auto md:z-auto md:bg-transparent md:backdrop-blur-none"
            onClick={() => setIsLeftSidebarOpen(false)}
          >
            <div className="h-full flex" onClick={(e) => e.stopPropagation()}>
              <LeftSidebar
                books={orderedBooks}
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
                onOpenImportModal={() => {
                  if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 768px)').matches) {
                    setIsLeftSidebarOpen(false);
                  }
                  setIsImportModalOpen(true);
                }}
                onCloseMobile={() => setIsLeftSidebarOpen(false)}
                sortField={librarySortField}
                sortDirection={librarySortDir}
                onChangeSortField={handleChangeLibrarySortField}
                onToggleSortDirection={handleToggleLibrarySortDir}
              />
            </div>
          </div>
        )}

        {/* Central Panes */}
        <main className="flex-1 min-w-0 flex flex-col h-full bg-[var(--surface-pane)] overflow-hidden relative">
          {/* Contextual Slim Sub-Bar 1: Active Reader Tools (ONLY when a book is open & not in Focus Mode) */}
          {!isImmersiveReading && isReadingActive && (
            <div className="min-h-11 sm:min-h-9 bg-[var(--bg-primary)]/90 border-b border-[var(--border-subtle)] px-2 sm:px-4 flex items-center justify-between gap-2 text-xs select-none shrink-0 z-10">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={handleGoHomeToLibrary}
                  className="touch-target sm:min-w-0 sm:min-h-0 flex items-center justify-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-lg text-[var(--text-normal)] sm:text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] shrink-0 transition-colors font-medium"
                  aria-label="Back to Library"
                >
                  <ArrowLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                  <span className="sm:hidden">Home</span>
                  <span className="hidden sm:inline">Library</span>
                </button>
                {selectedBook && (
                  <span className="text-xs font-medium text-[var(--text-normal)] truncate max-w-[130px] sm:max-w-[260px]">
                    {selectedBook.title}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
                <div className="flex items-center bg-[var(--bg-secondary)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => {
                      const nextView = selectedBook?.format === 'audio' ? 'audio-transcripts' : 'reader';
                      setActiveView(nextView);
                      if (selectedBook) {
                        void saveLastOpenedBook({
                          bookId: selectedBook.id,
                          openedAt: Date.now(),
                          lastView: nextView,
                          bookTitle: selectedBook.title
                        });
                      }
                    }}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                      activeView === 'reader'
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                    }`}
                  >
                    Read
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveView('split-reader-note');
                      if (selectedBook) {
                        void saveLastOpenedBook({
                          bookId: selectedBook.id,
                          openedAt: Date.now(),
                          lastView: 'split-reader-note',
                          bookTitle: selectedBook.title
                        });
                      }
                    }}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                      activeView === 'split-reader-note'
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                    }`}
                  >
                    <Columns className="w-3 h-3" aria-hidden="true" />
                    <span>Split</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveView('audio-transcripts');
                      if (selectedBook) {
                        void saveLastOpenedBook({
                          bookId: selectedBook.id,
                          openedAt: Date.now(),
                          lastView: 'audio-transcripts',
                          bookTitle: selectedBook.title
                        });
                      }
                    }}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                      activeView === 'audio-transcripts'
                        ? 'bg-amber-600 text-white'
                        : 'text-[var(--text-muted)] hover:text-amber-400'
                    }`}
                  >
                    <Headphones className="w-3 h-3" aria-hidden="true" />
                    <span>Audio</span>
                  </button>
                </div>

                {selectedBook && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerBook(selectedBook);
                      setIsDetailsDrawerOpen(true);
                    }}
                    className="px-2 py-1 rounded-md text-[11px] font-medium text-amber-300 hover:bg-amber-950/40 flex items-center gap-1 transition-colors"
                    title="Synopsis, Takeaways & Flashcards"
                  >
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    <span className="hidden md:inline">Details</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsRightSidebarOpen(!isRightSidebarOpen)}
                  className={`p-1 rounded-md transition-colors ${
                    isRightSidebarOpen
                      ? 'text-purple-400 bg-purple-950/40'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
                  }`}
                  title={isRightSidebarOpen ? 'Hide Backlinks & Highlights' : 'Show Backlinks & Highlights'}
                  aria-label={isRightSidebarOpen ? 'Hide Backlinks & Highlights' : 'Show Backlinks & Highlights'}
                >
                  {isRightSidebarOpen ? (
                    <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <PanelRightOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Contextual Slim Sub-Bar 2: Vault Sub-Tabs (Notes | Highlights) & Backlinks Toggle */}
          {!isImmersiveReading && primaryHub === 'vault' && (activeView === 'note-editor' || activeView === 'highlights') && (
            <div className="h-10 bg-[var(--bg-primary)]/90 border-b border-[var(--border-subtle)] px-3 sm:px-4 flex items-center justify-between gap-2 text-xs select-none shrink-0 z-10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex items-center bg-[var(--bg-secondary)] p-0.5 rounded-lg border border-[var(--border-subtle)] shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveView('note-editor')}
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                      activeView === 'note-editor'
                        ? 'bg-purple-600 text-white'
                        : 'text-[var(--text-muted)] hover:text-purple-300'
                    }`}
                  >
                    <FileText className="w-3 h-3" aria-hidden="true" />
                    <span>Notes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('highlights')}
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                      activeView === 'highlights'
                        ? 'bg-amber-600 text-white'
                        : 'text-[var(--text-muted)] hover:text-amber-300'
                    }`}
                  >
                    <Bookmark className="w-3 h-3" aria-hidden="true" />
                    <span>Highlights ({allHighlights.length})</span>
                  </button>
                </div>

                {activeView === 'note-editor' && selectedNote && (
                  <span className="hidden sm:inline max-w-[260px] truncate text-[var(--text-muted)] font-medium">
                    {selectedNote.title}
                  </span>
                )}
              </div>

              {activeView === 'note-editor' && (
                <button
                  type="button"
                  onClick={() => setIsRightSidebarOpen(!isRightSidebarOpen)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                    isRightSidebarOpen
                      ? 'text-purple-400 bg-purple-950/40'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]'
                  }`}
                  title={isRightSidebarOpen ? 'Hide Backlinks' : 'Show Backlinks'}
                >
                  {isRightSidebarOpen ? (
                    <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <PanelRightOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">Backlinks</span>
                </button>
              )}
            </div>
          )}

          {/* Contextual Slim Sub-Bar 3: Growth Sub-Tabs (Habits / Flashcards / Daily Wisdom) */}
          {!isImmersiveReading && primaryHub === 'growth' && (activeView === 'habits' || activeView === 'flashcards' || activeView === 'inspirations' || activeView === 'briefings') && (
            <div className="h-10 bg-[var(--bg-primary)]/90 border-b border-[var(--border-subtle)] px-3 sm:px-4 flex items-center gap-2 text-xs select-none shrink-0 z-10">
              <div className="flex items-center bg-[var(--bg-secondary)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setActiveView('habits')}
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                    activeView === 'habits'
                      ? 'bg-amber-600 text-white'
                      : 'text-[var(--text-muted)] hover:text-amber-400'
                  }`}
                >
                  <Flame className="w-3 h-3" aria-hidden="true" />
                  <span>Habits</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('flashcards')}
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                    activeView === 'flashcards'
                      ? 'bg-indigo-600 text-white'
                      : 'text-[var(--text-muted)] hover:text-indigo-400'
                  }`}
                >
                  <Brain className="w-3 h-3" aria-hidden="true" />
                  <span>Flashcards</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('inspirations')}
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                    activeView === 'inspirations'
                      ? 'bg-amber-500 text-white'
                      : 'text-[var(--text-muted)] hover:text-amber-300'
                  }`}
                >
                  <Lightbulb className="w-3 h-3" aria-hidden="true" />
                  <span>Wisdom</span>
                </button>
                <button
                  type="button"
                  data-testid="growth-tab-briefings"
                  onClick={() => {
                    setHasVisitedBriefings(true);
                    setActiveView('briefings');
                  }}
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                    activeView === 'briefings'
                      ? 'bg-purple-600 text-white'
                      : 'text-[var(--text-muted)] hover:text-purple-300'
                  }`}
                >
                  <Headphones className="w-3 h-3" aria-hidden="true" />
                  <span>Briefings</span>
                </button>
              </div>
            </div>
          )}

          {/* Fallback Exit Pill ONLY for Audio View (Visual readers use full-bleed Tap-to-Reveal Focus HUD) */}
          {isImmersiveReading && selectedBook?.format === 'audio' && (
            <div className="fixed top-3 right-3 safe-top z-50">
              <button
                type="button"
                onClick={() => toggleImmersiveReading(false)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-600/95 hover:bg-emerald-500 text-white text-xs font-medium shadow-xl backdrop-blur-md transition-colors"
                title="Exit Focus Mode (Esc)"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Exit Focus</span>
              </button>
            </div>
          )}

          {/* VIEW RENDERER */}
          <div className="flex-1 min-h-0 overflow-hidden relative">
            {/* 1. LIBRARY VIEW */}
            {activeView === 'library' && (
              <div className="h-full overflow-y-auto p-4 sm:p-6 md:p-8">
                {books.length === 0 && notes.length === 0 ? (
                  <div className="max-w-2xl mx-auto py-12 text-center space-y-6">
                    <div className="w-16 h-16 rounded-2xl bg-[#181628] border border-purple-500/30 mx-auto flex items-center justify-center shadow-xl shadow-purple-950/50">
                      <LunarisLogo className="w-12 h-12" />
                    </div>

                    <div>
                      <span className="text-[10px] font-mono uppercase tracking-widest text-purple-300 bg-purple-950/60 px-2.5 py-0.5 rounded border border-purple-700/40">
                        Lunaris • Dark Moon Reader
                      </span>
                      <h1 className="text-2xl font-bold text-[var(--text-normal)] mt-2.5">
                        Welcome to Your Lunaris Vault
                      </h1>
                      <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto mt-2 leading-relaxed">
                        Your dark-moon library is fresh and ready. Upload books, audiobooks, comics, and notes to read, highlight, and sync seamlessly with Solis Writer under zero-knowledge encryption.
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
                        <div className="font-semibold text-xs text-[var(--text-normal)]">Link Local Folder</div>
                        <div className="text-[11px] text-[var(--text-faint)] mt-1">Connect disk folder</div>
                      </button>
                    </div>

                    <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={handleOpenWriterApp}
                        className="px-4 py-2 rounded-xl bg-amber-950/50 hover:bg-amber-900/50 border border-amber-700/50 text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-all"
                        title="Open Solis — Sunlit Atelier Writer PWA on Vercel (synced via shared Turso Cloud)"
                      >
                        <SolisLogo className="w-4 h-4" />
                        <span>Open Solis Writer</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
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
                  <div className="space-y-5 sm:space-y-6 max-w-6xl mx-auto">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
                      <div>
                        <h1 className="text-lg sm:text-xl font-bold text-[var(--text-normal)]">Your Library</h1>
                        <p className="text-xs text-[var(--text-muted)] mt-0.5">
                          {books.length} Books &amp; Media • {notes.length} Notes • {allHighlights.length} Highlights • 🔥 {habitStats.currentStreak}d Streak
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            setPrimaryHub('growth');
                            setActiveView('habits');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-amber-950/40 border border-amber-800/40 text-amber-300 text-xs font-medium flex items-center gap-1.5 hover:bg-amber-900/40 transition-colors"
                        >
                          <Flame className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                          <span>{habitStats.todayMinutes}m today</span>
                        </button>
                      </div>
                    </div>

                    {/* Warm "Hey, you can continue with this book", Solis Reflection Prompt & Series Next-Up */}
                    {readingSuggestions.primary && (
                      <ContinueReadingBanner
                        suggestions={readingSuggestions}
                        highlights={allHighlights}
                        justReturnedFromBookId={justReturnedFromBookId}
                        isDismissed={isContinueBannerDismissed}
                        onDismiss={() => setIsContinueBannerDismissed(true)}
                        onRestore={() => setIsContinueBannerDismissed(false)}
                        onContinueBook={(book) => handleSelectBook(book)}
                        onReflectInSolis={handleReflectInSolis}
                        onOpenAudioBriefing={(book) =>
                          handleOpenAudioBriefing({ format: 'previously-on', bookIds: [book.id] })
                        }
                      />
                    )}

                    {/* Daily Highlight Resurface (deterministic 3-quote rotation across books) */}
                    <DailyHighlightResurfaceCard
                      books={books}
                      highlights={allHighlights}
                      onOpenHighlightsHub={() => {
                        setPrimaryHub('vault');
                        setActiveView('highlights');
                      }}
                      onOpenBook={(book, quote) => {
                        handleOpenBookAtLocation(book, {
                          page: quote?.pageNumber,
                          chapterIndex: quote?.chapterIndex,
                          highlightId: quote?.highlightId
                        });
                      }}
                      onReflectInSolis={handleReflectInSolis}
                    />

                    {/* Reading Status & Favorites Shelf Pills (swipeable with native scroll-snap) */}
                    <div
                      role="group"
                      aria-label="Filter library by reading status"
                      className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full pb-0.5 text-xs snap-x snap-proximity"
                    >
                      {(
                        [
                          { id: 'all' as LibraryStatusFilter, label: 'All Books', count: libraryStatusCounts.all },
                          ...READING_STATUS_OPTIONS.map((opt) => ({
                            id: opt.id as LibraryStatusFilter,
                            label: opt.label,
                            count: libraryStatusCounts[opt.id],
                          })),
                          { id: 'favorites' as LibraryStatusFilter, label: 'Favorites', count: libraryStatusCounts.favorites, isStar: true },
                        ] as Array<{ id: LibraryStatusFilter; label: string; count: number; isStar?: boolean }>
                      ).map((pill) => {
                        const active = libraryStatusFilter === pill.id;
                        return (
                          <button
                            key={pill.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setLibraryStatusFilter(pill.id)}
                            className={`snap-start touch-target sm:min-w-0 sm:min-h-0 px-3 py-1.5 rounded-xl font-semibold transition-all active:scale-[0.97] flex items-center gap-1.5 shrink-0 border ${
                              active
                                ? pill.isStar
                                  ? 'bg-amber-600 border-amber-500 text-white shadow-sm'
                                  : 'bg-[var(--accent)] border-[var(--accent)] text-white shadow-sm'
                                : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:border-[var(--border-focus)]'
                            }`}
                          >
                            {pill.isStar && (
                              <Star
                                className={`w-3.5 h-3.5 ${active ? 'fill-white text-white' : 'text-amber-400'}`}
                                aria-hidden="true"
                              />
                            )}
                            <span>{pill.label}</span>
                            <span
                              className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                                active ? 'bg-white/20 text-white' : 'bg-[var(--bg-tertiary)] text-[var(--text-faint)]'
                              }`}
                            >
                              {pill.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Format & Series Filter Bar + Sort Books + Series Grouping Toggle */}
                    <div className="flex items-center justify-between gap-2 flex-wrap pb-1 text-xs">
                      <div
                        role="group"
                        aria-label="Filter library by format"
                        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full snap-x snap-proximity"
                      >
                        {[
                          { id: 'all', label: 'All Formats', count: books.length },
                          { id: 'series', label: '⚡ Series & Parts', count: books.filter(b => !!b.seriesTitle).length },
                          { id: 'epub', label: 'EPUB', count: books.filter(b => b.format === 'epub').length },
                          { id: 'pdf', label: 'PDF', count: books.filter(b => b.format === 'pdf').length },
                          { id: 'audio', label: 'Audio', count: books.filter(b => b.format === 'audio').length },
                          { id: 'cbz', label: 'Comics (CBZ)', count: books.filter(b => b.format === 'cbz').length }
                        ].map(tab => (
                          <button
                            key={tab.id}
                            type="button"
                            aria-pressed={libraryFilter === tab.id}
                            onClick={() => setLibraryFilter(tab.id as any)}
                            className={`snap-start touch-target sm:min-w-0 sm:min-h-0 px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 shrink-0 ${
                              libraryFilter === tab.id
                                ? 'bg-[var(--bg-tertiary)] border border-[var(--accent)] text-[var(--text-normal)] shadow-xs'
                                : 'bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-white'
                            }`}
                          >
                            <span>{tab.label}</span>
                            <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${libraryFilter === tab.id ? 'bg-[var(--accent)]/25 text-[var(--text-normal)]' : 'bg-[var(--bg-tertiary)]'}`}>
                              {tab.count}
                            </span>
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <LibrarySortControl
                          field={librarySortField}
                          direction={librarySortDir}
                          onChangeField={handleChangeLibrarySortField}
                          onToggleDirection={handleToggleLibrarySortDir}
                        />

                        <button
                          type="button"
                          aria-pressed={groupSeriesInLibrary}
                          onClick={() => setGroupSeriesInLibrary(prev => !prev)}
                          className={`touch-target sm:min-w-0 sm:min-h-0 px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 shrink-0 border ${
                            groupSeriesInLibrary
                              ? 'bg-amber-950/50 border-amber-700/50 text-amber-300'
                              : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-white'
                          }`}
                          title="Toggle collapsing multi-part audiobooks & series into a single card"
                        >
                          <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{groupSeriesInLibrary ? 'Grouped Series' : 'Show All Parts'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Persistent single-announcement live region for screen readers on sort change (modern-web-guidance: dynamic-sort) */}
                    <p role="status" className="sr-only">
                      {sortAnnouncement}
                    </p>

                    {libraryDisplayEntries.length === 0 && (
                      <div className="rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] p-8 text-center space-y-2.5 text-xs">
                        <p className="font-semibold text-[var(--text-normal)]">
                          No books match this shelf filter yet
                        </p>
                        <p className="text-[var(--text-muted)]">
                          {libraryStatusFilter === 'favorites'
                            ? 'Tap the ★ star on any book card to add it to your Favorites shelf.'
                            : 'Try switching back to All Books or All Formats to see your full library.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setLibraryStatusFilter('all');
                            setLibraryFilter('all');
                          }}
                          className="touch-target sm:min-h-0 px-3.5 py-1.5 rounded-xl bg-[var(--accent)] hover:opacity-95 text-white font-semibold inline-flex items-center gap-1.5"
                        >
                          <span>Show All Books</span>
                        </button>
                      </div>
                    )}

                    {/* Book Grid (Supports Dynamic Sorting, Status & Favorites, Grouped Multi-Part Cards) */}
                    <div ref={libraryGridRef} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                      {libraryDisplayEntries.map((entry, index) => {
                          const book = entry.primaryBook;
                          const pct = Math.round(entry.unifiedProgress * 100);
                          const animateReorder = libraryDisplayEntries.length <= 120;
                          const deferOffscreen = libraryDisplayEntries.length > 24;
                          const statusMeta = getReadingStatusMeta(entry.readingStatus);
                          return (
                            <div
                              key={entry.key}
                              onClick={() => !entry.isProcessingAny && handleSelectBook(book)}
                              className={`p-4 rounded-xl bg-[var(--bg-secondary)] border transition-all flex flex-col justify-between group relative ${
                                animateReorder ? 'lunaris-sort-animatable ' : ''
                              }${deferOffscreen ? 'mwg-deferred-book-card ' : ''}${
                                entry.isProcessingAny
                                  ? 'cursor-not-allowed opacity-80 border-purple-500/50'
                                  : entry.isLastOpened
                                  ? 'border-amber-500/50 hover:border-[var(--accent)] hover:shadow-xl cursor-pointer'
                                  : 'border-[var(--border-subtle)] hover:border-[var(--accent)] hover:shadow-xl cursor-pointer'
                              }`}
                            >
                              {entry.isProcessingAny && (
                                <div className="absolute inset-0 bg-black/80 backdrop-blur-[2px] rounded-xl flex flex-col items-center justify-center p-4 z-20 text-center animate-in fade-in">
                                  <div className="w-8 h-8 rounded-full border-2 border-purple-500 border-t-transparent animate-spin mb-2" />
                                  <span className="font-semibold text-xs text-white">Saving Locally</span>
                                  <span className="font-mono text-sm text-purple-300 font-bold mt-0.5">{entry.minUploadProgress}%</span>
                                  <div className="w-full max-w-[130px] mt-2">
                                    <progress
                                      value={entry.minUploadProgress}
                                      max={100}
                                      className="w-full h-1.5 rounded-full overflow-hidden bg-zinc-800 text-purple-500 accent-purple-500"
                                    />
                                  </div>
                                  <span className="text-[10px] text-amber-300 mt-1 font-mono">Locked until 100%</span>
                                </div>
                              )}
                              <div>
                                <div className="flex items-center justify-between mb-2.5 gap-1">
                                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                    <BookFormatBadge format={book.format} />
                                    {entry.isLastOpened && (
                                      <span
                                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-950/60 text-amber-300 border border-amber-700/40 shrink-0"
                                        title="Last opened book — remembered first when you return"
                                      >
                                        Last opened
                                      </span>
                                    )}
                                    {!entry.isLastOpened && entry.readingStatus === 'finished' && (
                                      <span
                                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border shrink-0 ${statusMeta.badgeClass}`}
                                      >
                                        Finished
                                      </span>
                                    )}
                                    {entry.cloudState === 'synced' && (
                                      <span
                                        className="text-emerald-400"
                                        title="Encrypted (AES-256-GCM) & backed up in Turso Cloud"
                                      >
                                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                      </span>
                                    )}
                                    {entry.cloudState === 'syncing' && (
                                      <span
                                        className="text-cyan-400 animate-pulse"
                                        title={`Encrypting to Turso (${book.cloudSyncProgress || 0}%)`}
                                      >
                                        <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                                      </span>
                                    )}
                                    {book.publishYear && (
                                      <span className="text-[10px] font-mono text-[var(--text-faint)]">
                                        {book.publishYear}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <span className="text-[11px] font-mono text-[var(--accent)] mr-0.5">
                                      {pct}%
                                    </span>
                                    <button
                                      type="button"
                                      aria-pressed={entry.isFavorite}
                                      aria-label={`Favorite ${entry.displayTitle}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleToggleFavoriteBook(entry.parts);
                                      }}
                                      className={`touch-target sm:min-w-0 sm:min-h-0 p-1 rounded flex items-center justify-center transition-all active:scale-95 ${
                                        entry.isFavorite
                                          ? 'text-amber-400 hover:bg-amber-950/40'
                                          : 'text-[var(--text-faint)] hover:text-amber-300 hover:bg-amber-950/40'
                                      }`}
                                      title="Toggle Favorite"
                                    >
                                      <Star
                                        className={`w-3.5 h-3.5 ${entry.isFavorite ? 'fill-amber-400 text-amber-400' : ''}`}
                                        aria-hidden="true"
                                      />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Details and insights for ${entry.displayTitle}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setDrawerBook(book);
                                        setIsDetailsDrawerOpen(true);
                                      }}
                                      className="touch-target sm:min-w-0 sm:min-h-0 p-1 rounded text-amber-400/90 hover:text-amber-300 hover:bg-amber-950/40 flex items-center justify-center transition-colors"
                                      title="View Synopsis, Status & Solis Reflection"
                                    >
                                      <Sparkles className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Edit metadata for ${entry.displayTitle}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setMetadataTargetBook(book);
                                        setIsMetadataModalOpen(true);
                                      }}
                                      className="touch-target sm:min-w-0 sm:min-h-0 p-1 rounded text-[var(--text-faint)] hover:text-purple-300 hover:bg-purple-950/40 flex items-center justify-center transition-colors"
                                      title="Edit Metadata, Cover & Series Parts"
                                    >
                                      <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                </div>

                                {/* Cover Artwork */}
                                <BookCoverImage book={book} index={index} />

                                {/* Multi-Part Grouped Badge or Individual Series Badge */}
                                {entry.isGrouped ? (
                                  <div className="mb-1.5 flex items-center justify-between gap-1">
                                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-950/80 text-amber-300 border border-amber-700/50 truncate">
                                      🎧 {entry.parts.length} Connected Parts
                                    </span>
                                    {entry.totalDurationSec > 0 && (
                                      <span className="text-[10px] font-mono text-[var(--text-faint)] shrink-0">
                                        {formatTime(entry.totalDurationSec)}
                                      </span>
                                    )}
                                  </div>
                                ) : book.seriesTitle ? (
                                  <div className="mb-1.5 flex items-center justify-between">
                                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-950/70 text-amber-300 border border-amber-800/50 truncate max-w-[85%]">
                                      ⚡ {book.seriesTitle} {book.episodeNumber ? `• Part ${book.episodeNumber}${book.totalEpisodes ? `/${book.totalEpisodes}` : ''}` : ''}
                                    </span>
                                    {book.nextEpisodeId && (
                                      <span className="text-[11px] text-amber-400 font-mono font-bold" title="Has next part">→</span>
                                    )}
                                  </div>
                                ) : null}

                                <h3 className="font-semibold text-sm text-[var(--text-normal)] line-clamp-1 group-hover:text-[var(--accent)] transition-colors">
                                  {entry.displayTitle}
                                </h3>
                                <p className="text-xs text-[var(--text-faint)] mt-0.5 line-clamp-1">
                                  {book.author}
                                </p>
                              </div>

                              <div className="mt-4 pt-3 border-t border-[var(--border-subtle)]">
                                <div className="w-full bg-[var(--bg-primary)] h-1 rounded-full overflow-hidden">
                                  <div
                                    className="bg-[var(--accent)] h-full transition-all"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 2. FULLSCREEN READER, 3. SPLIT WORKSPACE & 4. OBSIDIAN MARKDOWN EDITOR */}
            {(activeView === 'reader' || activeView === 'split-reader-note' || activeView === 'note-editor') && (() => {
              const sharedReaderProps = selectedBook
                ? {
                    book: selectedBook,
                    allBooks: books,
                    parsedEpub,
                    bookBlobUrl,
                    highlights,
                    bookmarks,
                    transcripts,
                    onBackToLibrary: handleGoHomeToLibrary,
                    onAddHighlight: handleAddHighlight,
                    onUpdateHighlight: handleUpdateHighlight,
                    onDeleteHighlight: handleDeleteHighlight,
                    onToggleBookmark: handleToggleBookmark,
                    onDeleteBookmark: handleDeleteBookmark,
                    onSaveQuoteToNote: handleSaveQuoteToNote,
                    onUpdateProgress: handleUpdateBookProgress,
                    onCacheRecentQuotes: handleCacheBookQuotes,
                    onReuploadPdf: handleReuploadPdf,
                    onReuploadEpub: handleReuploadEpub,
                    onSelectBook: handleSelectBook,
                    onAudioPlaybackUpdate: (time: number, dur: number) =>
                      setAudioPlayback(prev => ({ ...prev, currentTime: time, duration: dur })),
                    onAppendTranscriptCue: handleAppendTranscriptCue,
                    onMergeTranscriptCues: handleMergeTranscriptCues,
                    isWhispersyncActive,
                    onToggleWhispersync: () => setIsWhispersyncActive(prev => !prev),
                    whispersyncTime: audioPlayback.currentTime,
                    onOpenAskAi: (txt?: string) => {
                      setAskBookSelectedText(txt || '');
                      setIsAskBookOpen(true);
                    },
                    onReflectInSolis: handleReflectInSolis,
                    autoPlayAudio: autoPlayNextAudio,
                    isLoadingBookContent,
                    cloudDownloadPercent,
                    onManageSeries: (b: Book) => {
                      setMetadataTargetBook(b);
                      setIsMetadataModalOpen(true);
                    },
                    onAudioSleepTimerFinished: handleAudioSleepTimerFinished,
                    jumpTarget: readerJumpTarget,
                  }
                : null;

              if (activeView === 'reader' && selectedBook && sharedReaderProps) {
                const nextSeriesBook = findNextBookInSeries(selectedBook, books);
                const showSeriesNudge =
                  !isImmersiveReading &&
                  Boolean(nextSeriesBook) &&
                  (selectedBook.progress || 0) >= 0.88 &&
                  dismissedSeriesNudgeBookId !== selectedBook.id;

                return (
                  <div className="h-full flex flex-col overflow-hidden">
                    {!isImmersiveReading && resumeWelcomeNotice && (
                      <WarmNoticeStrip
                        tone="amber"
                        variant="bar"
                        live
                        icon={<Sparkles className="w-3.5 h-3.5 text-amber-400" />}
                        action={{ label: 'Library', onClick: handleGoHomeToLibrary }}
                        onDismiss={() => setResumeWelcomeNotice(null)}
                        dismissLabel="Dismiss welcome back notice"
                      >
                        <span className="truncate block">
                          Welcome back — picked up <strong>{resumeWelcomeNotice.bookTitle}</strong>{' '}
                          <span className="text-[var(--text-muted)]">({resumeWelcomeNotice.resumeSpot})</span>
                        </span>
                      </WarmNoticeStrip>
                    )}

                    {showSeriesNudge && nextSeriesBook && (
                      <WarmNoticeStrip
                        tone="emerald"
                        variant="bar"
                        live
                        icon={<Layers className="w-3.5 h-3.5 text-emerald-400" />}
                        action={{
                          label: 'Continue Next',
                          onClick: () => handleSelectBook(nextSeriesBook),
                          icon: <ArrowRight className="w-3 h-3" aria-hidden="true" />,
                          solid: true,
                        }}
                        onDismiss={() => setDismissedSeriesNudgeBookId(selectedBook.id)}
                        dismissLabel="Dismiss next book in series suggestion"
                      >
                        <span className="truncate block">
                          Almost finished! Hey, you can continue <strong>{selectedBook.seriesTitle || 'this series'}</strong> with{' '}
                          <strong className="text-emerald-300">{nextSeriesBook.title}</strong>
                        </span>
                      </WarmNoticeStrip>
                    )}

                    {/* Connected Series Episodes Bar if part of a multi-episode collection (hidden in Focus Mode) */}
                    {!isImmersiveReading && selectedBook.seriesTitle && (
                      <div className="min-h-9 py-1 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] px-2.5 sm:px-4 flex items-center justify-between gap-2 text-xs select-none shrink-0 z-10">
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                          <span className="text-[10px] font-mono px-1.5 sm:px-2 py-0.5 rounded-full bg-amber-950/60 text-amber-300 border border-amber-800/40 font-semibold shrink-0">
                            SERIES
                          </span>
                          <span className="font-semibold text-[var(--text-normal)] truncate">
                            {selectedBook.seriesTitle}
                          </span>
                          {selectedBook.episodeNumber && (
                            <span className="text-[var(--text-faint)] shrink-0 text-[11px]">
                              <span className="sm:hidden">• {selectedBook.episodeNumber}{selectedBook.totalEpisodes ? `/${selectedBook.totalEpisodes}` : ''}</span>
                              <span className="hidden sm:inline">• Episode {selectedBook.episodeNumber}{selectedBook.totalEpisodes ? ` of ${selectedBook.totalEpisodes}` : ''}</span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                          {selectedBook.prevEpisodeId && (
                            <button
                              type="button"
                              onClick={() => {
                                const prevEp = books.find(b => b.id === selectedBook.prevEpisodeId);
                                if (prevEp) handleSelectBook(prevEp);
                              }}
                              className="flex items-center gap-1 px-2 sm:px-2.5 py-0.5 rounded bg-[var(--bg-tertiary)] hover:bg-[var(--accent)] hover:text-white text-[var(--text-muted)] text-[11px] transition-colors"
                              title="Switch to previous episode"
                            >
                              <span>← Prev</span>
                            </button>
                          )}

                          {selectedBook.nextEpisodeId && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextEp = books.find(b => b.id === selectedBook.nextEpisodeId);
                                if (nextEp) handleSelectBook(nextEp);
                              }}
                              className="flex items-center gap-1 px-2 sm:px-2.5 py-0.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-medium text-[11px] transition-colors shadow-sm"
                              title="Switch to next episode"
                            >
                              <span>Next →</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setMetadataTargetBook(selectedBook);
                              setIsMetadataModalOpen(true);
                            }}
                            className="p-1 rounded text-[var(--text-faint)] hover:text-purple-300 hover:bg-purple-950/40 text-[11px] transition-colors ml-0.5"
                            title="Enrich Metadata & Cover Artwork"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setAskBookSelectedText('');
                              setIsAskBookOpen(true);
                            }}
                            className="flex items-center gap-1 px-2 py-0.5 rounded bg-purple-950/70 border border-purple-700/50 text-purple-300 hover:text-white hover:bg-purple-900/60 text-[11px] font-medium transition-colors"
                            title="Ask this Book (AI Assistant)"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                            <span className="hidden sm:inline">Ask AI</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex-1 min-h-0 overflow-hidden">
                      <ActiveReader
                        {...sharedReaderProps}
                        isImmersiveMode={isImmersiveReading}
                        onToggleImmersiveMode={() => toggleImmersiveReading()}
                      />
                    </div>
                  </div>
                );
              }

              const renderNotePane = () =>
                selectedNote ? (
                  <MarkdownEditor
                    key={selectedNote.id}
                    note={selectedNote}
                    allNoteTitles={notes.map(n => n.title)}
                    allBookTitles={books.map(b => b.title)}
                    onSaveNote={handleSaveNote}
                    onDeleteNote={handleDeleteNote}
                    onCreateNote={handleCreateNote}
                    onNavigateWikilink={(target) => {
                      const targetNote = notes.find(n => n.title.toLowerCase() === target.toLowerCase());
                      if (targetNote) setSelectedNote(targetNote);
                    }}
                  />
                ) : (
                  <div className="h-full flex flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
                    <FileText className="w-9 h-9 text-[var(--text-faint)] mb-2" />
                    <p className="font-semibold text-sm">No Note Selected</p>
                    <button
                      type="button"
                      onClick={handleCreateNote}
                      className="mt-3 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium shadow-sm"
                    >
                      + Create Note
                    </button>
                  </div>
                );

              if (activeView === 'split-reader-note') {
                return (
                  <div className="h-full flex flex-col md:flex-row overflow-hidden">
                    <div className="w-full h-1/2 md:w-1/2 md:h-full border-b md:border-b-0 md:border-r border-[var(--border-subtle)] overflow-hidden">
                      {sharedReaderProps ? (
                        <ActiveReader {...sharedReaderProps} />
                      ) : (
                        <div className="h-full flex items-center justify-center p-4 text-center text-xs text-[var(--text-faint)]">
                          Select a book from the Library to read side-by-side.
                        </div>
                      )}
                    </div>

                    <div className="w-full h-1/2 md:w-1/2 md:h-full overflow-hidden">
                      {renderNotePane()}
                    </div>
                  </div>
                );
              }

              if (activeView === 'note-editor') {
                return <div className="h-full">{renderNotePane()}</div>;
              }

              return null;
            })()}

            {/* 5. AUDIOBOOK & SYNCED TRANSCRIPTS VIEW */}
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
                    onReflectInSolis={handleReflectInSolis}
                    onAudioPlaybackUpdate={(time: number, dur: number) => {
                      setAudioPlayback(prev => ({ ...prev, currentTime: time, duration: dur }));
                    }}
                    onAppendTranscriptCue={handleAppendTranscriptCue}
                    onMergeTranscriptCues={handleMergeTranscriptCues}
                    onOpenAskAi={(txt) => {
                      setAskBookSelectedText(txt || '');
                      setIsAskBookOpen(true);
                    }}
                    autoPlayAudio={autoPlayNextAudio}
                    isLoadingBookContent={isLoadingBookContent}
                    cloudDownloadPercent={cloudDownloadPercent}
                    onManageSeries={(b) => {
                      setMetadataTargetBook(b);
                      setIsMetadataModalOpen(true);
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
                  onOpenWritingStudio={handleOpenWriterApp}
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

            {/* 8b. COMMONPLACE HIGHLIGHTS HUB (Vault -> Highlights) */}
            {activeView === 'highlights' && (
              <CommonplaceHighlightsHub
                books={books}
                highlights={allHighlights}
                onUpdateHighlight={handleUpdateHighlight}
                onDeleteHighlight={handleDeleteHighlightByBook}
                onRestoreHighlight={handleRestoreHighlight}
                onCreateFlashcard={async (card) => {
                  await dbSaveFlashcard(card);
                  setCards(prev => [card, ...prev]);
                }}
                onOpenBookAtHighlight={(book, hl) => {
                  handleOpenBookAtLocation(book, {
                    page: hl.pageNumber,
                    chapterIndex: hl.chapterIndex,
                    highlightId: hl.id
                  });
                }}
                onReflectInSolis={handleReflectInSolis}
                onCreateBookClubAudio={(hls, bookIds) =>
                  handleOpenAudioBriefing({
                    format: 'book-club',
                    bookIds,
                    highlightIds: hls.map((h) => h.id),
                  })
                }
              />
            )}

            {/* 9. AI AUTOMATIC BOOK WISDOM & DAILY INSPIRATIONS */}
            {activeView === 'inspirations' && (
              <DailyInspirations
                books={books}
                wisdomState={wisdomState}
                isGenerating={isGeneratingWisdom}
                onGenerateForBook={handleGenerateWisdomForBook}
                onGenerateAutoBatch={handleGenerateAutoWisdomBatch}
                onDeleteWisdom={handleDeleteWisdom}
                onUndoDeleteWisdom={handleUndoDeleteWisdom}
                onRestoreStarters={handleRestoreWisdomStarters}
                onToggleShowStarters={handleToggleShowStarters}
                onAddCardToDeck={handleAddInspirationToDeck}
                onSaveQuoteToNote={(quote, source) => handleSaveQuoteToNote(quote, source)}
                onOpenBook={(book) => handleSelectBook(book)}
                onReflectInSolis={handleReflectInSolis}
              />
            )}

            {/* 9b. LUNARIS AUDIO BRIEFINGS (Previously On... & Two-Host Book Club) */}
            {(activeView === 'briefings' || hasVisitedBriefings || miniPodcast !== null) && (
              <div className={activeView === 'briefings' ? 'h-full' : 'hidden'}>
                <PodcastStudioView
                  appOrigin="lunaris"
                  episodes={podcastEpisodes}
                  onSaveEpisode={async (ep) => {
                    const next = await dbSavePodcastEpisode(ep);
                    podcastEpisodesRef.current = next;
                    setPodcastEpisodes(next);
                  }}
                  onDeleteEpisode={async (id) => {
                    const next = await dbDeletePodcastEpisode(id);
                    podcastEpisodesRef.current = next;
                    setPodcastEpisodes(next);
                  }}
                  books={books}
                  highlights={allHighlights}
                  geminiApiKey={settings.geminiApiKey}
                  seedRequest={podcastSeed}
                  onReflectInSolis={handleReflectInSolis}
                  onSaveToVault={async (title, markdown) => {
                    const safeName = title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'RSS Episode';
                    const id = `${safeName}.md`;
                    const now = Date.now();
                    const note: VaultNote = {
                      id,
                      title: safeName,
                      path: id,
                      content: markdown,
                      tags: ['rss', 'podcast'],
                      links: [],
                      backlinks: [],
                      createdAt: now,
                      updatedAt: now,
                    };
                    await handleSaveNote(note);
                  }}
                  onActivePlaybackChange={setMiniPodcast}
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
                geminiApiKey={settings.geminiApiKey}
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
                onDeleteEntry={handleDeleteWritingEntry}
                onSprintComplete={handleSprintCompleteNotification}
              />
            )}
          </div>
        </main>

        {/* Right Context Sidebar (Slide-over drawer on mobile, static rail on md+) */}
        {!isImmersiveReading && isRightSidebarOpen && (
          <div
            className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs md:static md:inset-auto md:z-auto md:bg-transparent md:backdrop-blur-none"
            onClick={() => setIsRightSidebarOpen(false)}
          >
            <div className="h-full flex" onClick={(e) => e.stopPropagation()}>
              <RightSidebar
                currentNote={selectedNote}
                currentBook={selectedBook}
                allNotes={notes}
                highlights={highlights}
                onDeleteHighlight={handleDeleteHighlight}
                onSelectNoteByTitle={(title) => {
                  const note = notes.find(n => n.title.toLowerCase() === title.toLowerCase());
                  if (note) {
                    setSelectedNote(note);
                    if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 768px)').matches) {
                      setIsRightSidebarOpen(false);
                    }
                  }
                }}
                onSelectBookById={(id) => {
                  const book = books.find(b => b.id === id);
                  if (book) {
                    handleSelectBook(book);
                    if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 768px)').matches) {
                      setIsRightSidebarOpen(false);
                    }
                  }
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
                    if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 768px)').matches) {
                      setIsRightSidebarOpen(false);
                    }
                  }
                } : undefined}
                onCloseMobile={() => setIsRightSidebarOpen(false)}
              />
            </div>
          </div>
        )}
      </div>

      {/* Calm 4-Tab Mobile Bottom Navigation Bar (< md screens — hidden while reading to maximize book viewport) */}
      {!isImmersiveReading && !isReadingActive && (
        <MobileBottomNav
          primaryHub={primaryHub}
          setPrimaryHub={setPrimaryHub}
          activeView={activeView}
          setActiveView={setActiveView}
          onOpenWriterApp={handleOpenWriterApp}
        />
      )}

      {/* MODALS (Conditionally mounted so dynamic chunks only download on demand) */}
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
          onImportBookProgress={async (book) => {
            // Single lightweight metadata upsert (binary Blob was already saved ONCE inside ImportModal)
            await saveBook(book);
            setBooks(prev => {
              const exists = prev.some(b => b.id === book.id);
              const next = exists
                ? prev.map(b => (b.id === book.id ? book : b))
                : [book, ...prev];
              return connectSeriesEpisodes(next);
            });
          }}
          onBatchComplete={async (importedBooks) => {
            // 1. Atomically connect all newly uploaded parts into linked series & persist to IndexedDB
            const existingMap = new Map(booksRef.current.map(b => [b.id, b]));
            for (const ib of importedBooks) {
              existingMap.set(ib.id, ib);
            }
            const linkedAll = connectSeriesEpisodes(Array.from(existingMap.values()));
            setBooks(linkedAll);
            await saveBooksList(linkedAll);

            // 2. If single file uploaded, open it smoothly; for multi-file batches keep Library open so user sees connected group
            const linkedImported = importedBooks
              .map(ib => linkedAll.find(b => b.id === ib.id) || ib);
            if (linkedImported.length === 1) {
              handleSelectBook(linkedImported[0]);
            } else if (linkedImported.length > 1) {
              setSelectedBook(linkedImported[0]);
            }

            // 3. Fire non-blocking background cover enrichment (4s timeout, deduplicated per series)
            enqueueBackgroundEnrichment(linkedImported);

            // 4. Automatically queue zero-knowledge AES-256-GCM chunked encryption to Turso when configured
            enqueueTursoEncryptedUpload(linkedImported);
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
          onUploadStatusChange={setLocalUploadStatus}
          isTursoEncryptionActive={isTursoEncryptionReady}
        />
      )}

      {isSettingsModalOpen && (
        <SettingsModal
          isOpen={isSettingsModalOpen}
          onClose={() => setIsSettingsModalOpen(false)}
          settings={settings}
          onUpdateSettings={async (newSettings) => {
            settingsRef.current = newSettings;
            setSettings(newSettings);
            document.documentElement.setAttribute('data-theme', newSettings.theme);
            try {
              localStorage.setItem('lunaris-theme', newSettings.theme);
              const isLightTheme =
                newSettings.theme === 'solis-light' ||
                newSettings.theme === 'light' ||
                newSettings.theme === 'paper';
              const meta = document.querySelector('meta[name="color-scheme"]');
              if (meta) meta.setAttribute('content', isLightTheme ? 'light' : 'dark');
            } catch {
              // Ignore storage errors
            }
            await dbSaveSettings(newSettings);
            if (newSettings.tursoUrl && newSettings.tursoAuthToken && newSettings.encryptionPassphrase) {
              setIsTursoConnected(true);
            }
          }}
          onClearAllData={handleClearAll}
          onExportVaultZip={handleExportVaultZip}
          onSyncTurso={handleSyncTurso}
          onPullTurso={handlePullTurso}
          onOpenDeviceSync={() => {
            setIsSettingsModalOpen(false);
            setIsDeviceSyncModalOpen(true);
          }}
          onOpenWhatsNew={() => setIsWhatsNewOpen(true)}
          appMode="lunaris"
          onSendTestNotification={handleSendTestNotification}
        />
      )}

      {/* Cross-Device Vault Sync Modal (Encrypted OBSYNC2_ QR, #sync Magic Link, Offline .vaultsync) */}
      {isDeviceSyncModalOpen && (
        <DeviceSyncModal
          isOpen={isDeviceSyncModalOpen}
          onClose={() => {
            setIsDeviceSyncModalOpen(false);
            setSyncInitialCode('');
          }}
          settings={settings}
          onUpdateSettings={async (newSettings) => {
            const prevTheme = settingsRef.current.theme;
            settingsRef.current = newSettings;
            setSettings(newSettings);
            if (newSettings.theme && newSettings.theme !== prevTheme) {
              document.documentElement.setAttribute('data-theme', newSettings.theme);
              try {
                localStorage.setItem('lunaris-theme', newSettings.theme);
                const isLightTheme =
                  newSettings.theme === 'solis-light' ||
                  newSettings.theme === 'light' ||
                  newSettings.theme === 'paper';
                localStorage.setItem('color-scheme', isLightTheme ? 'light' : 'dark');
                const meta = document.querySelector('meta[name="color-scheme"]');
                if (meta) meta.setAttribute('content', isLightTheme ? 'light' : 'dark');
              } catch {
                // Ignore storage errors
              }
            }
            await dbSaveSettings(newSettings);
            if (newSettings.tursoUrl && newSettings.tursoAuthToken && newSettings.encryptionPassphrase) {
              setIsTursoConnected(true);
            }
          }}
          onPushBeforeSync={handleSyncTurso}
          onExportVaultFile={handleExportVaultSyncFile}
          onImportVaultFile={handleImportVaultSyncFile}
          onSyncComplete={async () => {
            const latest = await getSettings();
            settingsRef.current = latest;
            if (latest.tursoUrl && latest.tursoAuthToken && latest.encryptionPassphrase) {
              const pullRes = await handlePullTurso(
                latest.tursoUrl,
                latest.tursoAuthToken,
                latest.encryptionPassphrase
              );
              if (!pullRes.success) {
                throw new Error(pullRes.message);
              }
            }
            const updatedBooks = connectSeriesEpisodes(await getBooks());
            const updatedNotes = await getNotes();
            const updatedHabits = await getHabitLogs();
            setBooks(updatedBooks);
            setNotes(updatedNotes);
            setHabitLogs(updatedHabits);
            if (updatedBooks.length > 0) {
              const preferredId = lastOpenedBookId || selectedBookRef.current?.id;
              const preferred =
                (preferredId ? updatedBooks.find(b => b.id === preferredId) : undefined) ||
                [...updatedBooks].sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0))[0] ||
                updatedBooks[0];
              setSelectedBook(preferred);
              setLastOpenedBookId(preferred.id);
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
          onUpdateSeriesOrder={handleUpdateSeriesOrder}
          onEncryptSyncBook={(b) => {
            enqueueTursoEncryptedUpload([b]);
            setIsMetadataModalOpen(false);
          }}
          isTursoConfigured={isTursoEncryptionReady}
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
          highlights={allHighlights}
          writingEntries={writingEntries}
          notes={notes}
          geminiApiKey={settings.geminiApiKey}
          onSaveBook={async (updated) => {
            await saveBook(updated);
            setBooks(prev => prev.map(b => b.id === updated.id ? updated : b));
            setDrawerBook(prev => (prev && prev.id === updated.id ? updated : prev));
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
            if (b.format === 'markdown') {
              setActiveView('note-editor');
              return;
            }
            handleSelectBook(b);
          }}
          onOpenVaultNote={(noteId) => {
            const target = notes.find(n => n.id === noteId);
            if (target) {
              setPrimaryHub('vault');
              handleSelectNote(target);
            }
          }}
          onReflectInSolis={handleReflectInSolis}
          onOpenAudioBriefing={(book, format) =>
            handleOpenAudioBriefing({ format, bookIds: [book.id] })
          }
        />
      )}

      {/* Persistent Audio Briefing Mini-Player (shown while browsing other Lunaris views) */}
      {activeView !== 'briefings' && miniPodcast && (
        <PodcastMiniPlayer
          state={miniPodcast}
          onTogglePlay={miniPodcast.togglePlay}
          onSkip={miniPodcast.skip}
          onOpenStudio={() => {
            setHasVisitedBriefings(true);
            setPrimaryHub('growth');
            setActiveView('briefings');
          }}
          onClose={() => {
            miniPodcast.stop();
            setMiniPodcast(null);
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

      {/* Non-Blocking Background Uploads, Cover Enrichment & Encrypted Turso Cloud Sync Dock */}
      <BackgroundTaskDock
        isModalOpen={
          isImportModalOpen ||
          isSettingsModalOpen ||
          isDeviceSyncModalOpen ||
          isMetadataModalOpen ||
          isCommandPaletteOpen ||
          isSpotlightOpen ||
          isClearSlateModalOpen ||
          isWhatsNewOpen
        }
        uploadStatus={localUploadStatus}
        tursoStatus={tursoQueueStatus}
        downloadStatus={{
          isActive: cloudDownloadPercent !== null,
          bookTitle: selectedBook?.title || 'Book',
          percent: cloudDownloadPercent ?? 0
        }}
        enrichmentStatus={enrichmentStatus}
        onExpandImportModal={() => setIsImportModalOpen(true)}
        onPauseTurso={handlePauseTursoQueue}
        onResumeTurso={handleResumeTursoQueue}
        onCancelTurso={handleCancelTursoQueue}
        onDismissError={handleCancelTursoQueue}
      />

      <PwaUpdateManager
        appName="Lunaris"
        isChangelogOpen={isWhatsNewOpen}
        onOpenChangelog={() => setIsWhatsNewOpen(true)}
        onCloseChangelog={() => setIsWhatsNewOpen(false)}
      />

      <NotificationToast
        item={activeToast}
        onSelect={(item) => {
          const next = notificationsInboxRef.current.map((n) =>
            n.id === item.id ? { ...n, read: true } : n
          );
          notificationsInboxRef.current = next;
          setNotificationsInbox(next);
          void dbSaveNotificationsInbox(next);
          const action = item.action;
          if (!action) return;
          if (action.kind === 'highlights') {
            setPrimaryHub('vault');
            setActiveView('highlights');
          } else if (action.kind === 'wisdom') {
            setPrimaryHub('growth');
            setActiveView('inspirations');
          } else if (action.kind === 'flashcards') {
            setPrimaryHub('growth');
            setActiveView('flashcards');
          } else if (action.kind === 'habits') {
            setPrimaryHub('growth');
            setActiveView('habits');
          } else if (action.kind === 'solis-reflect') {
            handleReflectInSolis(action.reflection);
          }
        }}
        onDismiss={() => setActiveToast(null)}
      />
    </div>
  );
}
