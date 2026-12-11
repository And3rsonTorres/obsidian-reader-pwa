import type { WorkspaceSettings } from './workspace';

export interface SyncCodePayload {
  version: number;
  tursoUrl: string;
  tursoAuthToken: string;
  encryptionPassphrase: string;
  geminiApiKey?: string;
  theme?: WorkspaceSettings['theme'];
  createdAt: number;
  expiresAt: number;
  librarySummary?: {
    booksCount: number;
    notesCount: number;
    flashcardsCount: number;
  };
}

export interface DeviceSyncSessionRecord {
  code: string;
  encrypted_payload: string;
  iv: string;
  salt: string;
  created_at: number;
  expires_at: number;
}
