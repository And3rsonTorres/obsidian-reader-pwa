import JSZip from 'jszip';

export interface ComicPage {
  pageNumber: number;
  fileName: string;
  blobUrl: string;
}

export interface ComicBook {
  title: string;
  totalPages: number;
  pages: ComicPage[];
}

const MAX_COMIC_ENTRIES = 1500;
const MAX_COMIC_UNCOMPRESSED_BYTES = 250 * 1024 * 1024; // 250 MB safety cap against ZIP bombs

export async function parseCbz(buffer: ArrayBuffer, title: string): Promise<ComicBook> {
  const zip = await JSZip.loadAsync(buffer);
  const imageExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif'];

  const imageEntries: { name: string; file: JSZip.JSZipObject }[] = [];
  let totalEntries = 0;

  zip.forEach((relativePath, file) => {
    totalEntries++;
    if (totalEntries > MAX_COMIC_ENTRIES) return;
    // Block path traversal entries and macOS metadata folders
    if (relativePath.includes('..') || relativePath.startsWith('/')) return;
    if (!file.dir && !relativePath.startsWith('__MACOSX/')) {
      const lower = relativePath.toLowerCase();
      if (imageExtensions.some((ext) => lower.endsWith(ext))) {
        imageEntries.push({ name: relativePath, file });
      }
    }
  });

  if (totalEntries > MAX_COMIC_ENTRIES) {
    throw new Error(`Archive exceeds maximum safe entry limit (${MAX_COMIC_ENTRIES} files).`);
  }

  // Natural alphabetical sorting so page 2 comes before page 10
  imageEntries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

  const pages: ComicPage[] = [];
  let cumulativeBytes = 0;

  for (let i = 0; i < imageEntries.length; i++) {
    const entry = imageEntries[i];
    const blob = await entry.file.async('blob');
    cumulativeBytes += blob.size;
    if (cumulativeBytes > MAX_COMIC_UNCOMPRESSED_BYTES) {
      pages.forEach((p) => URL.revokeObjectURL(p.blobUrl));
      throw new Error('Archive exceeds maximum safe uncompressed size (250 MB).');
    }
    const blobUrl = URL.createObjectURL(blob);
    pages.push({
      pageNumber: i + 1,
      fileName: entry.name,
      blobUrl,
    });
  }

  return {
    title,
    totalPages: pages.length,
    pages,
  };
}
