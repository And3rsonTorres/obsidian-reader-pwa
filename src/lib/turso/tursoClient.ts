import { createClient, Client } from '@libsql/client/web';
import { VaultNote } from '@/types/vault';
import { Book, BookHighlight } from '@/types/book';
import { HabitDayLog } from '@/types/habit';
import { SyncCodePayload } from '@/types/sync';
import { WritingEntry, WritingProfile, PodcastEpisode } from '@/types/writing';
import { RssSyncState } from '@/types/rss';
import { WisdomState } from '@/types/flashcard';
import { NotificationPreferences } from '@/types/workspace';
import { EncryptedPayload } from '@/lib/crypto/vaultCrypto';
import {
  workerEncryptData,
  workerDecryptData,
  workerEncryptChunk,
  workerDecryptChunk
} from '@/lib/workers/workerBridge';

export const BOOK_CHUNK_SIZE = 512 * 1024; // 512KB per encrypted chunk for safe Turso HTTP payloads & low RAM
export const MANAGED_TURSO_URL = 'managed://obsidian-cloud';
export const MANAGED_TURSO_TOKEN = 'server-managed';

export interface ManagedTursoClient {
  readonly __managed: true;
}

export type VaultClient = Client | ManagedTursoClient;

export function isManagedClient(client: VaultClient): client is ManagedTursoClient {
  return Boolean((client as ManagedTursoClient)?.__managed);
}

export function isManagedTursoUrl(url?: string): boolean {
  return (url || '').trim() === MANAGED_TURSO_URL;
}

export async function checkManagedTursoAvailable(): Promise<boolean> {
  // Pure BYOK mode: server-managed Turso proxy is disabled
  return false;
}

async function callManagedVault<T = any>(
  action: string,
  payload: Record<string, any> = {},
  signal?: AbortSignal
): Promise<T> {
  const res = await fetch('/api/vault-sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
    signal
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Cloud vault sync error (${res.status})`);
  }
  return data as T;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CHUNK)));
  }
  return typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
}

function toUint8Array(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (typeof value === 'string') {
    const binary = typeof atob === 'function' ? atob(value) : Buffer.from(value, 'base64').toString('binary');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  throw new Error('Unsupported binary blob representation from Turso');
}

let cachedClient: Client | null = null;
let cachedConfig: { url: string; authToken: string } | null = null;

export function getTursoClient(url: string, authToken: string): VaultClient {
  const cleanUrl = (url || '').trim();
  const cleanToken = (authToken || '').trim();

  if (cleanUrl === MANAGED_TURSO_URL) {
    return { __managed: true };
  }

  if (cachedClient && cachedConfig?.url === cleanUrl && cachedConfig?.authToken === cleanToken) {
    return cachedClient;
  }
  cachedClient = createClient({
    url: cleanUrl,
    authToken: cleanToken
  });
  cachedConfig = { url: cleanUrl, authToken: cleanToken };
  return cachedClient;
}

export async function initTursoSchema(client: VaultClient): Promise<void> {
  if (isManagedClient(client)) {
    await callManagedVault('init_schema');
    return;
  }

  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS encrypted_vault_notes (
      id TEXT PRIMARY KEY,
      ciphertext TEXT NOT NULL,
      iv TEXT NOT NULL,
      salt TEXT NOT NULL,
      version INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS encrypted_books (
      id TEXT PRIMARY KEY,
      format TEXT NOT NULL,
      ciphertext TEXT NOT NULL,
      iv TEXT NOT NULL,
      salt TEXT NOT NULL,
      version INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS encrypted_highlights (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL,
      ciphertext TEXT NOT NULL,
      iv TEXT NOT NULL,
      salt TEXT NOT NULL,
      version INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS encrypted_habit_logs (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      ciphertext TEXT NOT NULL,
      iv TEXT NOT NULL,
      salt TEXT NOT NULL,
      version INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS encrypted_writing_state (
      id TEXT PRIMARY KEY,
      ciphertext TEXT NOT NULL,
      iv TEXT NOT NULL,
      salt TEXT NOT NULL,
      version INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS device_sync_sessions (
      code TEXT PRIMARY KEY,
      encrypted_payload TEXT NOT NULL,
      iv TEXT NOT NULL,
      salt TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS encrypted_book_chunks (
      book_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      total_chunks INTEGER NOT NULL,
      mime_type TEXT NOT NULL,
      total_size INTEGER NOT NULL,
      ciphertext BLOB NOT NULL,
      iv BLOB NOT NULL,
      salt BLOB NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (book_id, chunk_index)
    );
  `);
  // Idempotent migration for pre-v0.4.1 Turso databases lacking the version column
  try {
    await client.execute('ALTER TABLE encrypted_book_chunks ADD COLUMN version INTEGER NOT NULL DEFAULT 1');
  } catch {
    // Column already exists
  }
}

// Notes Sync
export async function syncNotesToTurso(
  client: VaultClient,
  notes: VaultNote[],
  passphrase: string
): Promise<number> {
  if (isManagedClient(client)) {
    if (notes.length === 0) return 0;
    const items = [];
    for (const note of notes) {
      const encrypted = await workerEncryptData(note, passphrase);
      items.push({
        id: note.id,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        salt: encrypted.salt,
        version: encrypted.version,
        updatedAt: note.updatedAt || Date.now()
      });
    }
    const res = await callManagedVault<{ count: number }>('upsert_notes', { items });
    return res.count ?? items.length;
  }

  let count = 0;
  for (const note of notes) {
    const encrypted = await workerEncryptData(note, passphrase);
    await client.execute({
      sql: `
        INSERT INTO encrypted_vault_notes (id, ciphertext, iv, salt, version, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          ciphertext = excluded.ciphertext,
          iv = excluded.iv,
          salt = excluded.salt,
          version = excluded.version,
          updated_at = excluded.updated_at
      `,
      args: [
        note.id,
        encrypted.ciphertext,
        encrypted.iv,
        encrypted.salt,
        encrypted.version,
        note.updatedAt || Date.now()
      ]
    });
    count++;
  }
  return count;
}

export async function fetchNotesFromTurso(
  client: VaultClient,
  passphrase: string
): Promise<VaultNote[]> {
  const rows = isManagedClient(client)
    ? (await callManagedVault<{ rows: any[] }>('list_notes')).rows
    : (await client.execute('SELECT * FROM encrypted_vault_notes ORDER BY updated_at DESC')).rows;

  const decryptedNotes: VaultNote[] = [];
  for (const row of rows) {
    const payload: EncryptedPayload = {
      ciphertext: row.ciphertext as string,
      iv: row.iv as string,
      salt: row.salt as string,
      version: Number(row.version) || 1
    };
    try {
      const note = await workerDecryptData<VaultNote>(payload, passphrase);
      decryptedNotes.push(note);
    } catch (err) {
      console.error(`Failed to decrypt note ${row.id}: incorrect passphrase or corrupted data`, err);
    }
  }
  return decryptedNotes;
}

export async function deleteNoteFromTurso(client: VaultClient, noteId: string): Promise<void> {
  if (isManagedClient(client)) {
    await callManagedVault('delete_note', { id: noteId });
    return;
  }
  await client.execute({ sql: 'DELETE FROM encrypted_vault_notes WHERE id = ?', args: [noteId] });
}

// Books Sync
export async function syncBooksToTurso(
  client: VaultClient,
  books: Book[],
  passphrase: string
): Promise<number> {
  if (isManagedClient(client)) {
    if (books.length === 0) return 0;
    const items = [];
    for (const book of books) {
      const { fileBlob: _fb, fileBuffer: _fbuf, ...metadata } = book;
      const encrypted = await workerEncryptData(metadata, passphrase);
      items.push({
        id: book.id,
        format: book.format,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        salt: encrypted.salt,
        version: encrypted.version,
        updatedAt: book.lastReadAt || Date.now()
      });
    }
    const res = await callManagedVault<{ count: number }>('upsert_books', { items });
    return res.count ?? items.length;
  }

  let count = 0;
  for (const book of books) {
    const { fileBlob: _fb, fileBuffer: _fbuf, ...metadata } = book;
    const encrypted = await workerEncryptData(metadata, passphrase);
    await client.execute({
      sql: `
        INSERT INTO encrypted_books (id, format, ciphertext, iv, salt, version, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          format = excluded.format,
          ciphertext = excluded.ciphertext,
          iv = excluded.iv,
          salt = excluded.salt,
          version = excluded.version,
          updated_at = excluded.updated_at
      `,
      args: [
        book.id,
        book.format,
        encrypted.ciphertext,
        encrypted.iv,
        encrypted.salt,
        encrypted.version,
        book.lastReadAt || Date.now()
      ]
    });
    count++;
  }
  return count;
}

export async function fetchBooksFromTurso(
  client: VaultClient,
  passphrase: string
): Promise<Book[]> {
  const rows = isManagedClient(client)
    ? (await callManagedVault<{ rows: any[] }>('list_books')).rows
    : (await client.execute('SELECT * FROM encrypted_books ORDER BY updated_at DESC')).rows;

  const decryptedBooks: Book[] = [];
  for (const row of rows) {
    const payload: EncryptedPayload = {
      ciphertext: row.ciphertext as string,
      iv: row.iv as string,
      salt: row.salt as string,
      version: Number(row.version) || 1
    };
    try {
      const book = await workerDecryptData<Book>(payload, passphrase);
      decryptedBooks.push(book);
    } catch (err) {
      console.error(`Failed to decrypt book ${row.id}: incorrect passphrase`, err);
    }
  }
  return decryptedBooks;
}

export interface EncryptedUploadOptions {
  onProgress?: (percent: number, uploadedChunks: number, totalChunks: number) => void;
  signal?: AbortSignal;
}

/**
 * Streams a book Blob in 512KB AES-256-GCM encrypted chunks (with AAD) to Turso.
 * Idempotent & resumable: inspects already-uploaded chunk_index rows and resumes cleanly.
 */
export async function uploadEncryptedBookToTurso(
  client: VaultClient,
  book: Book,
  blob: Blob,
  passphrase: string,
  options: EncryptedUploadOptions = {}
): Promise<{ totalChunks: number; skippedChunks: number; aborted: boolean }> {
  await initTursoSchema(client);

  const totalSize = blob.size;
  const totalChunks = Math.max(1, Math.ceil(totalSize / BOOK_CHUNK_SIZE));
  const mimeType = book.mimeType || blob.type || 'application/octet-stream';

  const existingRows = isManagedClient(client)
    ? (await callManagedVault<{ rows: any[] }>('get_book_chunks_meta', { bookId: book.id }, options.signal)).rows
    : (
        await client.execute({
          sql: 'SELECT chunk_index, total_chunks, total_size, salt FROM encrypted_book_chunks WHERE book_id = ?',
          args: [book.id]
        })
      ).rows;

  const uploadedIndices = new Set<number>();
  let salt: Uint8Array | null = null;
  let needsReset = false;

  for (const row of existingRows) {
    const rowTotalChunks = Number(row.total_chunks);
    const rowTotalSize = Number(row.total_size);
    if (rowTotalChunks !== totalChunks || rowTotalSize !== totalSize) {
      needsReset = true;
      break;
    }
    uploadedIndices.add(Number(row.chunk_index));
    if (!salt && row.salt) {
      salt = toUint8Array(row.salt);
    }
  }

  if (needsReset) {
    if (isManagedClient(client)) {
      await callManagedVault('delete_book_chunks', { bookId: book.id }, options.signal);
    } else {
      await client.execute({
        sql: 'DELETE FROM encrypted_book_chunks WHERE book_id = ?',
        args: [book.id]
      });
    }
    uploadedIndices.clear();
    salt = null;
  }

  if (!salt) {
    salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  }

  let completed = uploadedIndices.size;
  const skippedChunks = completed;
  options.onProgress?.(Math.min(100, Math.round((completed / totalChunks) * 100)), completed, totalChunks);

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    if (options.signal?.aborted) {
      return { totalChunks, skippedChunks, aborted: true };
    }
    if (uploadedIndices.has(chunkIndex)) {
      continue;
    }

    const start = chunkIndex * BOOK_CHUNK_SIZE;
    const end = Math.min(totalSize, start + BOOK_CHUNK_SIZE);
    const chunkBuffer = await blob.slice(start, end).arrayBuffer();
    const aad = `${book.id}:${chunkIndex}:${totalChunks}`;

    const encrypted = await workerEncryptChunk(chunkBuffer, passphrase, salt, aad, 2);

    if (options.signal?.aborted) {
      return { totalChunks, skippedChunks, aborted: true };
    }

    if (isManagedClient(client)) {
      await callManagedVault(
        'upsert_book_chunk',
        {
          bookId: book.id,
          chunkIndex,
          totalChunks,
          mimeType,
          totalSize,
          ciphertext: uint8ToBase64(encrypted.ciphertext),
          iv: uint8ToBase64(encrypted.iv),
          salt: uint8ToBase64(encrypted.salt),
          version: encrypted.version || 2
        },
        options.signal
      );
    } else {
      await client.execute({
        sql: `
          INSERT INTO encrypted_book_chunks
            (book_id, chunk_index, total_chunks, mime_type, total_size, ciphertext, iv, salt, version, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(book_id, chunk_index) DO UPDATE SET
            total_chunks = excluded.total_chunks,
            mime_type = excluded.mime_type,
            total_size = excluded.total_size,
            ciphertext = excluded.ciphertext,
            iv = excluded.iv,
            salt = excluded.salt,
            version = excluded.version,
            updated_at = excluded.updated_at
        `,
        args: [
          book.id,
          chunkIndex,
          totalChunks,
          mimeType,
          totalSize,
          encrypted.ciphertext,
          encrypted.iv,
          encrypted.salt,
          encrypted.version || 2,
          Date.now()
        ]
      });
    }

    completed++;
    options.onProgress?.(Math.min(100, Math.round((completed / totalChunks) * 100)), completed, totalChunks);
  }

  const updatedBookMeta: Book = {
    ...book,
    mimeType,
    cloudSyncStatus: 'synced',
    cloudSyncProgress: 100,
    cloudChunksCount: totalChunks
  };
  await syncBooksToTurso(client, [updatedBookMeta], passphrase);

  return { totalChunks, skippedChunks, aborted: false };
}

/**
 * Streams and decrypts an encrypted book's chunks from Turso on demand.
 * Verifies AES-256-GCM AAD on every chunk before assembling the final Blob.
 */
export async function downloadEncryptedBookFromTurso(
  client: VaultClient,
  bookId: string,
  passphrase: string,
  onProgress?: (percent: number, downloadedChunks: number, totalChunks: number) => void,
  signal?: AbortSignal
): Promise<Blob | null> {
  await initTursoSchema(client);

  let count = 0;
  let totalChunks = 0;
  let mimeType = 'application/octet-stream';

  if (isManagedClient(client)) {
    const meta = await callManagedVault<{ cnt: number; total: number; mime: string }>(
      'get_book_chunk_summary',
      { bookId },
      signal
    );
    count = Number(meta.cnt || 0);
    totalChunks = Number(meta.total || 0);
    mimeType = meta.mime || 'application/octet-stream';
  } else {
    const metaRes = await client.execute({
      sql: 'SELECT COUNT(*) AS cnt, MAX(total_chunks) AS total, MAX(mime_type) AS mime FROM encrypted_book_chunks WHERE book_id = ?',
      args: [bookId]
    });
    const row = metaRes.rows[0];
    count = Number(row?.cnt || 0);
    totalChunks = Number(row?.total || 0);
    mimeType = (row?.mime as string) || 'application/octet-stream';
  }

  if (count === 0 || totalChunks === 0 || count < totalChunks) {
    return null;
  }

  const decryptedParts: ArrayBuffer[] = [];

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    if (signal?.aborted) return null;

    let ciphertext: Uint8Array;
    let iv: Uint8Array;
    let salt: Uint8Array;
    let chunkVersion = 1;

    if (isManagedClient(client)) {
      const cData = await callManagedVault<{ found: boolean; ciphertext: string; iv: string; salt: string; version?: number }>(
        'get_book_chunk',
        { bookId, chunkIndex },
        signal
      );
      if (!cData.found) {
        throw new Error(`Missing encrypted chunk ${chunkIndex}/${totalChunks} for book ${bookId}`);
      }
      ciphertext = toUint8Array(cData.ciphertext);
      iv = toUint8Array(cData.iv);
      salt = toUint8Array(cData.salt);
      chunkVersion = Number(cData.version) || 1;
    } else {
      const chunkRes = await client.execute({
        sql: 'SELECT ciphertext, iv, salt, version FROM encrypted_book_chunks WHERE book_id = ? AND chunk_index = ?',
        args: [bookId, chunkIndex]
      });
      if (chunkRes.rows.length === 0) {
        throw new Error(`Missing encrypted chunk ${chunkIndex}/${totalChunks} for book ${bookId}`);
      }
      const cRow = chunkRes.rows[0];
      ciphertext = toUint8Array(cRow.ciphertext);
      iv = toUint8Array(cRow.iv);
      salt = toUint8Array(cRow.salt);
      chunkVersion = Number(cRow.version) || 1;
    }

    const aad = `${bookId}:${chunkIndex}:${totalChunks}`;
    const plainBuffer = await workerDecryptChunk(ciphertext, iv, salt, passphrase, aad, chunkVersion);
    decryptedParts.push(plainBuffer);

    onProgress?.(Math.min(100, Math.round(((chunkIndex + 1) / totalChunks) * 100)), chunkIndex + 1, totalChunks);
  }

  return new Blob(decryptedParts, { type: mimeType });
}

/**
 * Returns the set of book IDs that have complete encrypted binaries stored in Turso.
 */
export async function getSyncedBookIdsFromTurso(client: VaultClient): Promise<Set<string>> {
  try {
    await initTursoSchema(client);
    if (isManagedClient(client)) {
      const res = await callManagedVault<{ ids: string[] }>('list_synced_book_ids');
      return new Set<string>(res.ids || []);
    }
    const res = await client.execute(
      'SELECT book_id, COUNT(*) AS cnt, MAX(total_chunks) AS total FROM encrypted_book_chunks GROUP BY book_id'
    );
    const synced = new Set<string>();
    for (const row of res.rows) {
      if (Number(row.cnt) >= Number(row.total) && Number(row.total) > 0) {
        synced.add(String(row.book_id));
      }
    }
    return synced;
  } catch {
    return new Set<string>();
  }
}

export async function deleteBookChunksFromTurso(client: VaultClient, bookId: string): Promise<void> {
  try {
    if (isManagedClient(client)) {
      await callManagedVault('delete_book_chunks', { bookId });
      return;
    }
    await client.execute({
      sql: 'DELETE FROM encrypted_book_chunks WHERE book_id = ?',
      args: [bookId]
    });
  } catch (err) {
    console.warn('Failed to delete encrypted book chunks from Turso:', err);
  }
}

// Habits Sync
export async function syncHabitsToTurso(
  client: VaultClient,
  habits: HabitDayLog[],
  passphrase: string
): Promise<number> {
  if (isManagedClient(client)) {
    if (habits.length === 0) return 0;
    const items = [];
    for (const log of habits) {
      const encrypted = await workerEncryptData(log, passphrase);
      items.push({
        id: log.id,
        date: log.date,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        salt: encrypted.salt,
        version: encrypted.version
      });
    }
    const res = await callManagedVault<{ count: number }>('upsert_habits', { items });
    return res.count ?? items.length;
  }

  let count = 0;
  for (const log of habits) {
    const encrypted = await workerEncryptData(log, passphrase);
    await client.execute({
      sql: `
        INSERT INTO encrypted_habit_logs (id, date, ciphertext, iv, salt, version, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          date = excluded.date,
          ciphertext = excluded.ciphertext,
          iv = excluded.iv,
          salt = excluded.salt,
          version = excluded.version,
          updated_at = excluded.updated_at
      `,
      args: [
        log.id,
        log.date,
        encrypted.ciphertext,
        encrypted.iv,
        encrypted.salt,
        encrypted.version,
        Date.now()
      ]
    });
    count++;
  }
  return count;
}

export async function fetchHabitsFromTurso(
  client: VaultClient,
  passphrase: string
): Promise<HabitDayLog[]> {
  const rows = isManagedClient(client)
    ? (await callManagedVault<{ rows: any[] }>('list_habits')).rows
    : (await client.execute('SELECT * FROM encrypted_habit_logs ORDER BY date DESC')).rows;

  const decryptedHabits: HabitDayLog[] = [];
  for (const row of rows) {
    const payload: EncryptedPayload = {
      ciphertext: row.ciphertext as string,
      iv: row.iv as string,
      salt: row.salt as string,
      version: Number(row.version) || 1
    };
    try {
      const log = await workerDecryptData<HabitDayLog>(payload, passphrase);
      decryptedHabits.push(log);
    } catch (err) {
      console.error(`Failed to decrypt habit log ${row.id}`, err);
    }
  }
  return decryptedHabits;
}

// Book Highlights Sync (Lunaris Reader -> Solis Writer Citation Drawer)
export async function syncHighlightsToTurso(
  client: VaultClient,
  highlights: BookHighlight[],
  passphrase: string
): Promise<number> {
  if (highlights.length === 0) return 0;
  if (isManagedClient(client)) {
    const items = [];
    for (const h of highlights) {
      const encrypted = await workerEncryptData(h, passphrase);
      items.push({
        id: h.id,
        bookId: h.bookId,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        salt: encrypted.salt,
        version: encrypted.version,
        createdAt: h.createdAt || Date.now()
      });
    }
    const res = await callManagedVault<{ count: number }>('upsert_highlights', { items });
    return res.count ?? items.length;
  }

  let count = 0;
  for (const h of highlights) {
    const encrypted = await workerEncryptData(h, passphrase);
    await client.execute({
      sql: `
        INSERT INTO encrypted_highlights (id, book_id, ciphertext, iv, salt, version, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          book_id = excluded.book_id,
          ciphertext = excluded.ciphertext,
          iv = excluded.iv,
          salt = excluded.salt,
          version = excluded.version,
          created_at = excluded.created_at
      `,
      args: [
        h.id,
        h.bookId,
        encrypted.ciphertext,
        encrypted.iv,
        encrypted.salt,
        encrypted.version,
        h.createdAt || Date.now()
      ]
    });
    count++;
  }
  return count;
}

export async function fetchHighlightsFromTurso(
  client: VaultClient,
  passphrase: string
): Promise<BookHighlight[]> {
  const rows = isManagedClient(client)
    ? (await callManagedVault<{ rows: any[] }>('list_highlights')).rows
    : (await client.execute('SELECT * FROM encrypted_highlights ORDER BY created_at DESC')).rows;

  const decrypted: BookHighlight[] = [];
  for (const row of rows) {
    const payload: EncryptedPayload = {
      ciphertext: row.ciphertext as string,
      iv: row.iv as string,
      salt: row.salt as string,
      version: Number(row.version) || 1
    };
    try {
      const item = await workerDecryptData<BookHighlight>(payload, passphrase);
      decrypted.push(item);
    } catch (err) {
      console.error(`Failed to decrypt highlight ${row.id}`, err);
    }
  }
  return decrypted;
}

export async function deleteHighlightFromTurso(client: VaultClient, highlightId: string): Promise<void> {
  if (isManagedClient(client)) return;
  await client.execute({
    sql: 'DELETE FROM encrypted_highlights WHERE id = ?',
    args: [highlightId]
  });
}

export async function deleteBookFromTurso(client: VaultClient, bookId: string): Promise<void> {
  if (isManagedClient(client)) return;
  await client.execute({
    sql: 'DELETE FROM encrypted_books WHERE id = ?',
    args: [bookId]
  });
  await client.execute({
    sql: 'DELETE FROM encrypted_highlights WHERE book_id = ?',
    args: [bookId]
  });
  await deleteBookChunksFromTurso(client, bookId);
}

// Writing Studio, Personal Wisdom, Notification Preferences, RSS Subscriptions & Sync Tombstones Bundle
export interface EncryptedWritingStateBundle {
  entries: WritingEntry[];
  profile: WritingProfile;
  wisdom?: WisdomState;
  notifications?: NotificationPreferences;
  podcasts?: PodcastEpisode[];
  rss?: RssSyncState;
  tombstones?: {
    deletedBookIds: Record<string, number>;
    deletedHighlightIds: Record<string, number>;
    deletedPodcastIds?: Record<string, number>;
    deletedFeedIds?: Record<string, number>;
  };
}

export async function syncWritingStateToTurso(
  client: VaultClient,
  state: EncryptedWritingStateBundle,
  passphrase: string
): Promise<boolean> {
  const encrypted = await workerEncryptData(state, passphrase);
  if (isManagedClient(client)) {
    await callManagedVault('upsert_writing_state', {
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      salt: encrypted.salt,
      version: encrypted.version
    });
    return true;
  }

  await client.execute({
    sql: `
      INSERT INTO encrypted_writing_state (id, ciphertext, iv, salt, version, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        ciphertext = excluded.ciphertext,
        iv = excluded.iv,
        salt = excluded.salt,
        version = excluded.version,
        updated_at = excluded.updated_at
    `,
    args: [
      'atelier_primary_state',
      encrypted.ciphertext,
      encrypted.iv,
      encrypted.salt,
      encrypted.version,
      Date.now()
    ]
  });
  return true;
}

export async function fetchWritingStateFromTurso(
  client: VaultClient,
  passphrase: string
): Promise<EncryptedWritingStateBundle | null> {
  let row: any = null;
  if (isManagedClient(client)) {
    const res = await callManagedVault<{ found: boolean; row?: any }>('get_writing_state');
    if (!res.found || !res.row) return null;
    row = res.row;
  } else {
    const result = await client.execute({
      sql: 'SELECT * FROM encrypted_writing_state WHERE id = ?',
      args: ['atelier_primary_state']
    });
    if (result.rows.length === 0) return null;
    row = result.rows[0];
  }

  const payload: EncryptedPayload = {
    ciphertext: row.ciphertext as string,
    iv: row.iv as string,
    salt: row.salt as string,
    version: Number(row.version) || 1
  };
  try {
    return await workerDecryptData<EncryptedWritingStateBundle>(payload, passphrase);
  } catch (err) {
    console.error('Failed to decrypt Atelier writing state from Turso', err);
    return null;
  }
}

// Device Sync Session Pairing
export async function createDeviceSyncSession(
  client: VaultClient,
  code: string,
  payload: SyncCodePayload,
  pin: string
): Promise<boolean> {
  await initTursoSchema(client);
  const encrypted = await workerEncryptData(payload, pin);

  if (isManagedClient(client)) {
    await callManagedVault('upsert_sync_session', {
      code: code.toUpperCase().trim(),
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      salt: encrypted.salt
    });
    return true;
  }

  const now = Date.now();
  const expiresAt = now + 15 * 60 * 1000;

  await client.execute({
    sql: `
      INSERT INTO device_sync_sessions (code, encrypted_payload, iv, salt, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET
        encrypted_payload = excluded.encrypted_payload,
        iv = excluded.iv,
        salt = excluded.salt,
        created_at = excluded.created_at,
        expires_at = excluded.expires_at
    `,
    args: [
      code.toUpperCase().trim(),
      encrypted.ciphertext,
      encrypted.iv,
      encrypted.salt,
      now,
      expiresAt
    ]
  });
  return true;
}

export async function redeemDeviceSyncSession(
  client: VaultClient,
  code: string,
  pin: string
): Promise<SyncCodePayload | null> {
  await initTursoSchema(client);
  let row: any = null;

  if (isManagedClient(client)) {
    const res = await callManagedVault<{ found: boolean; row?: any }>('get_sync_session', {
      code: code.toUpperCase().trim()
    });
    if (!res.found || !res.row) return null;
    row = res.row;
  } else {
    const result = await client.execute({
      sql: 'SELECT * FROM device_sync_sessions WHERE code = ? AND expires_at > ?',
      args: [code.toUpperCase().trim(), Date.now()]
    });
    if (result.rows.length === 0) return null;
    row = result.rows[0];
  }

  const payload: EncryptedPayload = {
    ciphertext: row.encrypted_payload as string,
    iv: row.iv as string,
    salt: row.salt as string,
    version: 1
  };

  try {
    return await workerDecryptData<SyncCodePayload>(payload, pin);
  } catch (err) {
    console.error('Failed to decrypt device sync session with provided code/pin', err);
    throw new Error('Incorrect sync code or pairing PIN');
  }
}

// Zero-knowledge Next.js Relay API (lets fresh devices redeem 6-char codes with zero pre-config)
export async function registerRelaySyncSession(
  code: string,
  payload: SyncCodePayload,
  pin: string
): Promise<boolean> {
  const encrypted = await workerEncryptData(payload, pin);
  const res = await fetch('/api/device-sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: code.toUpperCase().trim(),
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      salt: encrypted.salt,
      version: encrypted.version
    })
  });
  return res.ok;
}

export async function redeemRelaySyncSession(
  code: string,
  pin: string
): Promise<SyncCodePayload | null> {
  const res = await fetch(`/api/device-sync?code=${encodeURIComponent(code.toUpperCase().trim())}`);
  if (!res.ok) return null;
  const data = await res.json();
  if (!data?.found || !data?.session) return null;

  const encrypted: EncryptedPayload = {
    ciphertext: data.session.ciphertext,
    iv: data.session.iv,
    salt: data.session.salt,
    version: Number(data.session.version) || 1
  };
  return await workerDecryptData<SyncCodePayload>(encrypted, pin);
}

// Extract raw sync token if user pasted a full Magic Link URL (e.g. https://.../#sync=... or ?sync=...)
export function extractSyncTokenFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const parsed = new URL(trimmed);
      if (parsed.hash) {
        const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        const hSync = hashParams.get('sync') || hashParams.get('code');
        if (hSync) return hSync.trim();
      }
      const qSync = parsed.searchParams.get('sync') || parsed.searchParams.get('code');
      if (qSync) return qSync.trim();
    }
  } catch {
    // Not a URL, treat as raw code or direct sync key
  }
  return trimmed.replace(/^#?(?:sync|code)=/i, '').trim();
}

/**
 * @deprecated Plaintext OBSYNC1_ tokens are retired as of v0.4.1.
 * Use encodeEncryptedSyncCode (OBSYNC2_) instead.
 */
export function encodeDirectSyncCode(_payload: SyncCodePayload): string {
  void _payload;
  return '';
}

/**
 * Plaintext OBSYNC1_ tokens are retired as of v0.4.1 so unencrypted credentials
 * are never accepted from URLs or QR codes. Always returns null.
 */
export function decodeDirectSyncCode(_rawInput: string): SyncCodePayload | null {
  void _rawInput;
  return null;
}

interface EncryptedSyncEnvelope {
  v: number;
  s: string;
  iv: string;
  ct: string;
}

const ENCRYPTED_SYNC_PREFIX = 'OBSYNC2_';

function toBase64UrlString(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return uint8ToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64UrlString(token: string): string {
  let base64 = token.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  const binary = typeof atob === 'function' ? atob(base64) : Buffer.from(base64, 'base64').toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function isEncryptedSyncToken(rawInput: string): boolean {
  const extracted = extractSyncTokenFromInput(rawInput);
  return extracted.startsWith(ENCRYPTED_SYNC_PREFIX) && extracted.length > ENCRYPTED_SYNC_PREFIX.length + 16;
}

/**
 * Encrypts a SyncCodePayload with AES-256-GCM + PBKDF2-HMAC-SHA256 (600,000 iterations)
 * into a self-contained, serverless, cold-start-proof OBSYNC2_ token safe for QR codes and #sync= hash links.
 */
export async function encodeEncryptedSyncCode(
  payload: SyncCodePayload,
  unlockSecret: string
): Promise<string> {
  const secret = unlockSecret.trim();
  if (!secret) {
    throw new Error('An unlock code or passphrase is required to encrypt the pairing QR.');
  }
  const encrypted = await workerEncryptData(payload, secret);
  const envelope: EncryptedSyncEnvelope = {
    v: encrypted.version || 2,
    s: encrypted.salt,
    iv: encrypted.iv,
    ct: encrypted.ciphertext,
  };
  return `${ENCRYPTED_SYNC_PREFIX}${toBase64UrlString(JSON.stringify(envelope))}`;
}

/**
 * Decrypts an OBSYNC2_ pairing token using the user's out-of-band unlock secret and strictly enforces expiresAt.
 */
export async function decodeEncryptedSyncCode(
  rawInput: string,
  unlockSecret: string
): Promise<SyncCodePayload> {
  const extracted = extractSyncTokenFromInput(rawInput);
  if (!extracted.startsWith(ENCRYPTED_SYNC_PREFIX)) {
    throw new Error('Not a valid encrypted OBSYNC2 pairing token.');
  }
  const secret = unlockSecret.trim();
  if (!secret) {
    throw new Error('Enter the unlock code or passphrase shown on your other device.');
  }

  let envelope: Partial<EncryptedSyncEnvelope>;
  try {
    envelope = JSON.parse(fromBase64UrlString(extracted.slice(ENCRYPTED_SYNC_PREFIX.length))) as Partial<EncryptedSyncEnvelope>;
  } catch {
    throw new Error('Pairing QR or link appears corrupted. Try scanning or copying it again.');
  }

  if (!envelope?.ct || !envelope?.iv || !envelope?.s) {
    throw new Error('Incomplete encrypted pairing payload.');
  }

  const encrypted: EncryptedPayload = {
    ciphertext: envelope.ct,
    iv: envelope.iv,
    salt: envelope.s,
    version: Number(envelope.v) || 2,
  };

  let parsed: SyncCodePayload;
  try {
    parsed = await workerDecryptData<SyncCodePayload>(encrypted, secret);
  } catch {
    throw new Error('Incorrect unlock code or passphrase. Double-check the code on your primary device and try again.');
  }

  if (!parsed || !parsed.tursoUrl || !parsed.tursoAuthToken || !parsed.encryptionPassphrase) {
    throw new Error('Decrypted pairing payload is missing required vault credentials.');
  }
  if (parsed.tursoUrl.trim() === MANAGED_TURSO_URL) {
    throw new Error('Legacy server-managed vaults are disabled in Pure BYOK mode.');
  }
  // Strictly require a valid, finite, future expiresAt so omitting the field cannot bypass expiry.
  if (typeof parsed.expiresAt !== 'number' || !Number.isFinite(parsed.expiresAt) || Date.now() > parsed.expiresAt) {
    throw new Error('This encrypted pairing QR / link has expired or lacks a valid expiry. Generate a fresh one on your primary device.');
  }

  return parsed;
}
