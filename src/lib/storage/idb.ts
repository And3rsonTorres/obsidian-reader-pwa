import { get, set, del, keys } from 'idb-keyval';
import { Book, BookHighlight, BookBookmark } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { AudiobookTranscript } from '@/types/transcript';
import { WorkspaceSettings, normalizeWorkspaceTheme } from '@/types/workspace';
import { Flashcard, WisdomState } from '@/types/flashcard';
import { WritingEntry, WritingProfile, PodcastEpisode } from '@/types/writing';
import {
  DEFAULT_RSS_PREFERENCES,
  RssEpisodeItem,
  RssEpisodeProgressRecord,
  RssFeedSubscription,
  RssPreferences,
  RssSyncState,
} from '@/types/rss';
import { createEmptyWritingProfile } from '@/lib/writing/gamification';
import { createEmptyWisdomState } from '@/lib/ai/wisdomService';
import { clearDerivedKeyCache } from '@/lib/crypto/vaultCrypto';
import {
  AppNotificationItem,
  DEFAULT_NOTIFICATION_PREFS,
  trimNotificationInbox,
} from '@/lib/notifications/notificationEngine';

const KEYS = {
  BOOKS_LIST: 'obsidian_books_list',
  BOOK_PREFIX: 'obsidian_book_',
  NOTES_LIST: 'obsidian_notes_list',
  NOTE_PREFIX: 'obsidian_note_',
  HIGHLIGHTS_PREFIX: 'obsidian_highlights_',
  BOOKMARKS_PREFIX: 'obsidian_bookmarks_',
  TRANSCRIPT_PREFIX: 'obsidian_transcript_',
  SETTINGS: 'obsidian_settings',
  VAULT_HANDLE: 'obsidian_vault_dir_handle',
  WRITING_ENTRIES: 'obsidian_atelier_writing_entries',
  WRITING_PROFILE: 'obsidian_atelier_writing_profile',
  WIP_DRAFTS: 'obsidian_solis_wip_drafts',
  LAST_OPENED_BOOK: 'obsidian_last_opened_book',
  WISDOM_STATE: 'obsidian_wisdom_state',
  NOTIFICATIONS_INBOX: 'obsidian_notifications_inbox',
  SYNC_TOMBSTONES: 'obsidian_sync_tombstones',
  PODCAST_EPISODES: 'obsidian_solis_podcasts',
  PODCAST_AUDIO_PREFIX: 'obsidian_podcast_audio_',
  RSS_FEEDS: 'obsidian_rss_feeds',
  RSS_EPISODES_PREFIX: 'obsidian_rss_episodes_',
  RSS_AUDIO_PREFIX: 'obsidian_rss_audio_',
  RSS_PREFS: 'obsidian_rss_prefs',
};

const LAST_OPENED_BOOK_LS_KEY = 'lunaris_last_opened_book_v1';

export interface LastOpenedBookRecord {
  bookId: string;
  openedAt: number;
  lastView: 'reader' | 'audio-transcripts' | 'split-reader-note' | 'library';
  bookTitle?: string;
}

export interface WritingWipDraft {
  id: string;
  title: string;
  content: string;
  wordGoal: number;
  updatedAt: number;
  questId?: string;
}

const isWriterBuild = process.env.NEXT_PUBLIC_APP_MODE === 'writer';

export const defaultSettings: WorkspaceSettings = {
  theme: isWriterBuild ? 'solis-light' : 'lunaris-dark',
  accentColor: isWriterBuild ? '#c26a0a' : '#8b5cf6',
  fontSize: 16,
  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
  lineHeight: 1.6,
  ttsVoiceIndex: 0,
  ttsRate: 1.0,
  ttsPitch: 1.0,
  autoScrollTranscript: true,
  tursoUrl: process.env.NEXT_PUBLIC_TURSO_DATABASE_URL || '',
  tursoAuthToken: process.env.NEXT_PUBLIC_TURSO_AUTH_TOKEN || '',
  graphForces: {
    repulsion: 150,
    linkDistance: 80,
    gravity: 0.05
  },
  notifications: DEFAULT_NOTIFICATION_PREFS,
};

// Main-thread yield helper (Modern Web Guidance: break-up-long-tasks)
export async function yieldToMain(): Promise<void> {
  if (typeof window !== 'undefined' && 'scheduler' in window && typeof (window as any).scheduler?.yield === 'function') {
    await (window as any).scheduler.yield();
  } else {
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
}

// Serialize BOOKS_LIST writes to prevent read-modify-write race conditions during batch uploads
let booksWriteQueue: Promise<void> = Promise.resolve();

function enqueueBooksWrite(task: () => Promise<void>): Promise<void> {
  const next = booksWriteQueue.then(task, task);
  booksWriteQueue = next.catch(() => {});
  return next;
}

// Strip transient in-memory Blob/ArrayBuffer references before persisting metadata list
function sanitizeBookMetadata(book: Book): Book {
  const { fileBlob: _fb, fileBuffer: _fbuf, ...meta } = book;
  return meta;
}

// Books
export async function getBooks(): Promise<Book[]> {
  const books = await get<Book[]>(KEYS.BOOKS_LIST);
  return books || [];
}

export async function saveBook(book: Book): Promise<void> {
  const clean = sanitizeBookMetadata(book);
  return enqueueBooksWrite(async () => {
    const books = await getBooks();
    const existingIdx = books.findIndex(b => b.id === clean.id);
    if (existingIdx >= 0) {
      books[existingIdx] = clean;
    } else {
      books.unshift(clean);
    }
    await set(KEYS.BOOKS_LIST, books);
  });
}

export async function saveBooksList(books: Book[]): Promise<void> {
  const sanitized = books.map(sanitizeBookMetadata);
  return enqueueBooksWrite(async () => {
    await set(KEYS.BOOKS_LIST, sanitized);
  });
}

export async function saveBooksBatch(incoming: Book[]): Promise<Book[]> {
  let result: Book[] = [];
  await enqueueBooksWrite(async () => {
    const existing = await getBooks();
    const map = new Map<string, Book>(existing.map(b => [b.id, b]));
    // Preserve incoming order at top for newly added books while updating existing entries
    const newOnes: Book[] = [];
    for (const raw of incoming) {
      const clean = sanitizeBookMetadata(raw);
      if (map.has(clean.id)) {
        map.set(clean.id, clean);
      } else {
        newOnes.push(clean);
      }
    }
    result = [...newOnes, ...Array.from(map.values())];
    await set(KEYS.BOOKS_LIST, result);
  });
  return result;
}

export async function saveBookContent(bookId: string, content: Blob | ArrayBuffer): Promise<void> {
  try {
    await set(`${KEYS.BOOK_PREFIX}${bookId}`, content);
  } catch (err) {
    if (content instanceof Blob) {
      const buf = await content.arrayBuffer();
      await set(`${KEYS.BOOK_PREFIX}${bookId}`, buf);
    } else {
      throw err;
    }
  }
}

export async function getBookBlob(bookId: string, fallbackMimeType?: string): Promise<Blob | undefined> {
  const stored = await get<Blob | ArrayBuffer>(`${KEYS.BOOK_PREFIX}${bookId}`);
  if (!stored) return undefined;
  if (stored instanceof Blob) {
    if (!stored.type && fallbackMimeType) {
      return stored.slice(0, stored.size, fallbackMimeType);
    }
    return stored;
  }
  return new Blob([stored], { type: fallbackMimeType || 'application/octet-stream' });
}

export async function getBookContent(bookId: string): Promise<ArrayBuffer | undefined> {
  const stored = await get<Blob | ArrayBuffer>(`${KEYS.BOOK_PREFIX}${bookId}`);
  if (!stored) return undefined;
  if (stored instanceof Blob) {
    return await stored.arrayBuffer();
  }
  return stored;
}

export async function hasBookContent(bookId: string): Promise<boolean> {
  const allKeys = await keys();
  return allKeys.includes(`${KEYS.BOOK_PREFIX}${bookId}`);
}

export async function deleteBook(bookId: string): Promise<void> {
  await enqueueBooksWrite(async () => {
    const books = await getBooks();
    const filtered = books.filter(b => b.id !== bookId);
    await set(KEYS.BOOKS_LIST, filtered);
  });
  await del(`${KEYS.BOOK_PREFIX}${bookId}`);
  await del(`${KEYS.HIGHLIGHTS_PREFIX}${bookId}`);
  await del(`${KEYS.BOOKMARKS_PREFIX}${bookId}`);
  await del(`${KEYS.TRANSCRIPT_PREFIX}${bookId}`);
  const lastOpened = await getLastOpenedBook();
  if (lastOpened?.bookId === bookId) {
    await clearLastOpenedBook();
  }
}

// Highlights
export async function getHighlights(bookId: string): Promise<BookHighlight[]> {
  const highlights = await get<BookHighlight[]>(`${KEYS.HIGHLIGHTS_PREFIX}${bookId}`);
  return highlights || [];
}

export async function getAllHighlights(): Promise<BookHighlight[]> {
  const allKeys = await keys();
  const hlKeys = allKeys.filter(k => typeof k === 'string' && k.startsWith(KEYS.HIGHLIGHTS_PREFIX));
  const results: BookHighlight[] = [];
  for (const k of hlKeys) {
    const list = await get<BookHighlight[]>(k);
    if (Array.isArray(list)) results.push(...list);
  }
  return results;
}

export async function saveHighlight(highlight: BookHighlight): Promise<void> {
  const list = await getHighlights(highlight.bookId);
  const existingIdx = list.findIndex(h => h.id === highlight.id);
  if (existingIdx >= 0) {
    list[existingIdx] = highlight;
  } else {
    list.push(highlight);
  }
  await set(`${KEYS.HIGHLIGHTS_PREFIX}${highlight.bookId}`, list);
}

export async function updateHighlight(highlight: BookHighlight): Promise<void> {
  await saveHighlight(highlight);
}

export async function deleteHighlight(bookId: string, highlightId: string): Promise<void> {
  const list = await getHighlights(bookId);
  const filtered = list.filter(h => h.id !== highlightId);
  await set(`${KEYS.HIGHLIGHTS_PREFIX}${bookId}`, filtered);
}

// Bookmarks
export async function getBookmarks(bookId: string): Promise<BookBookmark[]> {
  const list = await get<BookBookmark[]>(`${KEYS.BOOKMARKS_PREFIX}${bookId}`);
  return list || [];
}

export async function saveBookmark(bookmark: BookBookmark): Promise<void> {
  const list = await getBookmarks(bookmark.bookId);
  const existingIdx = list.findIndex(b => b.id === bookmark.id);
  if (existingIdx >= 0) {
    list[existingIdx] = bookmark;
  } else {
    list.unshift(bookmark);
  }
  await set(`${KEYS.BOOKMARKS_PREFIX}${bookmark.bookId}`, list);
}

export async function deleteBookmark(bookId: string, bookmarkId: string): Promise<void> {
  const list = await getBookmarks(bookId);
  const filtered = list.filter(b => b.id !== bookmarkId);
  await set(`${KEYS.BOOKMARKS_PREFIX}${bookId}`, filtered);
}

// Transcripts
export async function getTranscript(bookId: string): Promise<AudiobookTranscript | undefined> {
  return await get<AudiobookTranscript>(`${KEYS.TRANSCRIPT_PREFIX}${bookId}`);
}

export async function saveTranscript(transcript: AudiobookTranscript): Promise<void> {
  await set(`${KEYS.TRANSCRIPT_PREFIX}${transcript.bookId}`, transcript);
}

// Notes
export async function getNotes(): Promise<VaultNote[]> {
  const notes = await get<VaultNote[]>(KEYS.NOTES_LIST);
  return notes || [];
}

export async function saveNote(note: VaultNote): Promise<void> {
  const notes = await getNotes();
  const existingIdx = notes.findIndex(n => n.id === note.id);
  if (existingIdx >= 0) {
    notes[existingIdx] = note;
  } else {
    notes.unshift(note);
  }
  await set(KEYS.NOTES_LIST, notes);
}

export async function deleteNote(noteId: string): Promise<void> {
  const notes = await getNotes();
  const filtered = notes.filter(n => n.id !== noteId);
  await set(KEYS.NOTES_LIST, filtered);
}

// Settings
export async function getSettings(): Promise<WorkspaceSettings> {
  const settings = await get<WorkspaceSettings>(KEYS.SETTINGS);
  const merged = { ...defaultSettings, ...(settings || {}) };
  merged.theme = normalizeWorkspaceTheme(merged.theme, defaultSettings.theme);
  if (!merged.tursoUrl?.trim() && defaultSettings.tursoUrl) {
    merged.tursoUrl = defaultSettings.tursoUrl;
  }
  if (!merged.tursoAuthToken?.trim() && defaultSettings.tursoAuthToken) {
    merged.tursoAuthToken = defaultSettings.tursoAuthToken;
  }
  return merged;
}

export async function saveSettings(settings: WorkspaceSettings): Promise<void> {
  await set(KEYS.SETTINGS, {
    ...settings,
    theme: normalizeWorkspaceTheme(settings.theme, defaultSettings.theme),
  });
}

// Flashcards
export async function getFlashcards(): Promise<Flashcard[]> {
  const cards = await get<Flashcard[]>('obsidian_flashcards');
  return cards || [];
}

export async function saveFlashcard(card: Flashcard): Promise<void> {
  const cards = await getFlashcards();
  const idx = cards.findIndex(c => c.id === card.id);
  if (idx >= 0) {
    cards[idx] = card;
  } else {
    cards.push(card);
  }
  await set('obsidian_flashcards', cards);
}

export async function saveFlashcards(cards: Flashcard[]): Promise<void> {
  await set('obsidian_flashcards', cards);
}

export async function deleteFlashcard(cardId: string): Promise<void> {
  const cards = await getFlashcards();
  const filtered = cards.filter(c => c.id !== cardId);
  await set('obsidian_flashcards', filtered);
}

// Atelier Writing Studio Entries & RPG Profile
export async function getWritingEntries(): Promise<WritingEntry[]> {
  const entries = await get<WritingEntry[]>(KEYS.WRITING_ENTRIES);
  return entries || [];
}

export async function saveWritingEntry(entry: WritingEntry): Promise<void> {
  const entries = await getWritingEntries();
  const idx = entries.findIndex(e => e.id === entry.id);
  if (idx >= 0) {
    entries[idx] = entry;
  } else {
    entries.unshift(entry);
  }
  await set(KEYS.WRITING_ENTRIES, entries);
}

export async function saveWritingEntries(entries: WritingEntry[]): Promise<void> {
  await set(KEYS.WRITING_ENTRIES, entries);
}

export async function deleteWritingEntry(entryId: string): Promise<void> {
  const entries = await getWritingEntries();
  await set(KEYS.WRITING_ENTRIES, entries.filter(e => e.id !== entryId));
}

export async function getWritingProfile(): Promise<WritingProfile> {
  const stored = await get<WritingProfile>(KEYS.WRITING_PROFILE);
  return stored || createEmptyWritingProfile();
}

export async function saveWritingProfile(profile: WritingProfile): Promise<void> {
  await set(KEYS.WRITING_PROFILE, profile);
}

// Solis Multi-Draft Crash-Safe Auto-Save Workspace
export async function getWipDrafts(): Promise<WritingWipDraft[]> {
  const drafts = await get<WritingWipDraft[]>(KEYS.WIP_DRAFTS);
  return (drafts || []).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveWipDraft(draft: WritingWipDraft): Promise<WritingWipDraft[]> {
  const existing = await getWipDrafts();
  const next = [draft, ...existing.filter(d => d.id !== draft.id)].slice(0, 25);
  await set(KEYS.WIP_DRAFTS, next);
  return next;
}

export async function deleteWipDraft(draftId: string): Promise<WritingWipDraft[]> {
  const existing = await getWipDrafts();
  const next = existing.filter(d => d.id !== draftId);
  await set(KEYS.WIP_DRAFTS, next);
  return next;
}

// Remember Last-Opened Book (dual IndexedDB + localStorage for instant crash-safe restore)
export async function getLastOpenedBook(): Promise<LastOpenedBookRecord | null> {
  let lsRecord: LastOpenedBookRecord | null = null;
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(LAST_OPENED_BOOK_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LastOpenedBookRecord>;
        if (parsed && typeof parsed.bookId === 'string' && parsed.bookId) {
          lsRecord = {
            bookId: parsed.bookId,
            openedAt: typeof parsed.openedAt === 'number' ? parsed.openedAt : Date.now(),
            lastView:
              parsed.lastView === 'reader' ||
              parsed.lastView === 'audio-transcripts' ||
              parsed.lastView === 'split-reader-note' ||
              parsed.lastView === 'library'
                ? parsed.lastView
                : 'library',
            bookTitle: typeof parsed.bookTitle === 'string' ? parsed.bookTitle : undefined,
          };
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }

  let idbRecord: LastOpenedBookRecord | null = null;
  try {
    const stored = await get<LastOpenedBookRecord>(KEYS.LAST_OPENED_BOOK);
    if (stored && typeof stored.bookId === 'string' && stored.bookId) {
      idbRecord = stored;
    }
  } catch {
    // Ignore IDB read errors
  }

  if (lsRecord && idbRecord) {
    return lsRecord.openedAt >= idbRecord.openedAt ? lsRecord : idbRecord;
  }
  return lsRecord || idbRecord;
}

export async function saveLastOpenedBook(record: LastOpenedBookRecord): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LAST_OPENED_BOOK_LS_KEY, JSON.stringify(record));
    } catch {
      // Ignore quota / private browsing errors
    }
  }
  try {
    await set(KEYS.LAST_OPENED_BOOK, record);
  } catch {
    // Ignore IDB write errors
  }
}

export async function clearLastOpenedBook(): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(LAST_OPENED_BOOK_LS_KEY);
    } catch {
      // Ignore
    }
  }
  try {
    await del(KEYS.LAST_OPENED_BOOK);
  } catch {
    // Ignore
  }
}

// AI & Personal Book Wisdom State
export async function getWisdomState(): Promise<WisdomState> {
  const stored = await get<WisdomState>(KEYS.WISDOM_STATE);
  if (!stored || !Array.isArray(stored.items)) {
    return createEmptyWisdomState();
  }
  return {
    items: stored.items,
    deletedIds: Array.isArray(stored.deletedIds) ? stored.deletedIds : [],
    suppressedBookIds: Array.isArray(stored.suppressedBookIds) ? stored.suppressedBookIds : [],
    generatedBookIds: Array.isArray(stored.generatedBookIds) ? stored.generatedBookIds : [],
    showStarters: Boolean(stored.showStarters),
  };
}

export async function saveWisdomState(state: WisdomState): Promise<void> {
  await set(KEYS.WISDOM_STATE, state);
}

// Local-First Notifications Inbox
export async function getNotificationsInbox(): Promise<AppNotificationItem[]> {
  const stored = await get<AppNotificationItem[]>(KEYS.NOTIFICATIONS_INBOX);
  return Array.isArray(stored) ? trimNotificationInbox(stored) : [];
}

export async function saveNotificationsInbox(items: AppNotificationItem[]): Promise<void> {
  await set(KEYS.NOTIFICATIONS_INBOX, trimNotificationInbox(items));
}

// Sync Deletion Tombstones (prevents deleted books/highlights/podcasts/rss feeds from resurrecting on Turso pull)
export interface SyncTombstones {
  deletedBookIds: Record<string, number>;
  deletedHighlightIds: Record<string, number>;
  deletedPodcastIds?: Record<string, number>;
  deletedFeedIds?: Record<string, number>;
}

export async function getSyncTombstones(): Promise<SyncTombstones> {
  const stored = await get<SyncTombstones>(KEYS.SYNC_TOMBSTONES);
  return {
    deletedBookIds: stored?.deletedBookIds ? { ...stored.deletedBookIds } : {},
    deletedHighlightIds: stored?.deletedHighlightIds ? { ...stored.deletedHighlightIds } : {},
    deletedPodcastIds: stored?.deletedPodcastIds ? { ...stored.deletedPodcastIds } : {},
    deletedFeedIds: stored?.deletedFeedIds ? { ...stored.deletedFeedIds } : {},
  };
}

export async function saveSyncTombstones(tombstones: SyncTombstones): Promise<void> {
  await set(KEYS.SYNC_TOMBSTONES, tombstones);
}

export async function recordBookDeletionTombstone(bookId: string): Promise<void> {
  const current = await getSyncTombstones();
  current.deletedBookIds[bookId] = Date.now();
  await saveSyncTombstones(current);
}

export async function recordHighlightDeletionTombstone(highlightId: string): Promise<void> {
  const current = await getSyncTombstones();
  current.deletedHighlightIds[highlightId] = Date.now();
  await saveSyncTombstones(current);
}

export async function recordPodcastDeletionTombstone(episodeId: string): Promise<void> {
  const current = await getSyncTombstones();
  current.deletedPodcastIds = { ...(current.deletedPodcastIds || {}), [episodeId]: Date.now() };
  await saveSyncTombstones(current);
}

export async function recordFeedDeletionTombstone(feedId: string): Promise<void> {
  const current = await getSyncTombstones();
  current.deletedFeedIds = { ...(current.deletedFeedIds || {}), [feedId]: Date.now() };
  await saveSyncTombstones(current);
}

export async function clearFeedDeletionTombstone(feedId: string): Promise<void> {
  const current = await getSyncTombstones();
  if (current.deletedFeedIds && feedId in current.deletedFeedIds) {
    delete current.deletedFeedIds[feedId];
    await saveSyncTombstones(current);
  }
}

export async function clearHighlightDeletionTombstone(highlightId: string): Promise<void> {
  const current = await getSyncTombstones();
  if (highlightId in current.deletedHighlightIds) {
    delete current.deletedHighlightIds[highlightId];
    await saveSyncTombstones(current);
  }
}

// Solis & Lunaris Podcast Episodes + Local WAV Audio Blobs
export async function getPodcastEpisodes(): Promise<PodcastEpisode[]> {
  const stored = await get<PodcastEpisode[]>(KEYS.PODCAST_EPISODES);
  if (!Array.isArray(stored)) return [];
  const allKeys = new Set((await keys()).map((k) => String(k)));
  return stored
    .map((ep) => ({
      ...ep,
      hasLocalAudio: allKeys.has(`${KEYS.PODCAST_AUDIO_PREFIX}${ep.id}`),
    }))
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
}

export async function savePodcastEpisodes(episodes: PodcastEpisode[]): Promise<void> {
  const stripped = episodes.map(({ hasLocalAudio: _h, ...rest }) => rest);
  await set(KEYS.PODCAST_EPISODES, stripped);
}

export async function savePodcastEpisode(episode: PodcastEpisode): Promise<PodcastEpisode[]> {
  const existing = await getPodcastEpisodes();
  const next = [episode, ...existing.filter((e) => e.id !== episode.id)].sort(
    (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)
  );
  await savePodcastEpisodes(next);
  return next;
}

export async function deletePodcastEpisode(episodeId: string): Promise<PodcastEpisode[]> {
  const existing = await getPodcastEpisodes();
  const next = existing.filter((e) => e.id !== episodeId);
  await savePodcastEpisodes(next);
  await del(`${KEYS.PODCAST_AUDIO_PREFIX}${episodeId}`);
  await recordPodcastDeletionTombstone(episodeId);
  return next;
}

export async function savePodcastAudioBlob(episodeId: string, blob: Blob): Promise<void> {
  try {
    await set(`${KEYS.PODCAST_AUDIO_PREFIX}${episodeId}`, blob);
  } catch {
    const buf = await blob.arrayBuffer();
    await set(`${KEYS.PODCAST_AUDIO_PREFIX}${episodeId}`, buf);
  }
}

export async function getPodcastAudioBlob(episodeId: string): Promise<Blob | undefined> {
  const stored = await get<Blob | ArrayBuffer>(`${KEYS.PODCAST_AUDIO_PREFIX}${episodeId}`);
  if (!stored) return undefined;
  if (stored instanceof Blob) {
    return stored.type ? stored : stored.slice(0, stored.size, 'audio/wav');
  }
  return new Blob([stored], { type: 'audio/wav' });
}

export async function hasPodcastAudioBlob(episodeId: string): Promise<boolean> {
  const allKeys = await keys();
  return allKeys.includes(`${KEYS.PODCAST_AUDIO_PREFIX}${episodeId}`);
}

// RSS Podcast & Website Feeds + Offline Cached Episodes & Audio Blobs (v0.7.0)
export async function getRssFeeds(): Promise<RssFeedSubscription[]> {
  const stored = await get<RssFeedSubscription[]>(KEYS.RSS_FEEDS);
  if (!Array.isArray(stored)) return [];
  return [...stored].sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
}

export async function saveRssFeeds(feeds: RssFeedSubscription[]): Promise<void> {
  await set(KEYS.RSS_FEEDS, feeds);
}

export async function upsertRssFeed(feed: RssFeedSubscription): Promise<RssFeedSubscription[]> {
  await clearFeedDeletionTombstone(feed.id);
  const existing = await getRssFeeds();
  const prev = existing.find((f) => f.id === feed.id);
  const merged: RssFeedSubscription = prev
    ? {
        ...prev,
        ...feed,
        createdAt: prev.createdAt || feed.createdAt,
        lastSeenEpisodeAt: feed.lastSeenEpisodeAt ?? prev.lastSeenEpisodeAt,
      }
    : feed;
  const next = [merged, ...existing.filter((f) => f.id !== feed.id)].sort(
    (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)
  );
  await saveRssFeeds(next);
  return next;
}

export async function deleteRssFeed(feedId: string): Promise<RssFeedSubscription[]> {
  const existing = await getRssFeeds();
  const next = existing.filter((f) => f.id !== feedId);
  await saveRssFeeds(next);

  const episodes = await getRssEpisodesForFeed(feedId);
  for (const ep of episodes) {
    await del(`${KEYS.RSS_AUDIO_PREFIX}${ep.id}`);
  }
  await del(`${KEYS.RSS_EPISODES_PREFIX}${feedId}`);
  await recordFeedDeletionTombstone(feedId);
  return next;
}

export async function getRssEpisodesForFeed(feedId: string): Promise<RssEpisodeItem[]> {
  const stored = await get<RssEpisodeItem[]>(`${KEYS.RSS_EPISODES_PREFIX}${feedId}`);
  if (!Array.isArray(stored)) return [];
  const allKeys = new Set((await keys()).map((k) => String(k)));
  return stored
    .map((ep) => ({
      ...ep,
      hasOfflineAudio: allKeys.has(`${KEYS.RSS_AUDIO_PREFIX}${ep.id}`),
    }))
    .sort((a, b) => (b.pubDateMs || 0) - (a.pubDateMs || 0));
}

export async function getAllRssEpisodes(): Promise<RssEpisodeItem[]> {
  const feeds = await getRssFeeds();
  const allKeys = new Set((await keys()).map((k) => String(k)));
  const all: RssEpisodeItem[] = [];
  for (const feed of feeds) {
    const list = await get<RssEpisodeItem[]>(`${KEYS.RSS_EPISODES_PREFIX}${feed.id}`);
    if (Array.isArray(list)) {
      for (const ep of list) {
        all.push({
          ...ep,
          hasOfflineAudio: allKeys.has(`${KEYS.RSS_AUDIO_PREFIX}${ep.id}`),
        });
      }
    }
  }
  return all.sort((a, b) => (b.pubDateMs || 0) - (a.pubDateMs || 0));
}

export async function saveRssEpisodesForFeed(feedId: string, episodes: RssEpisodeItem[]): Promise<void> {
  const stripped = episodes.map(({ hasOfflineAudio: _h, ...rest }) => rest);
  await set(`${KEYS.RSS_EPISODES_PREFIX}${feedId}`, stripped);
}

export async function updateRssEpisode(
  feedId: string,
  episodeId: string,
  patch: Partial<RssEpisodeItem>
): Promise<RssEpisodeItem | undefined> {
  const list = await getRssEpisodesForFeed(feedId);
  let updated: RssEpisodeItem | undefined;
  const next = list.map((ep) => {
    if (ep.id !== episodeId) return ep;
    updated = { ...ep, ...patch, updatedAt: Date.now() };
    return updated;
  });
  if (updated) {
    await saveRssEpisodesForFeed(feedId, next);
  }
  return updated;
}

export async function saveRssOfflineAudio(episodeId: string, blob: Blob): Promise<void> {
  try {
    await set(`${KEYS.RSS_AUDIO_PREFIX}${episodeId}`, blob);
  } catch {
    const buf = await blob.arrayBuffer();
    await set(`${KEYS.RSS_AUDIO_PREFIX}${episodeId}`, { buf, type: blob.type || 'audio/mpeg' });
  }
}

export async function getRssOfflineAudio(episodeId: string): Promise<Blob | undefined> {
  const stored = await get<Blob | ArrayBuffer | { buf: ArrayBuffer; type?: string }>(
    `${KEYS.RSS_AUDIO_PREFIX}${episodeId}`
  );
  if (!stored) return undefined;
  if (stored instanceof Blob) {
    return stored.type ? stored : stored.slice(0, stored.size, 'audio/mpeg');
  }
  if (stored instanceof ArrayBuffer) {
    return new Blob([stored], { type: 'audio/mpeg' });
  }
  if (stored && typeof stored === 'object' && stored.buf instanceof ArrayBuffer) {
    return new Blob([stored.buf], { type: stored.type || 'audio/mpeg' });
  }
  return undefined;
}

export async function deleteRssOfflineAudio(feedId: string, episodeId: string): Promise<void> {
  await del(`${KEYS.RSS_AUDIO_PREFIX}${episodeId}`);
  await updateRssEpisode(feedId, episodeId, { hasOfflineAudio: false });
}

export async function getRssPreferences(): Promise<RssPreferences> {
  const stored = await get<Partial<RssPreferences>>(KEYS.RSS_PREFS);
  return {
    autoRefreshOnOpen: stored?.autoRefreshOnOpen ?? DEFAULT_RSS_PREFERENCES.autoRefreshOnOpen,
    staleMinutes:
      typeof stored?.staleMinutes === 'number' && stored.staleMinutes >= 5
        ? stored.staleMinutes
        : DEFAULT_RSS_PREFERENCES.staleMinutes,
  };
}

export async function saveRssPreferences(prefs: RssPreferences): Promise<void> {
  await set(KEYS.RSS_PREFS, prefs);
}

/**
 * Builds the compact RSS state payload (subscriptions + progress/bookmarks + deletion tombstones)
 * for encrypted Turso sync. Offline audio blobs remain local in IndexedDB.
 */
export async function buildRssSyncState(): Promise<RssSyncState> {
  const [feeds, episodes, tombstones] = await Promise.all([
    getRssFeeds(),
    getAllRssEpisodes(),
    getSyncTombstones(),
  ]);
  const progress: Record<string, RssEpisodeProgressRecord> = {};
  for (const ep of episodes) {
    if (ep.played || ep.bookmarked || (ep.playbackPositionSec && ep.playbackPositionSec > 0)) {
      progress[ep.id] = {
        positionSec: Math.floor(ep.playbackPositionSec || 0),
        played: ep.played,
        bookmarked: ep.bookmarked,
        updatedAt: ep.updatedAt || Date.now(),
      };
    }
  }
  return {
    feeds,
    progress,
    deletedFeedIds: tombstones.deletedFeedIds || {},
  };
}

/**
 * Applies a merged RssSyncState back into IndexedDB (updating subscriptions, episode progress,
 * and removing tombstoned feeds).
 */
export async function applyMergedRssSyncState(merged: RssSyncState): Promise<void> {
  const localFeeds = await getRssFeeds();
  const keptFeedIds = new Set(merged.feeds.map((f) => f.id));
  for (const lf of localFeeds) {
    if (!keptFeedIds.has(lf.id)) {
      const eps = await getRssEpisodesForFeed(lf.id);
      for (const ep of eps) {
        await del(`${KEYS.RSS_AUDIO_PREFIX}${ep.id}`);
      }
      await del(`${KEYS.RSS_EPISODES_PREFIX}${lf.id}`);
    }
  }
  await saveRssFeeds(merged.feeds);

  for (const feed of merged.feeds) {
    const eps = await getRssEpisodesForFeed(feed.id);
    if (eps.length === 0) continue;
    let changed = false;
    const nextEps = eps.map((ep) => {
      const prog = merged.progress[ep.id];
      if (!prog) return ep;
      if (
        prog.positionSec !== (ep.playbackPositionSec || 0) ||
        Boolean(prog.played) !== Boolean(ep.played) ||
        Boolean(prog.bookmarked) !== Boolean(ep.bookmarked)
      ) {
        changed = true;
        return {
          ...ep,
          playbackPositionSec: prog.positionSec,
          played: prog.played,
          bookmarked: prog.bookmarked,
          updatedAt: Math.max(ep.updatedAt || 0, prog.updatedAt || 0),
        };
      }
      return ep;
    });
    if (changed) {
      await saveRssEpisodesForFeed(feed.id, nextEps);
    }
  }
}

export async function replaceAllHighlights(highlights: BookHighlight[]): Promise<void> {
  const allKeys = await keys();
  for (const k of allKeys) {
    if (typeof k === 'string' && k.startsWith(KEYS.HIGHLIGHTS_PREFIX)) {
      await del(k);
    }
  }
  const byBook = new Map<string, BookHighlight[]>();
  for (const h of highlights) {
    const arr = byBook.get(h.bookId) || [];
    arr.push(h);
    byBook.set(h.bookId, arr);
  }
  for (const [bookId, list] of byBook.entries()) {
    await set(`${KEYS.HIGHLIGHTS_PREFIX}${bookId}`, list);
  }
}

// Clear all (Clean Slate)
export interface ClearAllDataOptions {
  /** Also wipe stored settings, including the Gemini key and Turso credentials. */
  includeCredentials?: boolean;
}

const APP_STORAGE_PREFIXES = ['obsidian_', 'lunaris_', 'solis_'];
// localStorage keys kept even on a full wipe (non-personal UI bookkeeping only).
const PRESERVED_LOCAL_KEYS = new Set(['lunaris_last_seen_version_v1']);

function isAppStorageKey(key: unknown): key is string {
  return typeof key === 'string' && APP_STORAGE_PREFIXES.some((p) => key.startsWith(p));
}

export async function clearAllData(options: ClearAllDataOptions = {}): Promise<void> {
  const includeCredentials = options.includeCredentials ?? false;
  const allKeys = await keys();
  for (const k of allKeys) {
    if (!isAppStorageKey(k)) continue;
    if (k === KEYS.SETTINGS && !includeCredentials) continue;
    await del(k);
  }
  // Re-seed empty collections so readers of these keys see a clean, valid shape.
  await set(KEYS.BOOKS_LIST, []);
  await set(KEYS.NOTES_LIST, []);
  await set(KEYS.WRITING_PROFILE, createEmptyWritingProfile());
  await set(KEYS.WISDOM_STATE, createEmptyWisdomState());
  await clearLastOpenedBook();

  if (typeof window !== 'undefined') {
    try {
      const lsKeys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && isAppStorageKey(k) && !PRESERVED_LOCAL_KEYS.has(k)) lsKeys.push(k);
      }
      lsKeys.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // localStorage may be unavailable (private mode); IndexedDB wipe already succeeded.
    }
    try {
      const ssKeys: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (k && isAppStorageKey(k)) ssKeys.push(k);
      }
      ssKeys.forEach((k) => window.sessionStorage.removeItem(k));
    } catch {
      // ignore
    }
  }
  clearDerivedKeyCache();
}
