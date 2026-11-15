import { createClient, Client } from '@libsql/client/web';
import { VaultNote } from '@/types/vault';
import { Book, BookHighlight } from '@/types/book';
import { HabitDayLog } from '@/types/habit';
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
