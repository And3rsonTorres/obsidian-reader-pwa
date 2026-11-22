import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'node:fs';
import { createClient, Client } from '@libsql/client/web';

interface StoredEncryptedSession {
  code: string;
  ciphertext: string;
  iv: string;
  salt: string;
  version: number;
  createdAt: number;
  expiresAt: number;
}

const SESSION_FILE = '/tmp/obsidian_device_sync_sessions.json';
const MAX_SESSIONS = 200;

// Warm-instance in-memory store mirrored to /tmp + Turso edge DB for cold-start-proof 15-min pairing relay
const memoryStore = new Map<string, StoredEncryptedSession>();
let cachedTursoClient: Client | null = null;
let tursoTableInitialized = false;

function getServerTursoClient(): Client | null {
  const url = (process.env.TURSO_DATABASE_URL || process.env.NEXT_PUBLIC_TURSO_DATABASE_URL || '').trim();
  const authToken = (process.env.TURSO_AUTH_TOKEN || process.env.NEXT_PUBLIC_TURSO_AUTH_TOKEN || '').trim();
  if (!url || !authToken) return null;
  if (!cachedTursoClient) {
    cachedTursoClient = createClient({ url, authToken });
  }
  return cachedTursoClient;
}

async function ensureRelayTable(client: Client) {
  if (tursoTableInitialized) return;
  await client.execute(`
    CREATE TABLE IF NOT EXISTS device_sync_sessions (
      code TEXT PRIMARY KEY,
      encrypted_payload TEXT NOT NULL,
      iv TEXT NOT NULL,
      salt TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    )
  `);
  tursoTableInitialized = true;
}

async function hydrateFromDisk() {
  try {
    const raw = await fs.readFile(SESSION_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, StoredEncryptedSession>;
    const now = Date.now();
    for (const [k, v] of Object.entries(parsed)) {
      if (v && v.expiresAt > now) {
        memoryStore.set(k, v);
      }
    }
  } catch {
    // First boot or no file yet
  }
}

async function persistToDisk() {
  const now = Date.now();
  const obj: Record<string, StoredEncryptedSession> = {};
  for (const [k, v] of memoryStore.entries()) {
    if (v.expiresAt > now) {
      obj[k] = v;
    } else {
      memoryStore.delete(k);
    }
  }
  try {
    await fs.writeFile(SESSION_FILE, JSON.stringify(obj), 'utf-8');
  } catch {
    // Read-only fallback: in-memory + Turso still work
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const ciphertext = typeof body?.ciphertext === 'string' ? body.ciphertext : '';
    const iv = typeof body?.iv === 'string' ? body.iv : '';
    const salt = typeof body?.salt === 'string' ? body.salt : '';

    if (!code || code.length < 4 || code.length > 24 || !ciphertext || !iv || !salt) {
      return NextResponse.json({ error: 'Invalid encrypted sync session payload' }, { status: 400 });
    }

    if (ciphertext.length > 32_000) {
      return NextResponse.json({ error: 'Sync session payload exceeds 32KB limit' }, { status: 413 });
    }

    await hydrateFromDisk();

    if (memoryStore.size >= MAX_SESSIONS) {
      const oldestKey = memoryStore.keys().next().value;
      if (oldestKey) memoryStore.delete(oldestKey);
    }

    const now = Date.now();
    const session: StoredEncryptedSession = {
      code,
      ciphertext,
      iv,
      salt,
      version: Number(body?.version) || 1,
      createdAt: now,
      expiresAt: now + 15 * 60 * 1000 // 15 min TTL
    };

    memoryStore.set(code, session);
    await persistToDisk();

    // Persist encrypted opaque ciphertext in Turso so 6-char codes survive serverless cold starts across regions
    let persistedInTurso = false;
    const turso = getServerTursoClient();
    if (turso) {
      try {
        await ensureRelayTable(turso);
        // Opportunistically clean expired sessions
        await turso.execute({
          sql: 'DELETE FROM device_sync_sessions WHERE expires_at <= ?',
          args: [now]
        });
        await turso.execute({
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
            session.code,
            session.ciphertext,
            session.iv,
            session.salt,
            session.createdAt,
            session.expiresAt
          ]
        });
        persistedInTurso = true;
      } catch (err) {
        console.warn('Relay Turso persistence fallback to memory/tmp:', err);
      }
    }

    return NextResponse.json({
      ok: true,
      code,
      expiresAt: session.expiresAt,
      storage: persistedInTurso ? 'turso-edge' : 'memory'
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to store sync session' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const code = (searchParams.get('code') || '').trim().toUpperCase();

    if (!code) {
      return NextResponse.json({ error: 'Missing sync code parameter' }, { status: 400 });
    }

    const now = Date.now();
    await hydrateFromDisk();

    // 1. Fast path: local warm instance cache
    let session = memoryStore.get(code);
    if (session && session.expiresAt <= now) {
      memoryStore.delete(code);
      await persistToDisk();
      session = undefined;
    }

    // 2. Cold-start-proof persistent path: Turso Edge DB
    if (!session) {
      const turso = getServerTursoClient();
      if (turso) {
        try {
          await ensureRelayTable(turso);
          const res = await turso.execute({
            sql: 'SELECT code, encrypted_payload, iv, salt, created_at, expires_at FROM device_sync_sessions WHERE code = ? AND expires_at > ?',
            args: [code, now]
          });
          if (res.rows.length > 0) {
            const row = res.rows[0];
            session = {
              code: String(row.code),
              ciphertext: String(row.encrypted_payload),
              iv: String(row.iv),
              salt: String(row.salt),
              version: 1,
              createdAt: Number(row.created_at),
              expiresAt: Number(row.expires_at)
            };
            memoryStore.set(code, session);
          }
        } catch (err) {
          console.warn('Relay Turso lookup error:', err);
        }
      }
    }

    if (!session) {
      return NextResponse.json({ found: false, error: 'Sync code not found or expired' }, { status: 404 });
    }

    return NextResponse.json({
      found: true,
      session: {
        ciphertext: session.ciphertext,
        iv: session.iv,
        salt: session.salt,
        version: session.version,
        expiresAt: session.expiresAt
      }
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to read sync session' }, { status: 500 });
  }
}
