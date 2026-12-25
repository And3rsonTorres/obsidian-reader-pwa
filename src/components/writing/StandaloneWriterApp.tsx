'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import JSZip from 'jszip';
import {
  Feather,
  Flame,
  BookOpen,
  Smartphone,
  Settings,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  CloudUpload,
  Sun,
  Moon,
  Download,
  Headphones
} from 'lucide-react';
import { Book, BookHighlight } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { HabitDayLog, HabitGoal, HabitStats } from '@/types/habit';
import { Flashcard, WisdomState } from '@/types/flashcard';
import { WritingEntry, WritingProfile, PodcastEpisode } from '@/types/writing';
import { WorkspaceSettings, WorkspaceTheme, normalizeWorkspaceTheme } from '@/types/workspace';
import {
  getBooks,
  saveBooksList,
  getNotes,
  saveNote as dbSaveNote,
  getAllHighlights,
  saveHighlight as dbSaveHighlight,
  getFlashcards,
  saveFlashcards as dbSaveFlashcards,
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
  clearAllData as dbClearAllData,
  getPodcastEpisodes,
  savePodcastEpisode as dbSavePodcastEpisode,
  savePodcastEpisodes as dbSavePodcastEpisodes,
  deletePodcastEpisode as dbDeletePodcastEpisode,
  getSyncTombstones,
  saveSyncTombstones,
  buildRssSyncState,
  applyMergedRssSyncState,
  defaultSettings
} from '@/lib/storage/idb';
import { mergePodcastLists } from '@/lib/audio/podcastScriptService';
import { mergeRssSyncState } from '@/lib/rss/rssParser';
import { PodcastStudioView, PodcastSeedRequest } from '@/components/audio/PodcastStudioView';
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
  syncWritingStateToTurso,
  fetchWritingStateFromTurso,
  getSyncedBookIdsFromTurso,
  decodeDirectSyncCode,
  MANAGED_TURSO_URL
} from '@/lib/turso/tursoClient';
import { connectSeriesEpisodes } from '@/lib/metadata/seriesDetector';
import { createEmptyWritingProfile } from '@/lib/writing/gamification';
import { createEmptyWisdomState, mergeWisdomStates } from '@/lib/ai/wisdomService';
import {
  AppNotificationItem,
  deliverOsNotification,
  evaluateScheduledNotifications,
  normalizeNotificationPrefs,
  requestOsNotificationPermission,
  trimNotificationInbox,
} from '@/lib/notifications/notificationEngine';
import { ensureModernWebPolyfills, getLocalTodayIso } from '@/lib/modernWeb';
import { workerEncryptData, workerDecryptData } from '@/lib/workers/workerBridge';
import {
  buildCrossAppUrl,
  decodeReflectionPayload,
  navigateToCompanionApp,
  SolisReflectionPayload
} from '@/lib/appLinks';
import { deleteWritingEntryEverywhere } from '@/lib/vault/noteMutations';

import { SolisLogo, LunarisLogo } from '@/components/common/BrandMark';
import { OverflowMenu, OverflowMenuItem } from '@/components/common/OverflowMenu';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { NotificationToast } from '@/components/notifications/NotificationToast';
import { WritingStudio } from '@/components/writing/WritingStudio';
import { HabitMeter } from '@/components/habits/HabitMeter';
import { StreakInfographicCard } from '@/components/habits/StreakInfographicCard';
import { DeviceSyncModal } from '@/components/modals/DeviceSyncModal';
import { SettingsModal } from '@/components/modals/SettingsModal';
import { PwaUpdateManager } from '@/components/pwa/PwaUpdateManager';

type WriterView = 'studio' | 'podcasts' | 'habits';

function applyThemeToDocument(theme: WorkspaceTheme) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
  const isLight = theme === 'solis-light' || theme === 'paper' || theme === 'light';
  const scheme = isLight ? 'light' : 'dark';
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.setAttribute('content', scheme);
  try {
    localStorage.setItem('color-scheme', scheme);
    localStorage.setItem('solis-theme', theme);
  } catch {}
}

export const StandaloneWriterApp: React.FC = () => {
  const [books, setBooks] = useState<Book[]>([]);
  const [notes, setNotes] = useState<VaultNote[]>([]);
  const [highlights, setHighlights] = useState<BookHighlight[]>([]);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [habitLogs, setHabitLogs] = useState<Record<string, HabitDayLog>>({});
  const [habitGoal, setHabitGoal] = useState<HabitGoal>(defaultGoal);
  const [writingEntries, setWritingEntries] = useState<WritingEntry[]>([]);
  const [writingProfile, setWritingProfile] = useState<WritingProfile>(() => createEmptyWritingProfile());
  const [incomingReflection, setIncomingReflection] = useState<SolisReflectionPayload | null>(null);
  const [settings, setSettings] = useState<WorkspaceSettings>({
    ...defaultSettings,
    theme: 'solis-light'
  });

  const [activeView, setActiveView] = useState<WriterView>('studio');
  const [podcastEpisodes, setPodcastEpisodes] = useState<PodcastEpisode[]>([]);
  const podcastEpisodesRef = useRef<PodcastEpisode[]>([]);
  const [podcastSeed, setPodcastSeed] = useState<PodcastSeedRequest | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isTursoConnected, setIsTursoConnected] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncToast, setSyncToast] = useState<string>('');

  const [isDeviceSyncOpen, setIsDeviceSyncOpen] = useState(false);
  const [syncInitialCode, setSyncInitialCode] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isStreakModalOpen, setIsStreakModalOpen] = useState(false);
  const [isWhatsNewOpen, setIsWhatsNewOpen] = useState(false);
  const [notificationsInbox, setNotificationsInbox] = useState<AppNotificationItem[]>([]);
  const [activeToast, setActiveToast] = useState<AppNotificationItem | null>(null);
  const [wisdomState, setWisdomState] = useState<WisdomState>(() => createEmptyWisdomState());

  const settingsRef = useRef<WorkspaceSettings>({ ...defaultSettings, theme: 'solis-light' });
  const booksRef = useRef<Book[]>([]);
  const notesRef = useRef<VaultNote[]>([]);
  const highlightsRef = useRef<BookHighlight[]>([]);
  const habitLogsRef = useRef<Record<string, HabitDayLog>>({});
  const writingEntriesRef = useRef<WritingEntry[]>([]);
  const writingProfileRef = useRef<WritingProfile>(writingProfile);
  const wisdomStateRef = useRef<WisdomState>(wisdomState);
  const notificationsInboxRef = useRef<AppNotificationItem[]>([]);

  useEffect(() => { settingsRef.current = settings; }, [settings]);
  useEffect(() => { booksRef.current = books; }, [books]);
  useEffect(() => { notesRef.current = notes; }, [notes]);
  useEffect(() => { highlightsRef.current = highlights; }, [highlights]);
  useEffect(() => { habitLogsRef.current = habitLogs; }, [habitLogs]);
  useEffect(() => { writingEntriesRef.current = writingEntries; }, [writingEntries]);
  useEffect(() => { writingProfileRef.current = writingProfile; }, [writingProfile]);
  useEffect(() => { wisdomStateRef.current = wisdomState; }, [wisdomState]);
  useEffect(() => { notificationsInboxRef.current = notificationsInbox; }, [notificationsInbox]);

  const showToast = useCallback((msg: string) => {
    setSyncToast(msg);
    setTimeout(() => {
      setSyncToast(prev => (prev === msg ? '' : prev));
    }, 4500);
  }, []);

  const isLightTheme =
    settings.theme === 'solis-light' || settings.theme === 'paper' || settings.theme === 'light';

  const handleToggleSunMoonTheme = useCallback(async () => {
    const nextTheme: WorkspaceTheme = isLightTheme ? 'lunaris-dark' : 'solis-light';
    const nextSettings: WorkspaceSettings = { ...settingsRef.current, theme: nextTheme };
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    applyThemeToDocument(nextTheme);
    await dbSaveSettings(nextSettings);
  }, [isLightTheme]);

  // Push local writing state, notes, highlights, habits & book metadata to shared Turso DB
  const handleSyncTurso = useCallback(async (url: string, token: string, passphrase: string) => {
    try {
      setIsSyncing(true);
      const client = getTursoClient(url, token);
      await initTursoSchema(client);
      const noteCount = await syncNotesToTurso(client, notesRef.current, passphrase);
      const bookCount = await syncBooksToTurso(client, booksRef.current, passphrase);
      const habitCount = await syncHabitsToTurso(client, Object.values(habitLogsRef.current), passphrase);
      await syncHighlightsToTurso(client, highlightsRef.current, passphrase);
      const localTombstones = await getSyncTombstones();
      const localRssState = await buildRssSyncState();
      await syncWritingStateToTurso(
        client,
        {
          entries: writingEntriesRef.current,
          profile: writingProfileRef.current,
          wisdom: wisdomStateRef.current,
          notifications: settingsRef.current.notifications,
          podcasts: podcastEpisodesRef.current.map(({ hasLocalAudio: _h, ...rest }) => rest),
          rss: localRssState,
          tombstones: localTombstones,
        },
        passphrase
      );
      setIsTursoConnected(true);
      return {
        success: true,
        message: `Synced ${writingEntriesRef.current.length} Solis drafts, ${noteCount} notes, ${bookCount} books & ${habitCount} habit days to shared Turso Cloud.`
      };
    } catch (err: any) {
      console.error('Solis Turso push error:', err);
      return { success: false, message: `Sync error: ${err?.message || 'Check passphrase and network'}` };
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Pull & merge latest books, highlights, notes, habits & Solis state from shared Turso DB
  const handlePullTurso = useCallback(async (url: string, token: string, passphrase: string) => {
    try {
      setIsSyncing(true);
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

      // Merge notes by id (newer updatedAt wins)
      const noteMap = new Map<string, VaultNote>(notesRef.current.map(n => [n.id, n]));
      for (const n of pulledNotes) {
        const existing = noteMap.get(n.id);
        if (!existing || (n.updatedAt || 0) >= (existing.updatedAt || 0)) {
          noteMap.set(n.id, n);
          await dbSaveNote(n);
        }
      }
      const mergedNotes = Array.from(noteMap.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      setNotes(mergedNotes);

      // Merge books & connect series
      const bookMap = new Map<string, Book>(booksRef.current.map(b => [b.id, b]));
      for (const b of pulledBooks) {
        bookMap.set(b.id, {
          ...b,
          cloudSyncStatus: syncedBookIds.has(b.id) ? ('synced' as const) : b.cloudSyncStatus || 'local',
          cloudSyncProgress: syncedBookIds.has(b.id) ? 100 : b.cloudSyncProgress
        });
      }
      const linkedBooks = connectSeriesEpisodes(Array.from(bookMap.values()));
      await saveBooksList(linkedBooks);
      setBooks(linkedBooks);

      // Merge highlights from Lunaris for the Citations Drawer
      if (pulledHighlights.length > 0) {
        const hlMap = new Map<string, BookHighlight>(highlightsRef.current.map(h => [h.id, h]));
        for (const h of pulledHighlights) {
          hlMap.set(h.id, h);
          await dbSaveHighlight(h);
        }
        const mergedHighlights = Array.from(hlMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setHighlights(mergedHighlights);
      }

      // Merge habit logs
      const mergedHabits: Record<string, HabitDayLog> = { ...habitLogsRef.current };
      for (const h of pulledHabits) {
        const prev = mergedHabits[h.date];
        if (!prev || (h.minutesRead + (h.minutesWritten || 0)) >= (prev.minutesRead + (prev.minutesWritten || 0))) {
          mergedHabits[h.date] = h;
        }
      }
      await saveHabitLogs(mergedHabits);
      setHabitLogs(mergedHabits);

      // Merge Solis writing entries & highest-XP profile
      if (pulledWriting) {
        const entryMap = new Map<string, WritingEntry>(writingEntriesRef.current.map(e => [e.id, e]));
        for (const e of pulledWriting.entries || []) {
          entryMap.set(e.id, e);
        }
        const mergedEntries = Array.from(entryMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        await dbSaveWritingEntries(mergedEntries);
        setWritingEntries(mergedEntries);
        if (pulledWriting.podcasts || pulledWriting.tombstones?.deletedPodcastIds) {
          const localTomb = await getSyncTombstones();
          const mergedDeletedPods = {
            ...(localTomb.deletedPodcastIds || {}),
            ...(pulledWriting.tombstones?.deletedPodcastIds || {}),
          };
          await saveSyncTombstones({ ...localTomb, deletedPodcastIds: mergedDeletedPods });
          const mergedPods = mergePodcastLists(
            podcastEpisodesRef.current,
            pulledWriting.podcasts,
            mergedDeletedPods
          );
          await dbSavePodcastEpisodes(mergedPods);
          podcastEpisodesRef.current = mergedPods;
          setPodcastEpisodes(mergedPods);
        }
        if (pulledWriting.rss || pulledWriting.tombstones?.deletedFeedIds) {
          const localTomb = await getSyncTombstones();
          const mergedDeletedFeeds = {
            ...(localTomb.deletedFeedIds || {}),
            ...(pulledWriting.tombstones?.deletedFeedIds || {}),
          };
          await saveSyncTombstones({ ...localTomb, deletedFeedIds: mergedDeletedFeeds });
          const localRss = await buildRssSyncState();
          const mergedRss = mergeRssSyncState(
            { ...localRss, deletedFeedIds: mergedDeletedFeeds },
            pulledWriting.rss
          );
          await applyMergedRssSyncState(mergedRss);
        }

        if (
          pulledWriting.profile &&
          pulledWriting.profile.totalXp >= (writingProfileRef.current?.totalXp || 0)
        ) {
          await dbSaveWritingProfile(pulledWriting.profile);
          setWritingProfile(pulledWriting.profile);
        }

        if (pulledWriting.wisdom) {
          const mergedWisdom = mergeWisdomStates(wisdomStateRef.current, pulledWriting.wisdom);
          wisdomStateRef.current = mergedWisdom;
          setWisdomState(mergedWisdom);
          await dbSaveWisdomState(mergedWisdom);
        }

        if (pulledWriting.notifications) {
          const nextSettings = {
            ...settingsRef.current,
            notifications: normalizeNotificationPrefs(pulledWriting.notifications),
          };
          settingsRef.current = nextSettings;
          setSettings(nextSettings);
          await dbSaveSettings(nextSettings);
        }
      }

      setIsTursoConnected(true);
      return {
        success: true,
        message: `Synced ${linkedBooks.length} books, ${pulledHighlights.length} highlights, ${mergedNotes.length} notes & ${pulledWriting?.entries.length || writingEntriesRef.current.length} Solis drafts with Lunaris Cloud.`
      };
    } catch (err: any) {
      console.error('Solis Turso pull error:', err);
      return { success: false, message: `Pull error: ${err?.message || 'Check passphrase or connection'}` };
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Boot: load IndexedDB, default to Sunlit Ivory (solis-light), detect Turso Cloud, process #handoff= or #sync=
  useEffect(() => {
    async function init() {
      await ensureModernWebPolyfills();

      let storedSettings = await getSettings();
      // Ensure Solis defaults to Sunlit Ivory on fresh installs unless explicitly overridden
      let preferredTheme: WorkspaceTheme = normalizeWorkspaceTheme(storedSettings.theme, 'solis-light');
      try {
        const rawSolisTheme = localStorage.getItem('solis-theme');
        if (rawSolisTheme) {
          preferredTheme = normalizeWorkspaceTheme(rawSolisTheme, 'solis-light');
          if (preferredTheme !== rawSolisTheme) {
            localStorage.setItem('solis-theme', preferredTheme);
          }
        } else if (preferredTheme === 'midnight-slate' || preferredTheme === 'lunaris-dark') {
          preferredTheme = 'solis-light';
        }
      } catch {
        if (preferredTheme === 'midnight-slate') preferredTheme = 'solis-light';
      }
      storedSettings = { ...storedSettings, theme: preferredTheme };

      // Pure BYOK mode: clear any legacy server-managed Turso placeholder so user configures their personal Turso DB
      if (storedSettings.tursoUrl?.trim() === MANAGED_TURSO_URL) {
        storedSettings = {
          ...storedSettings,
          tursoUrl: '',
          tursoAuthToken: ''
        };
        await dbSaveSettings(storedSettings).catch(() => {});
      }

      const [
        storedBooks,
        storedNotes,
        storedHighlights,
        storedHabits,
        storedGoal,
        storedCards,
        storedEntries,
        storedProfile,
        storedWisdom,
        storedNotifs,
        storedPodcasts
      ] = await Promise.all([
        getBooks(),
        getNotes(),
        getAllHighlights(),
        getHabitLogs(),
        getHabitGoal(),
        getFlashcards(),
        getWritingEntries(),
        getWritingProfile(),
        getWisdomState(),
        getNotificationsInbox(),
        getPodcastEpisodes()
      ]);

      const linkedBooks = connectSeriesEpisodes(storedBooks);
      setBooks(linkedBooks);
      booksRef.current = linkedBooks;
      setNotes(storedNotes);
      notesRef.current = storedNotes;
      setHighlights(storedHighlights);
      highlightsRef.current = storedHighlights;
      setPodcastEpisodes(storedPodcasts);
      podcastEpisodesRef.current = storedPodcasts;
      setHabitLogs(storedHabits);
      habitLogsRef.current = storedHabits;
      setWisdomState(storedWisdom);
      wisdomStateRef.current = storedWisdom;
      setNotificationsInbox(storedNotifs);
      notificationsInboxRef.current = storedNotifs;
      setHabitGoal(storedGoal);
      setCards(storedCards);
      setWritingEntries(storedEntries);
      writingEntriesRef.current = storedEntries;
      setWritingProfile(storedProfile);
      writingProfileRef.current = storedProfile;

      let activeSettings = storedSettings;
      let autoPullAfterBoot = Boolean(
        activeSettings.tursoUrl && activeSettings.tursoAuthToken && activeSettings.encryptionPassphrase
      );

      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));

        const tabParam = urlParams.get('tab');
        if (tabParam === 'habits' || tabParam === 'studio' || tabParam === 'podcasts') {
          setActiveView(tabParam);
        }

        let shouldScrubHash = false;

        // 0. Incoming book/passage reflection handoff from Lunaris (#reflect=SOLREF1_...)
        const reflectToken = hashParams.get('reflect');
        if (reflectToken) {
          const decodedReflect = decodeReflectionPayload(reflectToken);
          if (decodedReflect) {
            setIncomingReflection(decodedReflect);
            setActiveView('studio');
          }
          shouldScrubHash = true;
        }

        // 1. Silent 1-tap handoff from linked Lunaris Reader (#handoff=OBSYNC1_...)
        const handoffToken = hashParams.get('handoff');
        if (handoffToken) {
          const decoded = decodeDirectSyncCode(handoffToken);
          if (decoded && decoded.tursoUrl && decoded.tursoAuthToken && decoded.encryptionPassphrase) {
            activeSettings = {
              ...activeSettings,
              tursoUrl: decoded.tursoUrl.trim(),
              tursoAuthToken: decoded.tursoAuthToken.trim(),
              encryptionPassphrase: decoded.encryptionPassphrase.trim()
            };
            await dbSaveSettings(activeSettings);
            autoPullAfterBoot = true;
          }
          shouldScrubHash = true;
        } else {
          // 2. Explicit Device Sync QR / Magic Link (#sync=... or ?sync=...)
          const syncCode =
            hashParams.get('sync') ||
            hashParams.get('code') ||
            urlParams.get('sync') ||
            urlParams.get('code');
          if (syncCode) {
            setSyncInitialCode(syncCode);
            setIsDeviceSyncOpen(true);
            urlParams.delete('sync');
            urlParams.delete('code');
            const cleanQuery = urlParams.toString();
            window.history.replaceState({}, '', `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}`);
            shouldScrubHash = false;
          }
        }

        if (shouldScrubHash) {
          window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`);
        }
      }

      settingsRef.current = activeSettings;
      setSettings(activeSettings);
      applyThemeToDocument(activeSettings.theme);
      if (activeSettings.tursoUrl && activeSettings.tursoAuthToken && activeSettings.encryptionPassphrase) {
        setIsTursoConnected(true);
      }

      setIsLoaded(true);

      // Silently pull latest Lunaris books, highlights, notes & Solis drafts on boot
      if (autoPullAfterBoot && activeSettings.tursoUrl && activeSettings.tursoAuthToken && activeSettings.encryptionPassphrase) {
        const res = await handlePullTurso(
          activeSettings.tursoUrl,
          activeSettings.tursoAuthToken,
          activeSettings.encryptionPassphrase
        );
        if (res.success) {
          showToast('☀️ Welcome back! Your desk is synced with Lunaris Cloud.');
        }
      }
    }

    init();
  }, [handlePullTurso, showToast]);

  const habitStats = useMemo<HabitStats>(() => {
    if (!isLoaded) {
      return {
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
      };
    }
    return computeHabitStats(habitLogs, habitGoal);
  }, [habitLogs, habitGoal, isLoaded]);

  // Save rated writing draft locally AND auto-push to shared Turso DB so Lunaris gets it immediately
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

    const nextEntries = [entry, ...writingEntriesRef.current.filter(e => e.id !== entry.id)];
    const nextNotes = [vaultNote, ...notesRef.current.filter(n => n.id !== vaultNote.id)];
    setWritingEntries(nextEntries);
    writingEntriesRef.current = nextEntries;
    setWritingProfile(updatedProfile);
    writingProfileRef.current = updatedProfile;
    setNotes(nextNotes);
    notesRef.current = nextNotes;

    await logWritingSession(
      durationMinutes,
      entry.analysis.metrics.wordCount,
      entry.xpEarned,
      entry.title,
      entry.dateKey
    );
    const updatedHabits = await getHabitLogs();
    setHabitLogs(updatedHabits);
    habitLogsRef.current = updatedHabits;

    // Auto-push to shared Turso Edge DB so Lunaris Reader stays instantly in sync
    const cfg = settingsRef.current;
    if (cfg.tursoUrl && cfg.tursoAuthToken && cfg.encryptionPassphrase) {
      const client = getTursoClient(cfg.tursoUrl, cfg.tursoAuthToken);
      try {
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
        showToast('☀️ Beautiful work! Your Solis draft is backed up to Lunaris Cloud.');
      } catch (err) {
        console.warn('Auto-push after writing save failed:', err);
      }
    }
  }, [showToast]);

  const handleToggleStarEntry = useCallback(async (entryId: string) => {
    const updated = writingEntriesRef.current.map(e =>
      e.id === entryId ? { ...e, starred: !e.starred } : e
    );
    setWritingEntries(updated);
    writingEntriesRef.current = updated;
    await dbSaveWritingEntries(updated);

    const cfg = settingsRef.current;
    if (cfg.tursoUrl && cfg.tursoAuthToken && cfg.encryptionPassphrase) {
      try {
        const client = getTursoClient(cfg.tursoUrl, cfg.tursoAuthToken);
        await syncWritingStateToTurso(
          client,
          { entries: updated, profile: writingProfileRef.current },
          cfg.encryptionPassphrase
        );
      } catch {}
    }
  }, []);

  const handleDeleteWritingEntry = useCallback(async (entryId: string) => {
    const { nextEntries, deletedNoteId } = await deleteWritingEntryEverywhere({
      entryId,
      entries: writingEntriesRef.current,
      profile: writingProfileRef.current,
      settings: settingsRef.current
    });
    setWritingEntries(nextEntries);
    writingEntriesRef.current = nextEntries;
    if (deletedNoteId) {
      const nextNotes = notesRef.current.filter(n => n.id !== deletedNoteId);
      setNotes(nextNotes);
      notesRef.current = nextNotes;
    }
    showToast('Draft removed from archive.');
  }, [showToast]);

  const handleOpenInLunaris = useCallback((noteId?: string) => {
    const url = buildCrossAppUrl('reader', settingsRef.current, {
      view: noteId ? 'note-editor' : undefined,
      noteId,
      booksCount: booksRef.current.length,
      notesCount: notesRef.current.length
    });
    navigateToCompanionApp(url);
  }, []);

  const handleManualSyncNow = useCallback(async () => {
    const cfg = settingsRef.current;
    if (!cfg.tursoUrl || !cfg.tursoAuthToken || !cfg.encryptionPassphrase) {
      setIsDeviceSyncOpen(true);
      return;
    }
    const pushRes = await handleSyncTurso(cfg.tursoUrl, cfg.tursoAuthToken, cfg.encryptionPassphrase);
    if (!pushRes.success) {
      showToast(pushRes.message);
      return;
    }
    const pullRes = await handlePullTurso(cfg.tursoUrl, cfg.tursoAuthToken, cfg.encryptionPassphrase);
    showToast(pullRes.message);
  }, [handleSyncTurso, handlePullTurso, showToast]);

  const handleExportVaultSyncFile = useCallback(async (passphrase: string) => {
    const bundle = {
      version: 1,
      exportedAt: Date.now(),
      notes: notesRef.current,
      books: booksRef.current,
      habitLogs: habitLogsRef.current,
      cards,
      writingEntries: writingEntriesRef.current,
      writingProfile: writingProfileRef.current
    };
    const encrypted = await workerEncryptData(bundle, passphrase);
    const blob = new Blob(
      [JSON.stringify({ format: 'obsidian-vaultsync', version: 1, exportedAt: bundle.exportedAt, payload: encrypted })],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `solis-vault-${getLocalTodayIso()}.vaultsync`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [cards]);

  const handleImportVaultSyncFile = useCallback(async (file: File, passphrase: string) => {
    try {
      const parsed = JSON.parse(await file.text());
      const encryptedPayload = parsed?.payload ?? parsed;
      const decrypted = await workerDecryptData<any>(encryptedPayload, passphrase);

      if (Array.isArray(decrypted.notes)) {
        for (const n of decrypted.notes) await dbSaveNote(n);
        setNotes(decrypted.notes);
      }
      if (Array.isArray(decrypted.books)) {
        const linked = connectSeriesEpisodes(decrypted.books);
        await saveBooksList(linked);
        setBooks(linked);
      }
      if (decrypted.habitLogs) {
        const merged = { ...habitLogsRef.current, ...decrypted.habitLogs };
        await saveHabitLogs(merged);
        setHabitLogs(merged);
      }
      if (Array.isArray(decrypted.cards)) {
        await dbSaveFlashcards(decrypted.cards);
        setCards(decrypted.cards);
      }
      if (Array.isArray(decrypted.writingEntries)) {
        await dbSaveWritingEntries(decrypted.writingEntries);
        setWritingEntries(decrypted.writingEntries);
      }
      if (decrypted.writingProfile) {
        await dbSaveWritingProfile(decrypted.writingProfile);
        setWritingProfile(decrypted.writingProfile);
      }
      return { success: true, message: 'Encrypted .vaultsync archive imported successfully!' };
    } catch {
      return { success: false, message: 'Could not decrypt .vaultsync file. Check your passphrase.' };
    }
  }, []);

  const handleExportVaultZip = useCallback(async () => {
    const zip = new JSZip();
    for (const note of notesRef.current) {
      zip.file(note.path || `${note.title}.md`, note.content);
    }
    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const a = document.createElement('a');
    a.href = url;
    a.download = `solis-vault-notes-${getLocalTodayIso()}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, []);

  const handleGenerateDailyNote = useCallback(async () => {
    const todayKey = getLocalTodayIso();
    const dailyNote: VaultNote = {
      id: `Daily Reading Log - ${todayKey}.md`,
      title: `Daily Reading Log - ${todayKey}`,
      path: `Daily Reading Log - ${todayKey}.md`,
      content: generateDailyReadingMarkdownNote(habitStats, habitGoal),
      tags: ['reading-log', 'writing-studio', 'habits', 'daily-notes'],
      links: ['Obsidian Vault', 'Habit Meter'],
      backlinks: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    await dbSaveNote(dailyNote);
    setNotes(prev => [dailyNote, ...prev.filter(n => n.id !== dailyNote.id)]);
    showToast('Saved Daily Reading & Writing Log to shared vault.');
  }, [habitStats, habitGoal, showToast]);

  const solisMenuItems = useMemo<OverflowMenuItem[]>(() => [
    {
      type: 'item',
      id: 'device-sync',
      label: 'Device Sync (QR / Code)',
      icon: <Smartphone className="w-3.5 h-3.5 text-cyan-400" />,
      badge: isTursoConnected ? 'Synced' : undefined,
      onSelect: () => setIsDeviceSyncOpen(true),
    },
    {
      type: 'item',
      id: 'export-zip',
      label: 'Export Vault Notes (.zip)',
      icon: <Download className="w-3.5 h-3.5" />,
      onSelect: handleExportVaultZip,
    },
    { type: 'separator', id: 'sep-settings' },
    {
      type: 'item',
      id: 'settings',
      label: 'Settings & Themes',
      icon: <Settings className="w-3.5 h-3.5" />,
      onSelect: () => setIsSettingsOpen(true),
    },
  ], [handleExportVaultZip, isTursoConnected]);

  // Evaluate local-first scheduled gentle notifications on load & visibility return (Solis)
  useEffect(() => {
    if (!isLoaded) return;
    const runCheck = () => {
      const prefs = normalizeNotificationPrefs(settingsRef.current.notifications);
      const { created, osPayloads } = evaluateScheduledNotifications({
        app: 'solis',
        prefs,
        books,
        highlights,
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
        const tab = parsed.searchParams.get('tab');
        if (tab === 'habits' || tab === 'studio' || tab === 'podcasts') {
          setActiveView(tab);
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
  }, [isLoaded, books, highlights, cards, habitLogs, habitStats, settings.notifications]);

  const handleSprintComplete = useCallback((wordCount: number, minutes: number) => {
    const prefs = normalizeNotificationPrefs(settingsRef.current.notifications);
    if (!prefs.enabled || !prefs.timerCompletions) return;
    const item: AppNotificationItem = {
      id: `notif-solis-sprint-${Date.now()}`,
      category: 'timer-complete',
      app: 'solis',
      title: `Writing sprint complete (${minutes}m)`,
      body: `You showed up and wrote ${wordCount} real words in Solis.`,
      createdAt: Date.now(),
      read: false,
      badgeLabel: 'Sprint Done',
      action: { kind: 'studio' },
    };
    const merged = trimNotificationInbox([item, ...notificationsInboxRef.current]);
    notificationsInboxRef.current = merged;
    setNotificationsInbox(merged);
    setActiveToast(item);
    void dbSaveNotificationsInbox(merged);
    if (prefs.osNotificationsEnabled) {
      void deliverOsNotification(item.title, item.body, {
        tag: item.id,
        url: '/writer',
        icon: '/icons/solis-icon.svg',
      });
    }
  }, []);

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
      id: `notif-solis-test-${Date.now()}`,
      category: 'test',
      app: 'solis',
      title: 'Solis writing reminders are ready',
      body: 'Calm local notifications are active for sprints, streaks, and daily quote sparks.',
      createdAt: Date.now(),
      read: false,
      badgeLabel: 'Test',
      action: { kind: 'studio' },
    };
    const merged = trimNotificationInbox([item, ...notificationsInboxRef.current]);
    notificationsInboxRef.current = merged;
    setNotificationsInbox(merged);
    setActiveToast(item);
    await dbSaveNotificationsInbox(merged);
    await deliverOsNotification(item.title, item.body, {
      tag: item.id,
      url: '/writer',
      icon: '/icons/solis-icon.svg',
    });
  }, []);

  const handleSelectNotification = useCallback((item: AppNotificationItem) => {
    const next = notificationsInboxRef.current.map((n) => (n.id === item.id ? { ...n, read: true } : n));
    notificationsInboxRef.current = next;
    setNotificationsInbox(next);
    void dbSaveNotificationsInbox(next);

    if (item.action?.kind === 'habits') {
      setActiveView('habits');
    } else if (item.action?.kind === 'solis-reflect') {
      setIncomingReflection(item.action.reflection);
      setActiveView('studio');
    } else {
      setActiveView('studio');
    }
  }, []);

  if (!isLoaded) {
    return (
      <div className="h-[100dvh] w-[100dvw] flex items-center justify-center bg-[#fcfaf4] text-[#92400e] font-mono text-sm">
        <div className="flex flex-col items-center gap-3 text-center px-4">
          <SolisLogo className="w-12 h-12 animate-pulse" />
          <span>Opening Solis — warming up your sunlit writing desk...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-[100dvw] flex flex-col bg-[var(--bg-primary)] overflow-hidden">
      {/* Unified Single Topbar (Twin Architecture with Lunaris) */}
      <header className="h-12 safe-top bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] px-3 sm:px-4 grid grid-cols-[1fr_auto] md:grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs select-none shrink-0 z-20">
        {/* Left: Brand Identity */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setActiveView('studio')}
            className="flex items-center gap-2 min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            aria-label="Solis Home"
          >
            <SolisLogo className="w-7 h-7 shrink-0 shadow-sm rounded-xl" />
            <span className="font-bold text-sm text-[var(--text-normal)] tracking-tight truncate">
              Solis
            </span>
          </button>
          <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md bg-amber-950/50 text-amber-300 border border-amber-700/40 shrink-0">
            Lv.{writingProfile.level}
          </span>
        </div>

        {/* Center (Desktop md+ only — mobile uses the 4-tab bottom nav, zero duplication) */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-1 bg-[var(--bg-primary)]/80 p-0.5 rounded-xl border border-[var(--border-subtle)]"
        >
          <button
            type="button"
            aria-current={activeView === 'studio' ? 'page' : undefined}
            onClick={() => setActiveView('studio')}
            className={`topbar-nav-tab px-3 py-1 rounded-lg text-xs flex items-center gap-1.5 transition-colors ${
              activeView === 'studio'
                ? 'bg-[var(--bg-secondary)] text-[var(--accent)] shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
          >
            <Feather className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Studio</span>
          </button>
          <button
            type="button"
            aria-current={activeView === 'podcasts' ? 'page' : undefined}
            onClick={() => setActiveView('podcasts')}
            data-testid="solis-nav-podcasts"
            className={`topbar-nav-tab px-3 py-1 rounded-lg text-xs flex items-center gap-1.5 transition-colors ${
              activeView === 'podcasts'
                ? 'bg-[var(--bg-secondary)] text-amber-400 shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Podcasts</span>
          </button>
          <button
            type="button"
            aria-current={activeView === 'habits' ? 'page' : undefined}
            onClick={() => setActiveView('habits')}
            className={`topbar-nav-tab px-3 py-1 rounded-lg text-xs flex items-center gap-1.5 transition-colors ${
              activeView === 'habits'
                ? 'bg-[var(--bg-secondary)] text-amber-400 shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
          >
            <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Habits</span>
          </button>
        </nav>

        {/* Right: 4 Calm Controls (Sun/Moon + Sync + ⋯ OverflowMenu + Lunaris ↗ on desktop) */}
        <div className="flex items-center justify-end gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleSunMoonTheme}
            aria-label={isLightTheme ? 'Switch to Dark Moon theme' : 'Switch to Sunlit Ivory theme'}
            title={isLightTheme ? 'Switch to Dark Moon theme' : 'Switch to Sunlit Ivory theme'}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-tertiary)] transition-colors"
          >
            {isLightTheme ? (
              <Moon className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
            )}
          </button>

          <NotificationBell
            appName="Solis"
            items={notificationsInbox}
            prefs={settings.notifications}
            onSelectItem={handleSelectNotification}
            onMarkAllRead={() => {
              const next = notificationsInboxRef.current.map((n) => ({ ...n, read: true }));
              notificationsInboxRef.current = next;
              setNotificationsInbox(next);
              void dbSaveNotificationsInbox(next);
            }}
            onClearAll={() => {
              notificationsInboxRef.current = [];
              setNotificationsInbox([]);
          setPodcastEpisodes([]);
          podcastEpisodesRef.current = [];
              void dbSaveNotificationsInbox([]);
            }}
            onEnableOsAlerts={handleEnableOsAlerts}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />

          <button
            type="button"
            onClick={handleManualSyncNow}
            disabled={isSyncing}
            aria-label={isTursoConnected ? 'Sync now with Lunaris Cloud' : 'Connect Vault Sync'}
            title={isTursoConnected ? 'Sync now with shared Lunaris Turso Cloud' : 'Connect Vault Passphrase to sync with Lunaris Reader'}
            className={`relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              isTursoConnected
                ? 'bg-emerald-950/40 border-emerald-700/40 text-emerald-300 hover:bg-emerald-900/40'
                : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">{isTursoConnected ? 'Sync' : 'Connect'}</span>
          </button>

          <OverflowMenu
            label="Solis tools and settings"
            items={solisMenuItems}
            statusDot={isTursoConnected ? 'synced' : 'none'}
          />

          <button
            type="button"
            onClick={() => handleOpenInLunaris()}
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#181828] hover:bg-[#23233b] border border-purple-500/40 text-purple-100 font-semibold text-xs shadow-xs transition-all"
            title="Open Linked Lunaris Dark Moon Reader (auto-synced via shared Turso Cloud)"
          >
            <LunarisLogo className="w-4 h-4 shrink-0" />
            <span>Lunaris</span>
            <ExternalLink className="w-3 h-3 shrink-0 text-purple-300" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Live Sync Toast (suppressed while modal dialogs are open) */}
      {syncToast && !isDeviceSyncOpen && !isSettingsOpen && !isStreakModalOpen && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-14 right-3 sm:right-5 z-50 px-3.5 py-2 rounded-xl bg-[var(--bg-secondary)] border border-emerald-700/50 text-emerald-300 text-xs font-medium shadow-2xl flex items-center gap-2 solis-milestone-pill"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{syncToast}</span>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 overflow-hidden bg-[var(--surface-pane)] relative">
        {activeView === 'studio' && (
          <WritingStudio
            books={books}
            notes={notes}
            highlights={highlights}
            writingEntries={writingEntries}
            writingProfile={writingProfile}
            habitStats={habitStats}
            geminiApiKey={settings.geminiApiKey}
            incomingReflection={incomingReflection}
            onConsumeIncomingReflection={() => setIncomingReflection(null)}
            onBackToLunaris={() => handleOpenInLunaris()}
            onSaveWritingDraft={handleSaveWritingDraft}
            onOpenVaultNote={(noteId) => handleOpenInLunaris(noteId)}
            onToggleStarEntry={handleToggleStarEntry}
            onDeleteEntry={handleDeleteWritingEntry}
            onSprintComplete={handleSprintComplete}
            onExpandToPodcast={(draft) => {
              setPodcastSeed({ nonce: Date.now(), format: 'deep-dive', draft });
              setActiveView('podcasts');
            }}
          />
        )}

        {activeView === 'podcasts' && (
          <PodcastStudioView
            appOrigin="solis"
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
            writingEntries={writingEntries}
            books={books}
            highlights={highlights}
            geminiApiKey={settings.geminiApiKey}
            seedRequest={podcastSeed}
            onStartFollowUpDraft={(title, promptText) => {
              setIncomingReflection({
                bookTitle: title,
                quoteText: promptText,
                source: 'wisdom',
              });
              setActiveView('studio');
            }}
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
              await dbSaveNote(note);
              setNotes((prev) => [note, ...prev.filter((n) => n.id !== note.id)]);
            }}
          />
        )}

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
                await logReadingSession(mins, 0, 'Reading Session');
                const updated = await getHabitLogs();
                setHabitLogs(updated);
              }}
              onGenerateDailyNote={handleGenerateDailyNote}
              onOpenStreakCard={() => setIsStreakModalOpen(true)}
              onOpenWritingStudio={() => setActiveView('studio')}
            />
          </div>
        )}
      </main>

      {/* Calm 3-Tab Mobile Bottom Navigation Bar (< md) */}
      <nav
        aria-label="Solis Mobile Navigation"
        className="md:hidden bg-[var(--bg-secondary)]/95 backdrop-blur-md border-t border-[var(--border-subtle)] px-2 pt-1 safe-bottom grid grid-cols-4 gap-1 shrink-0 z-30 select-none"
      >
        <button
          type="button"
          aria-current={activeView === 'studio' ? 'page' : undefined}
          onClick={() => setActiveView('studio')}
          className={`touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium ${
            activeView === 'studio' ? 'text-amber-400 bg-amber-950/40 font-semibold' : 'text-[var(--text-muted)]'
          }`}
        >
          <Feather className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>Studio</span>
        </button>

        <button
          type="button"
          aria-current={activeView === 'podcasts' ? 'page' : undefined}
          onClick={() => setActiveView('podcasts')}
          className={`touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium ${
            activeView === 'podcasts' ? 'text-amber-400 bg-amber-950/40 font-semibold' : 'text-[var(--text-muted)]'
          }`}
        >
          <Headphones className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>Podcasts</span>
        </button>

        <button
          type="button"
          aria-current={activeView === 'habits' ? 'page' : undefined}
          onClick={() => setActiveView('habits')}
          className={`touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium ${
            activeView === 'habits' ? 'text-amber-400 bg-amber-950/40 font-semibold' : 'text-[var(--text-muted)]'
          }`}
        >
          <Flame className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>Habits</span>
        </button>

        <button
          type="button"
          onClick={() => handleOpenInLunaris()}
          className="touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold text-purple-300 bg-purple-950/30"
        >
          <LunarisLogo className="w-5 h-5 mb-0.5" />
          <span>Lunaris</span>
        </button>
      </nav>

      {/* Modals */}
      <DeviceSyncModal
        isOpen={isDeviceSyncOpen}
        onClose={() => {
          setIsDeviceSyncOpen(false);
          setSyncInitialCode('');
        }}
        settings={settings}
        onUpdateSettings={async (newSettings) => {
          settingsRef.current = newSettings;
          setSettings(newSettings);
          if (newSettings.theme) {
            applyThemeToDocument(newSettings.theme);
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
        }}
        booksCount={books.length}
        notesCount={notes.length}
        initialCode={syncInitialCode}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        appMode="solis"
        onSendTestNotification={handleSendTestNotification}
        onUpdateSettings={async (newSettings) => {
          settingsRef.current = newSettings;
          setSettings(newSettings);
          applyThemeToDocument(newSettings.theme);
          await dbSaveSettings(newSettings);
          if (newSettings.tursoUrl && newSettings.tursoAuthToken && newSettings.encryptionPassphrase) {
            setIsTursoConnected(true);
          }
        }}
        onClearAllData={async (options) => {
          const includeCredentials = options?.includeCredentials ?? false;
          await dbClearAllData({ includeCredentials });
          if (includeCredentials) {
            const fresh = await getSettings();
            setSettings(fresh);
            setIsTursoConnected(false);
          }
          setBooks([]);
          setNotes([]);
          setHighlights([]);
          setHabitLogs({});
          setWritingEntries([]);
          setWritingProfile(createEmptyWritingProfile());
          setWisdomState(createEmptyWisdomState());
          setNotificationsInbox([]);
        }}
        onExportVaultZip={handleExportVaultZip}
        onSyncTurso={handleSyncTurso}
        onPullTurso={handlePullTurso}
        onOpenDeviceSync={() => {
          setIsSettingsOpen(false);
          setIsDeviceSyncOpen(true);
        }}
        onOpenWhatsNew={() => setIsWhatsNewOpen(true)}
      />

      <StreakInfographicCard
        stats={habitStats}
        goal={habitGoal}
        isOpen={isStreakModalOpen}
        onClose={() => setIsStreakModalOpen(false)}
      />

      <PwaUpdateManager
        appName="Solis"
        isChangelogOpen={isWhatsNewOpen}
        onOpenChangelog={() => setIsWhatsNewOpen(true)}
        onCloseChangelog={() => setIsWhatsNewOpen(false)}
      />

      <NotificationToast
        item={activeToast}
        onSelect={handleSelectNotification}
        onDismiss={() => setActiveToast(null)}
      />
    </div>
  );
};
