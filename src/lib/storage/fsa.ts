import { VaultNote } from '@/types/vault';

export const isFsaSupported = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

export async function pickVaultDirectory(): Promise<FileSystemDirectoryHandle | null> {
  if (!isFsaSupported) return null;
  try {
    const handle = await (window as any).showDirectoryPicker({
      mode: 'readwrite',
      id: 'obsidian-vault-picker'
    });
    return handle;
  } catch (err: any) {
    if (err.name !== 'AbortError') {
      console.error('File System Access error:', err);
    }
    return null;
  }
}

export async function readMarkdownFilesFromDir(
  dirHandle: FileSystemDirectoryHandle,
  pathPrefix = ''
): Promise<VaultNote[]> {
  const notes: VaultNote[] = [];

  for await (const entry of (dirHandle as any).values()) {
    if (entry.kind === 'file' && entry.name.endsWith('.md')) {
      const file = await entry.getFile();
      const content = await file.text();
      const relativePath = pathPrefix ? `${pathPrefix}/${entry.name}` : entry.name;
      const title = entry.name.replace(/\.md$/, '');

      // Parse tags and wikilinks
      const tags = Array.from(content.matchAll(/#([a-zA-Z0-9_\-]+)/g)).map((m: any) => m[1]);
      const links = Array.from(content.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g)).map((m: any) => m[1].trim());

      notes.push({
        id: relativePath,
        title,
        path: relativePath,
        content,
        tags: Array.from(new Set(tags)),
        links: Array.from(new Set(links)),
        backlinks: [],
        createdAt: file.lastModified,
        updatedAt: file.lastModified
      });
    } else if (entry.kind === 'directory' && !entry.name.startsWith('.')) {
      // Recurse into subdirectories
      const subNotes = await readMarkdownFilesFromDir(entry, pathPrefix ? `${pathPrefix}/${entry.name}` : entry.name);
      notes.push(...subNotes);
    }
  }

  return notes;
}

export async function writeMarkdownFileToDir(
  dirHandle: FileSystemDirectoryHandle,
  relativePath: string,
  content: string
): Promise<boolean> {
  try {
    const parts = relativePath.split('/');
    let currentDir = dirHandle;

    // Navigate or create subfolders if needed
    for (let i = 0; i < parts.length - 1; i++) {
      currentDir = await (currentDir as any).getDirectoryHandle(parts[i], { create: true });
    }

    const fileName = parts[parts.length - 1];
    const fileHandle = await (currentDir as any).getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
    return true;
  } catch (err) {
    console.error('Error writing note to directory:', err);
    return false;
  }
}
