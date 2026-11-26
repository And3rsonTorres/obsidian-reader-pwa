import { WorkspaceSettings } from '@/types/workspace';
import { WritingEntry, WritingProfile } from '@/types/writing';
import {
  deleteNote as dbDeleteNote,
  saveWritingEntries as dbSaveWritingEntries,
} from '@/lib/storage/idb';
import {
  getTursoClient,
  deleteNoteFromTurso,
  syncWritingStateToTurso,
} from '@/lib/turso/tursoClient';

/**
 * Deletes a Vault note locally in IndexedDB and best-effort removes it from Turso cloud
 * so deleted notes never resurrect on the next cloud pull.
 */
export async function deleteNoteEverywhere(
  noteId: string,
  settings: WorkspaceSettings
): Promise<void> {
  await dbDeleteNote(noteId);
  if (settings.tursoUrl && settings.tursoAuthToken) {
    try {
      await deleteNoteFromTurso(getTursoClient(settings.tursoUrl, settings.tursoAuthToken), noteId);
    } catch {}
  }
}

/**
 * Deletes a Solis writing entry from IndexedDB, removes its linked Vault note (if any),
 * and best-effort pushes the updated writing archive to Turso cloud.
 */
export async function deleteWritingEntryEverywhere(params: {
  entryId: string;
  entries: WritingEntry[];
  profile: WritingProfile;
  settings: WorkspaceSettings;
}): Promise<{ nextEntries: WritingEntry[]; deletedNoteId?: string }> {
  const target = params.entries.find((e) => e.id === params.entryId);
  const nextEntries = params.entries.filter((e) => e.id !== params.entryId);
  await dbSaveWritingEntries(nextEntries);

  if (target?.noteId) {
    await deleteNoteEverywhere(target.noteId, params.settings);
  }

  const { tursoUrl, tursoAuthToken, encryptionPassphrase } = params.settings;
  if (tursoUrl && tursoAuthToken && encryptionPassphrase) {
    try {
      await syncWritingStateToTurso(
        getTursoClient(tursoUrl, tursoAuthToken),
        { entries: nextEntries, profile: params.profile },
        encryptionPassphrase
      );
    } catch {}
  }

  return { nextEntries, deletedNoteId: target?.noteId };
}
