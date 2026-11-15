'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import JSZip from 'jszip';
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
  Lightbulb
} from 'lucide-react';

// Types
import { Book, BookHighlight } from '@/types/book';
import { VaultNote, GraphNode } from '@/types/vault';
import { AudiobookTranscript, TranscriptCue } from '@/types/transcript';
import { ActiveView, SidebarTab, WorkspaceSettings } from '@/types/workspace';
import { HabitGoal, HabitStats, HabitDayLog } from '@/types/habit';
import { Flashcard, FlashcardGrade, HeadwayInspiration } from '@/types/flashcard';

// Storage, Crypto & Turso Database
import { 
  getBooks, 
  saveBook, 
  deleteBook as dbDeleteBook,
  getNotes, 
  saveNote as dbSaveNote, 
  deleteNote as dbDeleteNote,
  getHighlights,
  saveHighlight as dbSaveHighlight,
  getTranscript,
  saveTranscript as dbSaveTranscript,
  getFlashcards,
  saveFlashcards as dbSaveFlashcards,
  saveFlashcard as dbSaveFlashcard,
  deleteFlashcard as dbDeleteFlashcard,
  getSettings,
  saveSettings as dbSaveSettings,
  clearAllData as dbClearAllData,
  defaultSettings
} from '@/lib/storage/idb';
import { pickVaultDirectory, readMarkdownFilesFromDir, writeMarkdownFileToDir } from '@/lib/storage/fsa';
import { DEMO_BOOKS, DEMO_NOTES, DEMO_TRANSCRIPT } from '@/lib/demoData';
import { buildGraphData } from '@/lib/graph/graphBuilder';
import { parseEpub } from '@/lib/parsers/epubParser';
import { 
  getHabitLogs, 
  getHabitGoal, 
  saveHabitGoal, 
  logReadingSession, 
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
  fetchHabitsFromTurso 
} from '@/lib/turso/tursoClient';
import { calculateNextReview, isCardDue, createFlashcardFromHighlight } from '@/lib/spacedRepetition/sm2';
import { HEADWAY_INSPIRATIONS } from '@/lib/inspirations/headwayInspirations';

// Components
import { RibbonBar } from '@/components/layout/RibbonBar';
import { LeftSidebar } from '@/components/layout/LeftSidebar';
import { RightSidebar } from '@/components/layout/RightSidebar';
import { StatusBar } from '@/components/layout/StatusBar';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { GuidedTour } from '@/components/layout/GuidedTour';

// Readers, Editors, Habit Meter, Flashcards & Inspirations
import { EpubReader } from '@/components/readers/EpubReader';
import { PdfReader } from '@/components/readers/PdfReader';
import { AudioBookPlayer } from '@/components/readers/AudioBookPlayer';
import { ComicReader } from '@/components/readers/ComicReader';
import { MarkdownEditor } from '@/components/notes/MarkdownEditor';
import { KnowledgeGraphView } from '@/components/notes/KnowledgeGraphView';
import { HabitMeter } from '@/components/habits/HabitMeter';
import { StreakInfographicCard } from '@/components/habits/StreakInfographicCard';
import { FlashcardDeck } from '@/components/spacedRepetition/FlashcardDeck';
import { DailyInspirations } from '@/components/inspirations/DailyInspirations';

// Modals
import { ImportModal } from '@/components/modals/ImportModal';
import { SettingsModal } from '@/components/modals/SettingsModal';

export default function Home() {
  // Core Data
  const [books, setBooks] = useState<Book[]>([]);
  const [notes, setNotes] = useState<VaultNote[]>([]);
  const [highlights, setHighlights] = useState<BookHighlight[]>([]);
  const [transcripts, setTranscripts] = useState<Record<string, AudiobookTranscript>>({});
  const [settings, setSettings] = useState<WorkspaceSettings>(defaultSettings);
  const [habitLogs, setHabitLogs] = useState<Record<string, HabitDayLog>>({});
  const [habitGoal, setHabitGoal] = useState<HabitGoal>(defaultGoal);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [isStreakModalOpen, setIsStreakModalOpen] = useState(false);
  const [isWhispersyncActive, setIsWhispersyncActive] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isTursoConnected, setIsTursoConnected] = useState(false);

  // Active Selections
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [selectedNote, setSelectedNote] = useState<VaultNote | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>('library');
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('books');

  // Sidebar Toggles
  const [isLeftSidebarOpen, setIsLeftSidebarOpen] = useState(true);
  const [isRightSidebarOpen, setIsRightSidebarOpen] = useState(false);

  // Modals & Tour
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);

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

  // Load Initial Data from IndexedDB
  useEffect(() => {
    async function init() {
      const storedSettings = await getSettings();
      setSettings(storedSettings);
      document.documentElement.setAttribute('data-theme', storedSettings.theme);
      if (storedSettings.tursoUrl && storedSettings.tursoAuthToken && storedSettings.encryptionPassphrase) {
        setIsTursoConnected(true);
      }

      const storedBooks = await getBooks();
      const storedNotes = await getNotes();
      const storedHabits = await getHabitLogs();
      const storedGoal = await getHabitGoal();
      const storedCards = await getFlashcards();

      setBooks(storedBooks);
      setNotes(storedNotes);
      setHabitLogs(storedHabits);
      setHabitGoal(storedGoal);

      if (storedCards.length === 0) {
        const todayStr = new Date().toISOString().split('T')[0];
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
      } else {
        setCards(storedCards);
      }

      if (storedBooks.length > 0) {
        setSelectedBook(storedBooks[0]);
        const bookHighlights = await getHighlights(storedBooks[0].id);
        setHighlights(bookHighlights);
      }
      if (storedNotes.length > 0) {
        setSelectedNote(storedNotes[0]);
      }

      setIsLoaded(true);
    }
    init();
  }, []);

  // Compute Habit Stats on client mount
  const [habitStats, setHabitStats] = useState<HabitStats>(() => ({
    currentStreak: 0,
    longestStreak: 0,
    totalMinutesAllTime: 0,
    totalDaysRead: 0,
    todayMinutes: 0,
    todayPages: 0,
    todayCompleted: false,
    history: {}
  }));

  useEffect(() => {
    if (isLoaded) {
      setHabitStats(computeHabitStats(habitLogs, habitGoal));
    }
  }, [habitLogs, habitGoal, isLoaded]);

  // Update highlights whenever selectedBook changes
  useEffect(() => {
    if (selectedBook) {
      getHighlights(selectedBook.id).then(setHighlights);
      getTranscript(selectedBook.id).then(t => {
        if (t) setTranscripts(prev => ({ ...prev, [selectedBook.id]: t }));
      });
    }
  }, [selectedBook]);

  // Load Demo Data
  const handleLoadDemoData = useCallback(async () => {
    for (const b of DEMO_BOOKS) {
      await saveBook(b);
    }
    for (const n of DEMO_NOTES) {
      await dbSaveNote(n);
    }
    await dbSaveTranscript(DEMO_TRANSCRIPT);

    // Seed habit logs with initial active streak
    const today = new Date();
    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const dateKey = d.toISOString().split('T')[0];
      await logReadingSession(25, 12, 'Atomic Habits & Feedback Loops');
    }
    const updatedHabits = await getHabitLogs();
    setHabitLogs(updatedHabits);

    setBooks(DEMO_BOOKS);
    setNotes(DEMO_NOTES);
    setTranscripts({ [DEMO_TRANSCRIPT.bookId]: DEMO_TRANSCRIPT });
    setSelectedBook(DEMO_BOOKS[0]);
    setSelectedNote(DEMO_NOTES[0]);
    setActiveView('library');
  }, []);

  // Clear all data
  const handleClearAll = useCallback(async () => {
    await dbClearAllData();
    setBooks([]);
    setNotes([]);
    setHighlights([]);
    setHabitLogs({});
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

  // Book Selection Handler
  const handleSelectBook = useCallback((book: Book) => {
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
    setBooks(prev => prev.filter(b => b.id !== bookId));
    if (selectedBook?.id === bookId) {
      setSelectedBook(books.find(b => b.id !== bookId) || null);
    }
  }, [selectedBook?.id, books]);

  // Add Highlight
  const handleAddHighlight = useCallback(async (hl: Omit<BookHighlight, 'id' | 'createdAt'>) => {
    const newHighlight: BookHighlight = {
      ...hl,
      id: `hl-${Date.now()}`,
      createdAt: Date.now()
    };
    await dbSaveHighlight(newHighlight);
    setHighlights(prev => [...prev, newHighlight]);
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

  // Export Vault to ZIP
  const handleExportVaultZip = useCallback(async () => {
    const zip = new JSZip();
    for (const note of notes) {
      zip.file(note.path || `${note.title}.md`, note.content);
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Obsidian-Vault-Backup-${new Date().toISOString().split('T')[0]}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  }, [notes]);

  // Generate Daily Reading Note from Habit Meter
  const handleGenerateDailyReadingNote = useCallback(async () => {
    const markdownContent = generateDailyReadingMarkdownNote(habitStats, habitGoal);
    const todayKey = new Date().toISOString().split('T')[0];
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

  // Turso Encrypted Push Sync
  const handleSyncTurso = useCallback(async (url: string, token: string, passphrase: string) => {
    try {
      const client = getTursoClient(url, token);
      await initTursoSchema(client);
      const noteCount = await syncNotesToTurso(client, notes, passphrase);
      const bookCount = await syncBooksToTurso(client, books, passphrase);
      const habitCount = await syncHabitsToTurso(client, Object.values(habitLogs), passphrase);

      setIsTursoConnected(true);
      return {
        success: true,
        message: `Successfully encrypted and pushed ${noteCount} notes, ${bookCount} books, and ${habitCount} habit logs to Turso!`
      };
    } catch (err: any) {
      console.error('Turso sync error:', err);
      return { success: false, message: `Turso sync error: ${err.message || 'Check database URL and token'}` };
    }
  }, [notes, books, habitLogs]);

  // Turso Encrypted Pull Sync
  const handlePullTurso = useCallback(async (url: string, token: string, passphrase: string) => {
    try {
      const client = getTursoClient(url, token);
      await initTursoSchema(client);
      const pulledNotes = await fetchNotesFromTurso(client, passphrase);
      const pulledBooks = await fetchBooksFromTurso(client, passphrase);
      const pulledHabits = await fetchHabitsFromTurso(client, passphrase);

      for (const n of pulledNotes) await dbSaveNote(n);
      for (const b of pulledBooks) await saveBook(b);

      setNotes(pulledNotes);
      setBooks(pulledBooks);

      const habitMap: Record<string, HabitDayLog> = {};
      for (const h of pulledHabits) habitMap[h.date] = h;
      setHabitLogs(habitMap);

      setIsTursoConnected(true);
      return {
        success: true,
        message: `Decrypted ${pulledNotes.length} notes, ${pulledBooks.length} books, and ${pulledHabits.length} habit logs from Turso.`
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
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setIsCommandPaletteOpen(prev => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen(prev => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setActiveView('graph');
      } else if ((e.ctrlKey || e.metaKey) && e.key === '1') {
        e.preventDefault();
        setActiveView('library');
      } else if ((e.ctrlKey || e.metaKey) && e.key === '2') {
        e.preventDefault();
        setActiveView('note-editor');
      } else if ((e.ctrlKey || e.metaKey) && e.key === '3') {
        e.preventDefault();
        setActiveView('split-reader-note');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleCreateNote();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleCreateNote]);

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
        <RibbonBar
          activeView={activeView}
          setActiveView={setActiveView}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenImportModal={() => setIsImportModalOpen(true)}
          onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
          onStartTour={() => setIsTourOpen(true)}
          onLoadDemoData={handleLoadDemoData}
          hasBooksOrNotes={books.length > 0 || notes.length > 0}
        />

        {/* Left Collapsible Sidebar */}
        {isLeftSidebarOpen && (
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
          />
        )}

        {/* Central Panes */}
        <main className="flex-1 flex flex-col h-full bg-[var(--surface-pane)] overflow-hidden relative">
          {/* Top Bar for Pane Layout & Sidebar Toggles */}
          <div className="h-8 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] flex items-center justify-between px-3 text-xs select-none z-10 shrink-0">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsLeftSidebarOpen(!isLeftSidebarOpen)}
                className="p-1 rounded text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]"
                title={isLeftSidebarOpen ? "Collapse Left Sidebar" : "Expand Left Sidebar"}
              >
                {isLeftSidebarOpen ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />}
              </button>

              <div className="w-px h-3 bg-[var(--border-subtle)]" />

              {/* View Title */}
              <div className="font-semibold text-[11px] text-[var(--text-muted)] uppercase tracking-wider">
                {activeView === 'library' && 'Book & Audio Library'}
                {activeView === 'reader' && (selectedBook?.title || 'Reader')}
                {activeView === 'note-editor' && (selectedNote?.title || 'Markdown Notes')}
                {activeView === 'split-reader-note' && 'Split View: Reader & Literature Notes'}
                {activeView === 'graph' && 'Obsidian Knowledge Graph'}
                {activeView === 'audio-transcripts' && (selectedBook?.title || 'Audiobook Transcripts')}
                {activeView === 'habits' && 'Reading Habit Meter & Streaks'}
                {activeView === 'flashcards' && 'Spaced Repetition Deck (SM-2)'}
                {activeView === 'inspirations' && 'Headway Daily Wisdom & Micro-Actions'}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveView(activeView === 'split-reader-note' ? 'reader' : 'split-reader-note')}
                className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] transition-colors ${
                  activeView === 'split-reader-note'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]'
                }`}
                title="Toggle Split View (Ctrl+3)"
              >
                <Columns className="w-3 h-3" />
                <span className="hidden sm:inline">Split</span>
              </button>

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

          {/* VIEW RENDERER */}
          <div className="flex-1 overflow-hidden relative">
            {/* 1. LIBRARY VIEW */}
            {activeView === 'library' && (
              <div className="h-full overflow-y-auto p-8">
                {books.length === 0 && notes.length === 0 ? (
                  <div className="max-w-2xl mx-auto py-12 text-center space-y-6">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-900 mx-auto flex items-center justify-center shadow-xl shadow-purple-950/50">
                      <span className="text-white text-2xl font-bold">◈</span>
                    </div>

                    <div>
                      <h1 className="text-2xl font-bold text-[var(--text-normal)]">
                        Obsidian Reader PWA
                      </h1>
                      <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto mt-2 leading-relaxed">
                        A local-first multi-format reading system with Turso zero-knowledge encryption, habit streaks, synced transcripts, and interactive Knowledge Graph.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md mx-auto pt-2">
                      <button
                        onClick={handleLoadDemoData}
                        className="p-4 rounded-xl bg-gradient-to-br from-purple-900/40 to-indigo-950/60 border border-purple-500/40 hover:border-purple-400 text-left transition-all group shadow-lg"
                      >
                        <Sparkles className="w-5 h-5 text-purple-400 mb-2 group-hover:scale-110 transition-transform" />
                        <div className="font-semibold text-xs text-white">Load Interactive Examples</div>
                        <div className="text-[11px] text-[var(--text-faint)] mt-1">EPUB, PDF, Audiobook + Transcripts, Habit Meter & Graph</div>
                      </button>

                      <button
                        onClick={() => setIsImportModalOpen(true)}
                        className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-focus)] text-left transition-all group"
                      >
                        <Upload className="w-5 h-5 text-emerald-400 mb-2 group-hover:scale-110 transition-transform" />
                        <div className="font-semibold text-xs text-white">Import Your Books</div>
                        <div className="text-[11px] text-[var(--text-faint)] mt-1">Add .epub, .pdf, .mp3, .cbz, or local folder</div>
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
                          onClick={() => setActiveView('habits')}
                          className="px-3 py-1.5 rounded-lg bg-amber-950/40 border border-amber-800/40 text-amber-300 text-xs font-medium flex items-center gap-1.5 hover:bg-amber-900/40"
                        >
                          <Flame className="w-3.5 h-3.5 text-amber-400" />
                          <span>Habit Meter ({habitStats.todayMinutes}m)</span>
                        </button>

                        <button
                          onClick={() => setIsImportModalOpen(true)}
                          className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white text-xs font-medium flex items-center gap-1.5 shadow-sm"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Import Books</span>
                        </button>
                      </div>
                    </div>

                    {/* Book Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                      {books.map(book => (
                        <div
                          key={book.id}
                          onClick={() => handleSelectBook(book)}
                          className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] hover:shadow-xl transition-all cursor-pointer flex flex-col justify-between group"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-3">
                              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-[var(--bg-tertiary)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
                                {book.format}
                              </span>
                              <span className="text-[11px] font-mono text-[var(--accent)]">
                                {Math.round((book.progress || 0) * 100)}%
                              </span>
                            </div>

                            <div className="w-full aspect-[4/3] rounded-lg bg-gradient-to-br from-purple-950/40 to-indigo-950/60 border border-[var(--border-subtle)] flex items-center justify-center mb-3 group-hover:scale-[1.02] transition-transform">
                              {book.format === 'epub' && <BookOpen className="w-8 h-8 text-emerald-400/80" />}
                              {book.format === 'pdf' && <FileText className="w-8 h-8 text-rose-400/80" />}
                              {book.format === 'audio' && <Headphones className="w-8 h-8 text-amber-400/80" />}
                              {book.format === 'cbz' && <span className="text-2xl text-cyan-400">⚡</span>}
                              {book.format === 'markdown' && <FileText className="w-8 h-8 text-purple-400/80" />}
                            </div>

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
              <div className="h-full">
                {selectedBook.format === 'epub' && (
                  <EpubReader
                    book={selectedBook}
                    parsedEpub={null}
                    highlights={highlights}
                    onAddHighlight={handleAddHighlight}
                    onSaveQuoteToNote={handleSaveQuoteToNote}
                    onUpdateProgress={handleUpdateBookProgress}
                    isWhispersyncActive={isWhispersyncActive}
                    onToggleWhispersync={() => setIsWhispersyncActive(prev => !prev)}
                    whispersyncTime={audioPlayback.currentTime}
                  />
                )}
                {selectedBook.format === 'pdf' && (
                  <PdfReader
                    book={selectedBook}
                    highlights={highlights}
                    onAddHighlight={handleAddHighlight}
                    onSaveQuoteToNote={handleSaveQuoteToNote}
                    onUpdateProgress={handleUpdateBookProgress}
                  />
                )}
                {selectedBook.format === 'cbz' && (
                  <ComicReader
                    book={selectedBook}
                    comicData={null}
                    onUpdateProgress={handleUpdateBookProgress}
                  />
                )}
                {selectedBook.format === 'audio' && (
                  <AudioBookPlayer
                    book={selectedBook}
                    transcript={transcripts[selectedBook.id] || null}
                    onExtractQuoteToNote={handleSaveQuoteToNote}
                    onAppendTranscriptCue={handleAppendTranscriptCue}
                    onUpdateProgress={(time, dur) => {
                      setAudioPlayback(prev => ({ ...prev, currentTime: time, duration: dur }));
                      handleUpdateBookProgress(time / (dur || 1), time);
                    }}
                  />
                )}
              </div>
            )}

            {/* 3. SPLIT WORKSPACE VIEW */}
            {activeView === 'split-reader-note' && (
              <div className="h-full flex overflow-hidden">
                <div className="w-1/2 h-full border-r border-[var(--border-subtle)]">
                  {selectedBook ? (
                    selectedBook.format === 'epub' ? (
                      <EpubReader
                        book={selectedBook}
                        parsedEpub={null}
                        highlights={highlights}
                        onAddHighlight={handleAddHighlight}
                        onSaveQuoteToNote={handleSaveQuoteToNote}
                        onUpdateProgress={handleUpdateBookProgress}
                        isWhispersyncActive={isWhispersyncActive}
                        onToggleWhispersync={() => setIsWhispersyncActive(prev => !prev)}
                        whispersyncTime={audioPlayback.currentTime}
                      />
                    ) : selectedBook.format === 'audio' ? (
                      <AudioBookPlayer
                        book={selectedBook}
                        transcript={transcripts[selectedBook.id] || null}
                        onExtractQuoteToNote={handleSaveQuoteToNote}
                        onAppendTranscriptCue={handleAppendTranscriptCue}
                        onUpdateProgress={(time, dur) => {
                          setAudioPlayback(prev => ({ ...prev, currentTime: time, duration: dur }));
                          handleUpdateBookProgress(time / (dur || 1), time);
                        }}
                      />
                    ) : (
                      <PdfReader
                        book={selectedBook}
                        highlights={highlights}
                        onAddHighlight={handleAddHighlight}
                        onSaveQuoteToNote={handleSaveQuoteToNote}
                        onUpdateProgress={handleUpdateBookProgress}
                      />
                    )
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
                  <AudioBookPlayer
                    book={selectedBook}
                    transcript={transcripts[selectedBook.id] || null}
                    onExtractQuoteToNote={handleSaveQuoteToNote}
                    onAppendTranscriptCue={handleAppendTranscriptCue}
                    onUpdateProgress={(time, dur) => {
                      setAudioPlayback(prev => ({ ...prev, currentTime: time, duration: dur }));
                      handleUpdateBookProgress(time / (dur || 1), time);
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

            {/* 7. READING HABIT METER & STREAK TRACKER */}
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
          </div>
        </main>

        {/* Right Context Sidebar */}
        {isRightSidebarOpen && (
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

      {/* Obsidian Bottom Status Bar */}
      <StatusBar
        currentBook={selectedBook}
        currentNote={selectedNote}
        hasFsaConnected={!!dirHandle}
        hasTursoConnected={isTursoConnected}
        audioState={audioPlayback.book ? {
          isPlaying: audioPlayback.isPlaying,
          currentTime: audioPlayback.currentTime,
          duration: audioPlayback.duration,
          bookTitle: audioPlayback.book.title
        } : undefined}
        onStartTour={() => setIsTourOpen(true)}
        onLoadDemoData={handleLoadDemoData}
      />

      {/* MODALS */}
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
      />

      <ImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportBook={async (book) => {
          await saveBook(book);
          setBooks(prev => [book, ...prev]);
          handleSelectBook(book);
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
      />

      <GuidedTour
        isOpen={isTourOpen}
        onClose={() => setIsTourOpen(false)}
        onLoadDemoData={handleLoadDemoData}
        onOpenImportModal={() => setIsImportModalOpen(true)}
      />

      {/* Streak Infographic Card Modal */}
      <StreakInfographicCard
        stats={habitStats}
        goal={habitGoal}
        isOpen={isStreakModalOpen}
        onClose={() => setIsStreakModalOpen(false)}
      />
    </div>
  );
}
