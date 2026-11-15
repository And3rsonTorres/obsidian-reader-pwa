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

export async function parseCbz(buffer: ArrayBuffer, title: string): Promise<ComicBook> {
  const zip = await JSZip.loadAsync(buffer);
  const imageExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif'];
  
  const imageEntries: { name: string; file: JSZip.JSZipObject }[] = [];

  zip.forEach((relativePath, file) => {
    if (!file.dir && !relativePath.startsWith('__MACOSX/')) {
      const lower = relativePath.toLowerCase();
      if (imageExtensions.some(ext => lower.endsWith(ext))) {
        imageEntries.push({ name: relativePath, file });
      }
    }
  });

  // Natural alphabetical sorting so page 2 comes before page 10
  imageEntries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

  const pages: ComicPage[] = [];

  for (let i = 0; i < imageEntries.length; i++) {
    const entry = imageEntries[i];
    const blob = await entry.file.async('blob');
    const blobUrl = URL.createObjectURL(blob);
    pages.push({
      pageNumber: i + 1,
      fileName: entry.name,
      blobUrl
    });
  }

  return {
    title,
    totalPages: pages.length,
    pages
  };
}
