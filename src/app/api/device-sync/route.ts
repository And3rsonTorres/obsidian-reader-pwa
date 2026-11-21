import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'node:fs';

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

// Warm-instance in-memory store mirrored to /tmp for zero-knowledge 15-minute pairing relay
const memoryStore = new Map<string, StoredEncryptedSession>();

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
    // Read-only fallback: in-memory still works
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

    // Prune oldest if exceeding cap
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

    return NextResponse.json({ ok: true, code, expiresAt: session.expiresAt });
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

    await hydrateFromDisk();

    const session = memoryStore.get(code);
    if (!session || session.expiresAt <= Date.now()) {
      if (session) {
        memoryStore.delete(code);
        await persistToDisk();
      }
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
