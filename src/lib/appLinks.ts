import { WorkspaceSettings } from '@/types/workspace';
import { encodeDirectSyncCode } from '@/lib/turso/tursoClient';

export const IS_WRITER_APP = process.env.NEXT_PUBLIC_APP_MODE === 'writer';

export const READER_APP_URL =
  (process.env.NEXT_PUBLIC_READER_APP_URL || 'https://obsidian-reader-pwa.vercel.app').replace(/\/+$/, '');

export const WRITER_APP_URL =
  (process.env.NEXT_PUBLIC_WRITER_APP_URL || 'https://obsidian-writer-pwa.vercel.app').replace(/\/+$/, '');

export interface CrossAppLinkOptions {
  view?: string;
  noteId?: string;
  tab?: string;
  booksCount?: number;
  notesCount?: number;
}

/**
 * Builds a deep-linked URL to the companion Reader or Writer Vercel app.
 * When zero-knowledge Turso E2EE is active, attaches an encrypted-safe #handoff=
 * hash fragment (never sent to HTTP servers or logs) so the companion app
 * auto-pairs, scrubs the hash immediately, and syncs the shared Turso vault in 1 tap.
 */
export function buildCrossAppUrl(
  target: 'reader' | 'writer',
  settings: WorkspaceSettings,
  options: CrossAppLinkOptions = {}
): string {
  const baseUrl = target === 'writer' ? WRITER_APP_URL : READER_APP_URL;
  const query = new URLSearchParams();
  if (options.view) query.set('view', options.view);
  if (options.noteId) query.set('noteId', options.noteId);
  if (options.tab) query.set('tab', options.tab);

  const queryStr = query.toString();
  let url = `${baseUrl}/${queryStr ? `?${queryStr}` : ''}`;

  if (
    settings.tursoUrl?.trim() &&
    settings.tursoAuthToken?.trim() &&
    settings.encryptionPassphrase?.trim()
  ) {
    const token = encodeDirectSyncCode({
      version: 1,
      tursoUrl: settings.tursoUrl.trim(),
      tursoAuthToken: settings.tursoAuthToken.trim(),
      encryptionPassphrase: settings.encryptionPassphrase.trim(),
      createdAt: Date.now(),
      expiresAt: Date.now() + 15 * 60 * 1000,
      librarySummary: {
        booksCount: options.booksCount || 0,
        notesCount: options.notesCount || 0,
        flashcardsCount: 0
      }
    });
    if (token) {
      url += `#handoff=${token}`;
    }
  }

  return url;
}
