import { WorkspaceSettings } from '@/types/workspace';
import { encodeDirectSyncCode } from '@/lib/turso/tursoClient';

export const IS_WRITER_APP = process.env.NEXT_PUBLIC_APP_MODE === 'writer';

export const READER_APP_URL =
  (process.env.NEXT_PUBLIC_READER_APP_URL || 'https://lunaris-reader.vercel.app').replace(/\/+$/, '');

export const WRITER_APP_URL =
  (process.env.NEXT_PUBLIC_WRITER_APP_URL || 'https://solis-writer.vercel.app').replace(/\/+$/, '');

export interface SolisReflectionPayload {
  bookId?: string;
  bookTitle: string;
  bookAuthor?: string;
  resumeSpot?: string;
  progressPct?: number;
  isFinished?: boolean;
  quoteText?: string;
  quoteLocation?: string;
  source?: 'home' | 'finish' | 'selection' | 'details' | 'reader' | 'highlight' | 'wisdom';
}

export interface CrossAppLinkOptions {
  view?: string;
  noteId?: string;
  tab?: string;
  booksCount?: number;
  notesCount?: number;
  reflection?: SolisReflectionPayload;
}

const REFLECT_PREFIX = 'SOLREF1_';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): Uint8Array {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encodes a book reflection handoff into a compact, URL-hash-safe token.
 * Passed strictly in the #hash fragment so private reading titles & quotes
 * never hit HTTP server logs and work instantaneously even without Turso sync.
 */
export function encodeReflectionPayload(payload: SolisReflectionPayload): string | null {
  const title = payload.bookTitle?.trim();
  if (!title) return null;
  const trimmed: SolisReflectionPayload = {
    bookId: payload.bookId,
    bookTitle: title.slice(0, 180),
    bookAuthor: payload.bookAuthor?.trim().slice(0, 120) || undefined,
    resumeSpot: payload.resumeSpot?.trim().slice(0, 90) || undefined,
    progressPct:
      typeof payload.progressPct === 'number' && Number.isFinite(payload.progressPct)
        ? Math.max(0, Math.min(100, Math.round(payload.progressPct)))
        : undefined,
    isFinished: payload.isFinished ? true : undefined,
    quoteText: payload.quoteText?.trim().replace(/\s+/g, ' ').slice(0, 900) || undefined,
    quoteLocation: payload.quoteLocation?.trim().slice(0, 60) || undefined,
    source: payload.source,
  };
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(trimmed));
    return `${REFLECT_PREFIX}${toBase64Url(bytes)}`;
  } catch {
    return null;
  }
}

export function decodeReflectionPayload(raw: string | null | undefined): SolisReflectionPayload | null {
  if (!raw || !raw.startsWith(REFLECT_PREFIX)) return null;
  try {
    const bytes = fromBase64Url(raw.slice(REFLECT_PREFIX.length));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<SolisReflectionPayload> | null;
    if (!parsed || typeof parsed.bookTitle !== 'string' || !parsed.bookTitle.trim()) return null;
    return {
      bookId: typeof parsed.bookId === 'string' ? parsed.bookId : undefined,
      bookTitle: parsed.bookTitle.trim().slice(0, 180),
      bookAuthor: typeof parsed.bookAuthor === 'string' ? parsed.bookAuthor.trim().slice(0, 120) : undefined,
      resumeSpot: typeof parsed.resumeSpot === 'string' ? parsed.resumeSpot.trim().slice(0, 90) : undefined,
      progressPct:
        typeof parsed.progressPct === 'number' && Number.isFinite(parsed.progressPct)
          ? Math.max(0, Math.min(100, Math.round(parsed.progressPct)))
          : undefined,
      isFinished: Boolean(parsed.isFinished),
      quoteText: typeof parsed.quoteText === 'string' ? parsed.quoteText.trim().slice(0, 900) : undefined,
      quoteLocation: typeof parsed.quoteLocation === 'string' ? parsed.quoteLocation.trim().slice(0, 60) : undefined,
      source: parsed.source,
    };
  } catch {
    return null;
  }
}

/**
 * Builds a deep-linked URL to the companion Reader or Writer Vercel app.
 * Uses the URL #hash fragment (never sent to HTTP servers or logs) to carry:
 *  - handoff=: short-lived (2-min) Base64URL BYOK Turso auto-pair token (when personal DB is configured)
 *  - reflect=: privacy-safe book/passage reflection payload for Solis
 */
export function buildCrossAppUrl(
  target: 'reader' | 'writer',
  settings: WorkspaceSettings,
  options: CrossAppLinkOptions = {}
): string {
  // When testing locally on localhost / 127.0.0.1, stay on local routes (/ vs /writer) so swaps work locally too
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const baseUrl = isLocalHost
    ? `${window.location.origin}${target === 'writer' ? '/writer' : ''}`
    : target === 'writer'
    ? WRITER_APP_URL
    : READER_APP_URL;

  const query = new URLSearchParams();
  if (options.view) query.set('view', options.view);
  if (options.noteId) query.set('noteId', options.noteId);
  if (options.tab) query.set('tab', options.tab);

  const queryStr = query.toString();
  const baseWithPath = isLocalHost && target === 'writer' ? baseUrl : `${baseUrl}/`;
  let url = `${baseWithPath}${queryStr ? `?${queryStr}` : ''}`;

  const hashParams = new URLSearchParams();

  const tursoUrl = settings.tursoUrl?.trim() || '';
  const tursoToken = settings.tursoAuthToken?.trim() || '';
  const passphrase = settings.encryptionPassphrase?.trim() || '';

  if (
    tursoUrl &&
    tursoUrl !== 'managed://obsidian-cloud' &&
    tursoToken &&
    passphrase
  ) {
    const token = encodeDirectSyncCode({
      version: 1,
      tursoUrl,
      tursoAuthToken: tursoToken,
      encryptionPassphrase: passphrase,
      createdAt: Date.now(),
      expiresAt: Date.now() + 2 * 60 * 1000, // Tight 2-minute TTL for cross-app swaps
      librarySummary: {
        booksCount: options.booksCount || 0,
        notesCount: options.notesCount || 0,
        flashcardsCount: 0,
      },
    });
    if (token) {
      hashParams.set('handoff', token);
    }
  }

  if (options.reflection) {
    const encodedReflect = encodeReflectionPayload(options.reflection);
    if (encodedReflect) {
      hashParams.set('reflect', encodedReflect);
    }
  }

  const hashStr = hashParams.toString();
  if (hashStr) {
    url += `#${hashStr}`;
  }

  return url;
}

/**
 * Smart companion-app swap:
 * - On mobile viewports or installed standalone PWAs: navigates in the same tab for a seamless app-swap feel.
 * - On desktop browsers: opens in a new tab so you can keep Lunaris and Solis side-by-side.
 */
export function navigateToCompanionApp(url: string): void {
  if (typeof window === 'undefined') return;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  const isCompactViewport = window.matchMedia?.('(max-width: 767px)').matches;

  if (isStandalone || isCompactViewport) {
    window.location.assign(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
