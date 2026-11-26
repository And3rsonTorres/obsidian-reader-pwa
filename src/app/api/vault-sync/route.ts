import { NextRequest, NextResponse } from 'next/server';
import { createClient, Client } from '@libsql/client/web';

let cachedClient: Client | null = null;
let schemaInitialized = false;

function getServerTursoClient(): Client | null {
  const url = (process.env.TURSO_DATABASE_URL || '').trim();
  const authToken = (process.env.TURSO_AUTH_TOKEN || '').trim();
  if (!url || !authToken) return null;
  if (!cachedClient) {
    cachedClient = createClient({ url, authToken });
  }
  return cachedClient;
}

async function ensureSchema(client: Client) {
  if (schemaInitialized) return;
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
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (book_id, chunk_index)
    );
  `);
  schemaInitialized = true;
}

function toBase64(val: unknown): string {
  if (val instanceof Uint8Array) return Buffer.from(val).toString('base64');
  if (val instanceof ArrayBuffer) return Buffer.from(val).toString('base64');
  if (ArrayBuffer.isView(val)) {
    return Buffer.from(val.buffer, val.byteOffset, val.byteLength).toString('base64');
  }
  if (typeof val === 'string') return val;
  return '';
}

function fromBase64(b64: string): Uint8Array {
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

// Check whether server-managed Turso credentials are configured (never leaks URL or token)
export async function GET() {
  const configured = Boolean(
    process.env.TURSO_DATABASE_URL?.trim() && process.env.TURSO_AUTH_TOKEN?.trim()
  );
  return NextResponse.json({ configured });
}

// Strictly allowlisted zero-knowledge encrypted vault operations (client encrypts/decrypts all payloads)
export async function POST(request: NextRequest) {
  const client = getServerTursoClient();
  if (!client) {
    return NextResponse.json(
      { error: 'Server-managed Turso database is not configured.' },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const action = typeof body?.action === 'string' ? body.action : '';

    await ensureSchema(client);

    switch (action) {
      case 'init_schema': {
        return NextResponse.json({ ok: true });
      }

      case 'upsert_notes': {
        const items = Array.isArray(body.items) ? body.items : [];
        let count = 0;
        for (const item of items) {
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
              String(item.id),
              String(item.ciphertext),
              String(item.iv),
              String(item.salt),
              Number(item.version) || 1,
              Number(item.updatedAt) || Date.now()
            ]
          });
          count++;
        }
        return NextResponse.json({ ok: true, count });
      }

      case 'list_notes': {
        const res = await client.execute('SELECT * FROM encrypted_vault_notes ORDER BY updated_at DESC');
        return NextResponse.json({ rows: res.rows });
      }

      case 'delete_note': {
        const noteId = String(body.id || '').trim();
        if (!noteId) {
          return NextResponse.json({ error: 'Missing note id' }, { status: 400 });
        }
        await client.execute({
          sql: 'DELETE FROM encrypted_vault_notes WHERE id = ?',
          args: [noteId]
        });
        return NextResponse.json({ ok: true, id: noteId });
      }

      case 'upsert_books': {
        const items = Array.isArray(body.items) ? body.items : [];
        let count = 0;
        for (const item of items) {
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
              String(item.id),
              String(item.format || 'epub'),
              String(item.ciphertext),
              String(item.iv),
              String(item.salt),
              Number(item.version) || 1,
              Number(item.updatedAt) || Date.now()
            ]
          });
          count++;
        }
        return NextResponse.json({ ok: true, count });
      }

      case 'list_books': {
        const res = await client.execute('SELECT * FROM encrypted_books ORDER BY updated_at DESC');
        return NextResponse.json({ rows: res.rows });
      }

      case 'get_book_chunks_meta': {
        const bookId = String(body.bookId || '');
        const res = await client.execute({
          sql: 'SELECT chunk_index, total_chunks, total_size, salt FROM encrypted_book_chunks WHERE book_id = ?',
          args: [bookId]
        });
        const rows = res.rows.map(r => ({
          chunk_index: Number(r.chunk_index),
          total_chunks: Number(r.total_chunks),
          total_size: Number(r.total_size),
          salt: toBase64(r.salt)
        }));
        return NextResponse.json({ rows });
      }

      case 'delete_book_chunks': {
        const bookId = String(body.bookId || '');
        await client.execute({
          sql: 'DELETE FROM encrypted_book_chunks WHERE book_id = ?',
          args: [bookId]
        });
        return NextResponse.json({ ok: true });
      }

      case 'upsert_book_chunk': {
        await client.execute({
          sql: `
            INSERT INTO encrypted_book_chunks
              (book_id, chunk_index, total_chunks, mime_type, total_size, ciphertext, iv, salt, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(book_id, chunk_index) DO UPDATE SET
              total_chunks = excluded.total_chunks,
              mime_type = excluded.mime_type,
              total_size = excluded.total_size,
              ciphertext = excluded.ciphertext,
              iv = excluded.iv,
              salt = excluded.salt,
              updated_at = excluded.updated_at
          `,
          args: [
            String(body.bookId),
            Number(body.chunkIndex),
            Number(body.totalChunks),
            String(body.mimeType || 'application/octet-stream'),
            Number(body.totalSize),
            fromBase64(String(body.ciphertext)),
            fromBase64(String(body.iv)),
            fromBase64(String(body.salt)),
            Date.now()
          ]
        });
        return NextResponse.json({ ok: true });
      }

      case 'get_book_chunk_summary': {
        const bookId = String(body.bookId || '');
        const res = await client.execute({
          sql: 'SELECT COUNT(*) AS cnt, MAX(total_chunks) AS total, MAX(mime_type) AS mime FROM encrypted_book_chunks WHERE book_id = ?',
          args: [bookId]
        });
        const row = res.rows[0];
        return NextResponse.json({
          cnt: Number(row?.cnt || 0),
          total: Number(row?.total || 0),
          mime: (row?.mime as string) || 'application/octet-stream'
        });
      }

      case 'get_book_chunk': {
        const bookId = String(body.bookId || '');
        const chunkIndex = Number(body.chunkIndex);
        const res = await client.execute({
          sql: 'SELECT ciphertext, iv, salt FROM encrypted_book_chunks WHERE book_id = ? AND chunk_index = ?',
          args: [bookId, chunkIndex]
        });
        if (res.rows.length === 0) {
          return NextResponse.json({ found: false }, { status: 404 });
        }
        const row = res.rows[0];
        return NextResponse.json({
          found: true,
          ciphertext: toBase64(row.ciphertext),
          iv: toBase64(row.iv),
          salt: toBase64(row.salt)
        });
      }

      case 'list_synced_book_ids': {
        const res = await client.execute(
          'SELECT book_id, COUNT(*) AS cnt, MAX(total_chunks) AS total FROM encrypted_book_chunks GROUP BY book_id'
        );
        const ids: string[] = [];
        for (const row of res.rows) {
          if (Number(row.cnt) >= Number(row.total) && Number(row.total) > 0) {
            ids.push(String(row.book_id));
          }
        }
        return NextResponse.json({ ids });
      }

      case 'upsert_habits': {
        const items = Array.isArray(body.items) ? body.items : [];
        let count = 0;
        for (const item of items) {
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
              String(item.id),
              String(item.date),
              String(item.ciphertext),
              String(item.iv),
              String(item.salt),
              Number(item.version) || 1,
              Date.now()
            ]
          });
          count++;
        }
        return NextResponse.json({ ok: true, count });
      }

      case 'list_habits': {
        const res = await client.execute('SELECT * FROM encrypted_habit_logs ORDER BY date DESC');
        return NextResponse.json({ rows: res.rows });
      }

      case 'upsert_highlights': {
        const items = Array.isArray(body.items) ? body.items : [];
        let count = 0;
        for (const item of items) {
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
              String(item.id),
              String(item.bookId || ''),
              String(item.ciphertext),
              String(item.iv),
              String(item.salt),
              Number(item.version) || 1,
              Number(item.createdAt) || Date.now()
            ]
          });
          count++;
        }
        return NextResponse.json({ ok: true, count });
      }

      case 'list_highlights': {
        const res = await client.execute('SELECT * FROM encrypted_highlights ORDER BY created_at DESC');
        return NextResponse.json({ rows: res.rows });
      }

      case 'upsert_writing_state': {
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
            String(body.ciphertext),
            String(body.iv),
            String(body.salt),
            Number(body.version) || 1,
            Date.now()
          ]
        });
        return NextResponse.json({ ok: true });
      }

      case 'get_writing_state': {
        const res = await client.execute({
          sql: 'SELECT * FROM encrypted_writing_state WHERE id = ?',
          args: ['atelier_primary_state']
        });
        if (res.rows.length === 0) return NextResponse.json({ found: false });
        return NextResponse.json({ found: true, row: res.rows[0] });
      }

      case 'upsert_sync_session': {
        const now = Date.now();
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
            String(body.code).toUpperCase().trim(),
            String(body.ciphertext),
            String(body.iv),
            String(body.salt),
            now,
            now + 15 * 60 * 1000
          ]
        });
        return NextResponse.json({ ok: true });
      }

      case 'get_sync_session': {
        const code = String(body.code || '').toUpperCase().trim();
        const res = await client.execute({
          sql: 'SELECT * FROM device_sync_sessions WHERE code = ? AND expires_at > ?',
          args: [code, Date.now()]
        });
        if (res.rows.length === 0) return NextResponse.json({ found: false });
        return NextResponse.json({ found: true, row: res.rows[0] });
      }

      default:
        return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
    }
  } catch (err: any) {
    console.error('/api/vault-sync error:', err);
    return NextResponse.json(
      { error: err?.message || 'Vault sync server error' },
      { status: 500 }
    );
  }
}
