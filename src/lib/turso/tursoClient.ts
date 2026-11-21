import { createClient, Client } from '@libsql/client/web';
import { VaultNote } from '@/types/vault';
import { Book, BookHighlight } from '@/types/book';
import { HabitDayLog } from '@/types/habit';
import { SyncCodePayload } from '@/types/sync';
import { WritingEntry, WritingProfile } from '@/types/writing';
import { EncryptedPayload } from '@/lib/crypto/vaultCrypto';
import { workerEncryptData, workerDecryptData } from '@/lib/workers/workerBridge';

let cachedClient: Client | null = null;
let cachedConfig: { url: string; authToken: string } | null = null;

export function getTursoClient(url: string, authToken: string): Client {
  if (cachedClient && cachedConfig?.url === url && cachedConfig?.authToken === authToken) {
    return cachedClient;
  }
  cachedClient = createClient({
    url: url.trim(),
    authToken: authToken.trim()
  });
  cachedConfig = { url, authToken };
  return cachedClient;
}

export async function initTursoSchema(client: Client): Promise<void> {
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
  `);
}

// Notes Sync
export async function syncNotesToTurso(
  client: Client,
  notes: VaultNote[],
  passphrase: string
): Promise<number> {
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
  client: Client,
  passphrase: string
): Promise<VaultNote[]> {
  const result = await client.execute('SELECT * FROM encrypted_vault_notes ORDER BY updated_at DESC');
  const decryptedNotes: VaultNote[] = [];

  for (const row of result.rows) {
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

// Books Sync
export async function syncBooksToTurso(
  client: Client,
  books: Book[],
  passphrase: string
): Promise<number> {
  let count = 0;
  for (const book of books) {
    // Strip raw buffers before serializing to avoid huge network payloads in metadata table
    const { fileBlob, fileBuffer, ...metadata } = book;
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
  client: Client,
  passphrase: string
): Promise<Book[]> {
  const result = await client.execute('SELECT * FROM encrypted_books ORDER BY updated_at DESC');
  const decryptedBooks: Book[] = [];

  for (const row of result.rows) {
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

// Habits Sync
export async function syncHabitsToTurso(
  client: Client,
  habits: HabitDayLog[],
  passphrase: string
): Promise<number> {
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
  client: Client,
  passphrase: string
): Promise<HabitDayLog[]> {
  const result = await client.execute('SELECT * FROM encrypted_habit_logs ORDER BY date DESC');
  const decryptedHabits: HabitDayLog[] = [];

  for (const row of result.rows) {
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

// Writing Studio State Sync (Atelier Entries + RPG Profile)
export interface EncryptedWritingStateBundle {
  entries: WritingEntry[];
  profile: WritingProfile;
}

export async function syncWritingStateToTurso(
  client: Client,
  state: EncryptedWritingStateBundle,
  passphrase: string
): Promise<boolean> {
  const encrypted = await workerEncryptData(state, passphrase);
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
  client: Client,
  passphrase: string
): Promise<EncryptedWritingStateBundle | null> {
  const result = await client.execute({
    sql: 'SELECT * FROM encrypted_writing_state WHERE id = ?',
    args: ['atelier_primary_state']
  });
  if (result.rows.length === 0) return null;
  const row = result.rows[0];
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
  client: Client,
  code: string,
  payload: SyncCodePayload,
  pin: string
): Promise<boolean> {
  await initTursoSchema(client);
  const encrypted = await workerEncryptData(payload, pin);
  const now = Date.now();
  const expiresAt = now + 15 * 60 * 1000; // 15 minutes TTL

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
  client: Client,
  code: string,
  pin: string
): Promise<SyncCodePayload | null> {
  await initTursoSchema(client);
  const now = Date.now();
  const result = await client.execute({
    sql: 'SELECT * FROM device_sync_sessions WHERE code = ? AND expires_at > ?',
    args: [code.toUpperCase().trim(), now]
  });

  if (result.rows.length === 0) {
    return null;
  }

  const row = result.rows[0];
  const payload: EncryptedPayload = {
    ciphertext: row.encrypted_payload as string,
    iv: row.iv as string,
    salt: row.salt as string,
    version: 1
  };

  try {
    const decrypted = await workerDecryptData<SyncCodePayload>(payload, pin);
    return decrypted;
  } catch (err) {
    console.error('Failed to decrypt device sync session with provided code/pin', err);
    throw new Error('Incorrect sync code or pairing PIN');
  }
}

// Direct URL/QR Code Serialization (fallback or direct device-to-device)
export function encodeDirectSyncCode(payload: SyncCodePayload): string {
  try {
    const jsonStr = JSON.stringify(payload);
    // Base64 URL-safe encode
    if (typeof window !== 'undefined') {
      return window.btoa(encodeURIComponent(jsonStr))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    }
    return Buffer.from(encodeURIComponent(jsonStr)).toString('base64url');
  } catch (e) {
    console.error('Failed to encode direct sync code', e);
    return '';
  }
}

export function decodeDirectSyncCode(codeStr: string): SyncCodePayload | null {
  try {
    let base64 = codeStr.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }
    let jsonStr = '';
    if (typeof window !== 'undefined') {
      jsonStr = decodeURIComponent(window.atob(base64));
    } else {
      jsonStr = decodeURIComponent(Buffer.from(base64, 'base64').toString('utf-8'));
    }
    const parsed = JSON.parse(jsonStr) as SyncCodePayload;
    if (parsed && parsed.version) {
      return parsed;
    }
    return null;
  } catch (e) {
    console.error('Failed to decode direct sync code', e);
    return null;
  }
}

