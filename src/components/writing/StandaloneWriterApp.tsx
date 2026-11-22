'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import JSZip from 'jszip';
import {
  Feather,
  Flame,
  Share2,
  BookOpen,
  Smartphone,
  Settings,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  CloudUpload
} from 'lucide-react';
import { Book, BookHighlight } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { HabitDayLog, HabitGoal, HabitStats } from '@/types/habit';
import { Flashcard } from '@/types/flashcard';
import { WritingEntry, WritingProfile } from '@/types/writing';
import { WorkspaceSettings } from '@/types/workspace';
import {
  getBooks,
  saveBooksList,
  getNotes,
  saveNote as dbSaveNote,
  getAllHighlights,
  getFlashcards,
  saveFlashcards as dbSaveFlashcards,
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
  syncWritingStateToTurso,
  fetchWritingStateFromTurso,
  getSyncedBookIdsFromTurso,
  decodeDirectSyncCode,
  MANAGED_TURSO_URL,
  MANAGED_TURSO_TOKEN,
  checkManagedTursoAvailable
} from '@/lib/turso/tursoClient';
import { connectSeriesEpisodes } from '@/lib/metadata/seriesDetector';
import { buildGraphData } from '@/lib/graph/graphBuilder';
import { createEmptyWritingProfile } from '@/lib/writing/gamification';
import { ensureModernWebPolyfills, getLocalTodayIso } from '@/lib/modernWeb';
import { workerEncryptData, workerDecryptData } from '@/lib/workers/workerBridge';
import { buildCrossAppUrl } from '@/lib/appLinks';

import { WritingStudio } from '@/components/writing/WritingStudio';
import { HabitMeter } from '@/components/habits/HabitMeter';
import { StreakInfographicCard } from '@/components/habits/StreakInfographicCard';
import { KnowledgeGraphView } from '@/components/notes/KnowledgeGraphView';
import { DeviceSyncModal } from '@/components/modals/DeviceSyncModal';
import { SettingsModal } from '@/components/modals/SettingsModal';

type WriterView = 'studio' | 'habits' | 'graph';

export const StandaloneWriterApp: React.FC = () => {
  const [books, setBooks] = useState<Book[]>([]);
  const [notes, setNotes] = useState<VaultNote[]>([]);
  const [highlights, setHighlights] = useState<BookHighlight[]>([]);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [habitLogs, setHabitLogs] = useState<Record<string, HabitDayLog>>({});
  const [habitGoal, setHabitGoal] = useState<HabitGoal>(defaultGoal);
  const [writingEntries, setWritingEntries] = useState<WritingEntry[]>([]);
  const [writingProfile, setWritingProfile] = useState<WritingProfile>(() => createEmptyWritingProfile());
  const [settings, setSettings] = useState<WorkspaceSettings>(defaultSettings);

  const [activeView, setActiveView] = useState<WriterView>('studio');
  const [isLoaded, setIsLoaded] = useState(false);
  const [isTursoConnected, setIsTursoConnected] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncToast, setSyncToast] = useState<string>('');

  const [isDeviceSyncOpen, setIsDeviceSyncOpen] = useState(false);
  const [syncInitialCode, setSyncInitialCode] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isStreakModalOpen, setIsStreakModalOpen] = useState(false);

  const settingsRef = useRef<WorkspaceSettings>(defaultSettings);
  const booksRef = useRef<Book[]>([]);
  const notesRef = useRef<VaultNote[]>([]);
  const habitLogsRef = useRef<Record<string, HabitDayLog>>({});
  const writingEntriesRef = useRef<WritingEntry[]>([]);
  const writingProfileRef = useRef<WritingProfile>(writingProfile);

  useEffect(() => { settingsRef.current = settings; }, [settings]);
  useEffect(() => { booksRef.current = books; }, [books]);
  useEffect(() => { notesRef.current = notes; }, [notes]);
  useEffect(() => { habitLogsRef.current = habitLogs; }, [habitLogs]);
  useEffect(() => { writingEntriesRef.current = writingEntries; }, [writingEntries]);
  useEffect(() => { writingProfileRef.current = writingProfile; }, [writingProfile]);

  const showToast = useCallback((msg: string) => {
    setSyncToast(msg);
    setTimeout(() => {
      setSyncToast(prev => (prev === msg ? '' : prev));
    }, 4500);
  }, []);

  // Push local writing state, notes, habits & book metadata to shared Turso DB
  const handleSyncTurso = useCallback(async (url: string, token: string, passphrase: string) => {
    try {
      setIsSyncing(true);
      const client = getTursoClient(url, token);
      await initTursoSchema(client);
      const noteCount = await syncNotesToTurso(client, notesRef.current, passphrase);
      const bookCount = await syncBooksToTurso(client, booksRef.current, passphrase);
      const habitCount = await syncHabitsToTurso(client, Object.values(habitLogsRef.current), passphrase);
      await syncWritingStateToTurso(
        client,
        { entries: writingEntriesRef.current, profile: writingProfileRef.current },
        passphrase
      );
      setIsTursoConnected(true);
      return {
        success: true,
        message: `Synced ${writingEntriesRef.current.length} Atelier drafts, ${noteCount} notes, ${bookCount} books & ${habitCount} habit days to shared Turso Cloud.`
      };
    } catch (err: any) {
      console.error('Writer Turso push error:', err);
      return { success: false, message: `Sync error: ${err?.message || 'Check passphrase and network'}` };
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Pull & merge latest books, notes, habits & Atelier state from shared Turso DB
  const handlePullTurso = useCallback(async (url: string, token: string, passphrase: string) => {
    try {
      setIsSyncing(true);
      const client = getTursoClient(url, token);
      await initTursoSchema(client);

      const [pulledNotes, pulledBooks, pulledHabits, syncedBookIds, pulledWriting] = await Promise.all([
        fetchNotesFromTurso(client, passphrase),
        fetchBooksFromTurso(client, passphrase),
        fetchHabitsFromTurso(client, passphrase),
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

      // Merge Atelier writing entries & highest-XP profile
      if (pulledWriting) {
        const entryMap = new Map<string, WritingEntry>(writingEntriesRef.current.map(e => [e.id, e]));
        for (const e of pulledWriting.entries || []) {
          entryMap.set(e.id, e);
        }
        const mergedEntries = Array.from(entryMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        await dbSaveWritingEntries(mergedEntries);
        setWritingEntries(mergedEntries);

        if (
          pulledWriting.profile &&
          pulledWriting.profile.totalXp >= (writingProfileRef.current?.totalXp || 0)
        ) {
          await dbSaveWritingProfile(pulledWriting.profile);
          setWritingProfile(pulledWriting.profile);
        }
      }

      setIsTursoConnected(true);
      return {
        success: true,
        message: `Synced ${linkedBooks.length} books, ${mergedNotes.length} notes, ${Object.keys(mergedHabits).length} habit days & ${pulledWriting?.entries.length || writingEntriesRef.current.length} Atelier drafts from Obsidian Cloud.`
      };
    } catch (err: any) {
      console.error('Writer Turso pull error:', err);
      return { success: false, message: `Pull error: ${err?.message || 'Check passphrase or connection'}` };
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Boot: load IndexedDB, detect built-in Turso Edge Cloud, process #handoff= or #sync= links
  useEffect(() => {
    async function init() {
      await ensureModernWebPolyfills();

      let storedSettings = await getSettings();
      if (!storedSettings.tursoUrl?.trim() || !storedSettings.tursoAuthToken?.trim()) {
        const hasManaged = await checkManagedTursoAvailable();
        if (hasManaged) {
          storedSettings = {
            ...storedSettings,
            tursoUrl: MANAGED_TURSO_URL,
            tursoAuthToken: MANAGED_TURSO_TOKEN
          };
        }
      }

      const [
        storedBooks,
        storedNotes,
        storedHighlights,
        storedHabits,
        storedGoal,
        storedCards,
        storedEntries,
        storedProfile
      ] = await Promise.all([
        getBooks(),
        getNotes(),
        getAllHighlights(),
        getHabitLogs(),
        getHabitGoal(),
        getFlashcards(),
        getWritingEntries(),
        getWritingProfile()
      ]);

      const linkedBooks = connectSeriesEpisodes(storedBooks);
      setBooks(linkedBooks);
      booksRef.current = linkedBooks;
      setNotes(storedNotes);
      notesRef.current = storedNotes;
      setHighlights(storedHighlights);
      setHabitLogs(storedHabits);
      habitLogsRef.current = storedHabits;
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
        if (tabParam === 'habits' || tabParam === 'graph' || tabParam === 'studio') {
          setActiveView(tabParam);
        }

        // 1. Silent 1-tap handoff from linked Obsidian Reader App (#handoff=OBSYNC1_...)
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
          window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`);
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
          }
        }
      }

      settingsRef.current = activeSettings;
      setSettings(activeSettings);
      document.documentElement.setAttribute('data-theme', activeSettings.theme);
      if (activeSettings.tursoUrl && activeSettings.tursoAuthToken && activeSettings.encryptionPassphrase) {
        setIsTursoConnected(true);
      }

      setIsLoaded(true);

      // Silently pull latest books, notes, highlights & drafts from shared Turso DB on open
      if (autoPullAfterBoot && activeSettings.tursoUrl && activeSettings.tursoAuthToken && activeSettings.encryptionPassphrase) {
        const res = await handlePullTurso(
          activeSettings.tursoUrl,
          activeSettings.tursoAuthToken,
          activeSettings.encryptionPassphrase
        );
        if (res.success) {
          showToast('Linked & synced with Obsidian Reader Cloud');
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

  const graphData = useMemo(() => buildGraphData(books, notes), [books, notes]);

  // Save rated writing draft locally AND auto-push to shared Turso DB so Obsidian Reader gets it immediately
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

    // Auto-push to shared Turso Edge DB so Obsidian Reader stays instantly in sync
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
        showToast('Draft synced to Obsidian Reader Cloud!');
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

  const handleOpenInReader = useCallback((noteId?: string) => {
    const url = buildCrossAppUrl('reader', settingsRef.current, {
      view: noteId ? 'note-editor' : undefined,
      noteId,
      booksCount: booksRef.current.length,
      notesCount: notesRef.current.length
    });
    window.open(url, '_blank', 'noopener,noreferrer');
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
    a.download = `atelier-vault-${getLocalTodayIso()}.vaultsync`;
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
    a.download = `atelier-vault-notes-${getLocalTodayIso()}.zip`;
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
      links: ['Knowledge Graph', 'Habit Meter'],
      backlinks: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    await dbSaveNote(dailyNote);
    setNotes(prev => [dailyNote, ...prev.filter(n => n.id !== dailyNote.id)]);
    showToast('Saved Daily Reading & Writing Log note to shared vault.');
  }, [habitStats, habitGoal, showToast]);

  if (!isLoaded) {
    return (
      <div className="h-[100dvh] w-[100dvw] flex items-center justify-center bg-[#16161a] text-amber-400 font-mono text-sm">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
          <span>Opening Atelier Writer Studio...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-[100dvw] flex flex-col bg-[var(--bg-primary)] overflow-hidden">
      {/* Top Linked Companion Header */}
      <header className="min-h-12 py-1.5 safe-top bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] px-3 sm:px-4 flex items-center justify-between gap-2 text-xs select-none shrink-0 z-20">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-500 to-rose-600 flex items-center justify-center text-white shadow-sm shrink-0">
            <Feather className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 hidden sm:block">
            <div className="font-bold text-xs text-[var(--text-normal)] flex items-center gap-1.5 truncate">
              <span>Atelier Writer</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-amber-950/70 text-amber-300 border border-amber-700/50">
                Lv.{writingProfile.level}
              </span>
            </div>
            <div className="text-[10px] text-[var(--text-faint)] truncate">
              {books.length} Linked Books • {notes.length} Vault Notes
            </div>
          </div>

          {/* Sub-view Switcher */}
          <div className="flex items-center bg-[var(--bg-primary)] p-0.5 rounded-lg border border-[var(--border-subtle)] overflow-x-auto no-scrollbar sm:ml-2">
            <button
              type="button"
              onClick={() => setActiveView('studio')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeView === 'studio'
                  ? 'bg-gradient-to-r from-amber-600 to-rose-600 text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-white'
              }`}
            >
              <Feather className="w-3 h-3 shrink-0" />
              <span>Studio</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('habits')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeView === 'habits'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-amber-300'
              }`}
            >
              <Flame className="w-3 h-3 shrink-0" />
              <span>Habits</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('graph')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeView === 'graph'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-purple-300'
              }`}
            >
              <Share2 className="w-3 h-3 shrink-0" />
              <span>Graph</span>
            </button>
          </div>
        </div>

        {/* Right Actions: Sync + Device Pair + Settings + Linked Reader App */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleManualSyncNow}
            disabled={isSyncing}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-all ${
              isTursoConnected
                ? 'bg-emerald-950/50 border-emerald-700/50 text-emerald-300 hover:bg-emerald-900/50'
                : 'bg-amber-950/50 border-amber-700/50 text-amber-300 hover:bg-amber-900/50'
            }`}
            title={isTursoConnected ? 'Sync now with shared Turso Cloud' : 'Connect Vault Passphrase to Sync with Obsidian Reader'}
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
            <span className="hidden md:inline">{isTursoConnected ? 'Synced' : 'Connect Sync'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsDeviceSyncOpen(true)}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-cyan-950/50 border border-cyan-800/50 text-cyan-300 hover:bg-cyan-900/50 transition-all"
            title="Pair Device via QR Code, Magic Link, or 6-char Code"
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">Device Sync</span>
          </button>

          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            aria-label="Writer Settings"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-white hover:bg-[var(--bg-tertiary)] transition-colors"
            title="Themes & Turso Settings"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => handleOpenInReader()}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white font-semibold text-[11px] shadow-sm transition-all"
            title="Open Linked Obsidian Reader PWA (auto-synced via shared Turso Cloud)"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Obsidian Reader</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </button>
        </div>
      </header>

      {/* Live Sync Toast */}
      {syncToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-14 right-3 sm:right-5 z-50 px-3.5 py-2 rounded-xl bg-emerald-950/95 border border-emerald-700/60 text-emerald-200 text-xs font-medium shadow-2xl flex items-center gap-2 animate-in fade-in"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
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
            onSaveWritingDraft={handleSaveWritingDraft}
            onOpenVaultNote={(noteId) => handleOpenInReader(noteId)}
            onToggleStarEntry={handleToggleStarEntry}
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

        {activeView === 'graph' && (
          <div className="h-full">
            <KnowledgeGraphView
              graphData={graphData}
              onSelectNode={(node) => {
                if (node.type === 'note') {
                  const note = notes.find(n => n.id === node.dataRef || n.title === node.label);
                  if (note) handleOpenInReader(note.id);
                } else if (node.type === 'book') {
                  handleOpenInReader();
                }
              }}
            />
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (< md) */}
      <nav
        aria-label="Writer Mobile Navigation"
        className="md:hidden bg-[var(--bg-primary)]/95 backdrop-blur-md border-t border-[var(--border-subtle)] px-1 pt-1 safe-bottom grid grid-cols-5 gap-0.5 shrink-0 z-30 select-none"
      >
        <button
          type="button"
          onClick={() => setActiveView('studio')}
          className={`touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium ${
            activeView === 'studio' ? 'text-amber-400 bg-amber-950/40' : 'text-[var(--text-muted)]'
          }`}
        >
          <Feather className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>Studio</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('habits')}
          className={`touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium ${
            activeView === 'habits' ? 'text-amber-400 bg-amber-950/40' : 'text-[var(--text-muted)]'
          }`}
        >
          <Flame className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>Habits</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('graph')}
          className={`touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium ${
            activeView === 'graph' ? 'text-purple-400 bg-purple-950/40' : 'text-[var(--text-muted)]'
          }`}
        >
          <Share2 className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>Graph</span>
        </button>

        <button
          type="button"
          onClick={() => setIsDeviceSyncOpen(true)}
          className="touch-target relative flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium text-cyan-300"
        >
          <CloudUpload className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>Sync</span>
          {isTursoConnected && (
            <span className="absolute top-1.5 right-3 w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => handleOpenInReader()}
          className="touch-target flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-semibold text-purple-300 bg-purple-950/30"
        >
          <BookOpen className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span>Reader ↗</span>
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
        onUpdateSettings={async (newSettings) => {
          settingsRef.current = newSettings;
          setSettings(newSettings);
          await dbSaveSettings(newSettings);
          if (newSettings.tursoUrl && newSettings.tursoAuthToken && newSettings.encryptionPassphrase) {
            setIsTursoConnected(true);
          }
        }}
        onClearAllData={async () => {
          await dbClearAllData();
          setBooks([]);
          setNotes([]);
          setHabitLogs({});
          setWritingEntries([]);
          setWritingProfile(createEmptyWritingProfile());
        }}
        onExportVaultZip={handleExportVaultZip}
        onSyncTurso={handleSyncTurso}
        onPullTurso={handlePullTurso}
        onOpenDeviceSync={() => {
          setIsSettingsOpen(false);
          setIsDeviceSyncOpen(true);
        }}
      />

      <StreakInfographicCard
        stats={habitStats}
        goal={habitGoal}
        isOpen={isStreakModalOpen}
        onClose={() => setIsStreakModalOpen(false)}
      />
    </div>
  );
};
