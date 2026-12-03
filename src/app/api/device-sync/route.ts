import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'node:fs';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  enforceFetchMetadata,
  getClientIp,
} from '@/lib/security/apiGuard';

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
const SESSION_TTL_MS = 10 * 60 * 1000; // 10 min TTL
const CODE_PATTERN = /^[A-Z0-9-]{8,32}$/;

// Ephemeral zero-knowledge relay store (in-memory + /tmp only — Pure BYOK: no server DB credentials)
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
    await fs.writeFile(SESSION_FILE, JSON.stringify(obj), { encoding: 'utf-8', mode: 0o600 });
  } catch {
    // Read-only filesystem fallback: in-memory map still works
  }
}

export async function POST(request: NextRequest) {
  const blocked = enforceFetchMetadata(request);
  if (blocked) return blocked;

  const ip = getClientIp(request);
  const limit = checkRateLimit('device-sync-post', ip, 15, 15 * 60 * 1000);
  if (!limit.allowed) {
    const res = NextResponse.json(
      { error: 'Too many pairing requests. Please try again shortly.' },
      { status: 429 }
    );
    res.headers.set('Retry-After', String(limit.retryAfterSec));
    return applyApiSecurityHeaders(res);
  }

  try {
    const body = await request.json();
    const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const ciphertext = typeof body?.ciphertext === 'string' ? body.ciphertext : '';
    const iv = typeof body?.iv === 'string' ? body.iv : '';
    const salt = typeof body?.salt === 'string' ? body.salt : '';

    if (!CODE_PATTERN.test(code) || !ciphertext || !iv || !salt) {
      return applyApiSecurityHeaders(
        NextResponse.json(
          { error: 'Invalid encrypted sync session payload (code must be 8–32 alphanumeric characters).' },
          { status: 400 }
        )
      );
    }

    if (ciphertext.length > 32_000 || iv.length > 64 || salt.length > 64) {
      return applyApiSecurityHeaders(
        NextResponse.json({ error: 'Sync session payload exceeds allowed size limits.' }, { status: 413 })
      );
    }

    await hydrateFromDisk();
    const now = Date.now();

    // Prevent overwriting an active unexpired session owned by another client
    const existing = memoryStore.get(code);
    if (existing && existing.expiresAt > now) {
      return applyApiSecurityHeaders(
        NextResponse.json(
          { error: 'Pairing code collision — please generate a fresh pairing code.' },
          { status: 409 }
        )
      );
    }

    if (memoryStore.size >= MAX_SESSIONS) {
      const oldestKey = memoryStore.keys().next().value;
      if (oldestKey) memoryStore.delete(oldestKey);
    }

    const session: StoredEncryptedSession = {
      code,
      ciphertext,
      iv,
      salt,
      version: Number(body?.version) || 2,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };

    memoryStore.set(code, session);
    await persistToDisk();

    return applyApiSecurityHeaders(
      NextResponse.json({
        ok: true,
        code,
        expiresAt: session.expiresAt,
        storage: 'ephemeral-relay',
      })
    );
  } catch (err) {
    console.error('/api/device-sync POST error:', err);
    return applyApiSecurityHeaders(
      NextResponse.json({ error: 'Failed to store encrypted sync session.' }, { status: 500 })
    );
  }
}

export async function GET(request: NextRequest) {
  const blocked = enforceFetchMetadata(request);
  if (blocked) return blocked;

  const ip = getClientIp(request);
  const limit = checkRateLimit('device-sync-get', ip, 20, 15 * 60 * 1000);
  if (!limit.allowed) {
    const res = NextResponse.json(
      { error: 'Too many pairing lookup attempts. Please try again shortly.' },
      { status: 429 }
    );
    res.headers.set('Retry-After', String(limit.retryAfterSec));
    return applyApiSecurityHeaders(res);
  }

  try {
    const { searchParams } = new URL(request.url);
    const code = (searchParams.get('code') || '').trim().toUpperCase();

    if (!CODE_PATTERN.test(code)) {
      return applyApiSecurityHeaders(
        NextResponse.json({ error: 'Invalid sync code format.' }, { status: 400 })
      );
    }

    const now = Date.now();
    await hydrateFromDisk();

    const session = memoryStore.get(code);
    if (!session || session.expiresAt <= now) {
      if (session) {
        memoryStore.delete(code);
        await persistToDisk();
      }
      return applyApiSecurityHeaders(
        NextResponse.json({ found: false, error: 'Sync code not found or expired.' }, { status: 404 })
      );
    }

    // Burn-after-read: delete immediately upon retrieval so each pairing code is strictly single-use
    memoryStore.delete(code);
    await persistToDisk();

    return applyApiSecurityHeaders(
      NextResponse.json({
        found: true,
        session: {
          ciphertext: session.ciphertext,
          iv: session.iv,
          salt: session.salt,
          version: session.version,
          expiresAt: session.expiresAt,
        },
      })
    );
  } catch (err) {
    console.error('/api/device-sync GET error:', err);
    return applyApiSecurityHeaders(
      NextResponse.json({ error: 'Failed to read encrypted sync session.' }, { status: 500 })
    );
  }
}
