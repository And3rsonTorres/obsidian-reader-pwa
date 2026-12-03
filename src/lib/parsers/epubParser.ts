import JSZip from 'jszip';
import { yieldToMain } from '@/lib/storage/idb';
import { sanitizeEpubHtmlDocument } from '@/lib/security/htmlSanitizer';

export interface EpubChapter {
  id: string;
  title: string;
  href: string;
  htmlContent: string;
  order: number;
}

export interface EpubTocItem {
  title: string;
  href: string;
  chapterIndex: number;
}

export interface ParsedEpub {
  title: string;
  author: string;
  coverBlobUrl?: string;
  chapters: EpubChapter[];
  toc: EpubTocItem[];
}

export interface EpubMetadataPeek {
  title: string;
  author: string;
  coverBlobUrl?: string;
  chapterCount: number;
}

const MAX_INLINE_COVER_BASE64_LEN = 320_000;

async function extractOpfContext(zip: JSZip) {
  const containerXmlFile = zip.file('META-INF/container.xml');
  if (!containerXmlFile) {
    throw new Error('Invalid EPUB: missing META-INF/container.xml');
  }
  const containerXmlText = await containerXmlFile.async('text');
  const parser = new DOMParser();
  const containerDoc = parser.parseFromString(containerXmlText, 'application/xml');
  const rootfile = containerDoc.querySelector('rootfile');
  const opfPath = rootfile?.getAttribute('full-path');

  if (!opfPath) {
    throw new Error('Invalid EPUB: cannot find OPF file path in container');
  }

  const opfDir = opfPath.includes('/') ? opfPath.substring(0, opfPath.lastIndexOf('/') + 1) : '';
  const opfFile = zip.file(opfPath);
  if (!opfFile) {
    throw new Error(`Invalid EPUB: missing OPF file at ${opfPath}`);
  }

  const opfText = await opfFile.async('text');
  const opfDoc = parser.parseFromString(opfText, 'application/xml');

  const title = opfDoc.querySelector('title')?.textContent?.trim() || 'Untitled Book';
  const author = opfDoc.querySelector('creator')?.textContent?.trim() || 'Unknown Author';

  const manifestItems: Record<string, { href: string; mediaType: string; properties?: string }> = {};
  const manifestNodes = opfDoc.querySelectorAll('manifest > item');
  let coverId: string | null = null;

  manifestNodes.forEach((node) => {
    const id = node.getAttribute('id');
    const href = node.getAttribute('href');
    const mediaType = node.getAttribute('media-type');
    const properties = node.getAttribute('properties');

    if (id && href && mediaType) {
      manifestItems[id] = { href, mediaType, properties: properties || undefined };
      if (properties?.includes('cover-image') || id.toLowerCase().includes('cover') || href.toLowerCase().includes('cover')) {
        coverId = id;
      }
    }
  });

  const metaCoverNode = opfDoc.querySelector('metadata > meta[name="cover"]');
  const metaCoverId = metaCoverNode?.getAttribute('content');
  if (metaCoverId && manifestItems[metaCoverId]) {
    coverId = metaCoverId;
  }

  let coverBlobUrl: string | undefined;
  if (coverId && manifestItems[coverId] && manifestItems[coverId].mediaType.startsWith('image/')) {
    const coverFullPath = opfDir + manifestItems[coverId].href;
    const coverZipFile = zip.file(coverFullPath) || zip.file(manifestItems[coverId].href);
    if (coverZipFile) {
      const base64 = await coverZipFile.async('base64');
      if (base64.length <= MAX_INLINE_COVER_BASE64_LEN) {
        const mediaType = manifestItems[coverId].mediaType || 'image/jpeg';
        coverBlobUrl = `data:${mediaType};base64,${base64}`;
      }
    }
  }

  if (!coverBlobUrl) {
    const matchingFiles = zip.file(/(?:cover|titlepage)\.(jpe?g|png|webp)$/i);
    if (matchingFiles && matchingFiles.length > 0) {
      const coverZipFile = matchingFiles[0];
      const base64 = await coverZipFile.async('base64');
      if (base64.length <= MAX_INLINE_COVER_BASE64_LEN) {
        const ext = coverZipFile.name.split('.').pop()?.toLowerCase();
        const mediaType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
        coverBlobUrl = `data:${mediaType};base64,${base64}`;
      }
    }
  }

  return { parser, opfDoc, opfDir, title, author, manifestItems, coverBlobUrl };
}

/**
 * Lightweight EPUB metadata & cover peek used during upload.
 * Skips decompressing chapters & embedded illustrations so imports never freeze.
 */
export async function peekEpubMetadata(source: Blob | ArrayBuffer): Promise<EpubMetadataPeek> {
  const zip = await JSZip.loadAsync(source);
  const { opfDoc, title, author, coverBlobUrl } = await extractOpfContext(zip);
  const spineCount = opfDoc.querySelectorAll('spine > itemref').length;
  return {
    title,
    author,
    coverBlobUrl,
    chapterCount: spineCount
  };
}

const MAX_EPUB_ENTRIES = 1500;
const MAX_EPUB_EXTRACTED_BYTES = 250 * 1024 * 1024; // 250 MB safety cap against ZIP bombs
const MAX_EPUB_CHAPTER_CHARS = 5_000_000;

/**
 * Full EPUB parser invoked only when opening the book to read.
 * Yields to the main thread every 50ms (break-up-long-tasks), bounds archive size against ZIP bombs,
 * uses single-pass image rewriting, and sanitizes chapter XHTML at parse time.
 */
export async function parseEpub(source: Blob | ArrayBuffer): Promise<ParsedEpub> {
  const zip = await JSZip.loadAsync(source);

  let entryCount = 0;
  zip.forEach(() => {
    entryCount++;
  });
  if (entryCount > MAX_EPUB_ENTRIES) {
    throw new Error(`EPUB archive exceeds maximum safe file limit (${MAX_EPUB_ENTRIES} entries).`);
  }

  const { parser, opfDoc, opfDir, title, author, manifestItems, coverBlobUrl } = await extractOpfContext(zip);

  const spineItemRefs = opfDoc.querySelectorAll('spine > itemref');
  const chapters: EpubChapter[] = [];

  // Cache images into object URLs with periodic yields and cumulative byte cap
  const assetBlobMap = new Map<string, string>();
  let cumulativeBytes = 0;
  let deadline = performance.now() + 50;

  for (const [, item] of Object.entries(manifestItems)) {
    if (item.mediaType.startsWith('image/') && !item.mediaType.includes('svg')) {
      const fullPath = opfDir + item.href;
      const file = zip.file(fullPath) || zip.file(item.href);
      if (file) {
        const blob = await file.async('blob');
        cumulativeBytes += blob.size;
        if (cumulativeBytes > MAX_EPUB_EXTRACTED_BYTES) {
          assetBlobMap.forEach((url) => URL.revokeObjectURL(url));
          throw new Error('EPUB archive exceeds maximum safe uncompressed size (250 MB).');
        }
        const url = URL.createObjectURL(blob);
        assetBlobMap.set(item.href, url);
        const fileName = item.href.split('/').pop();
        if (fileName) {
          assetBlobMap.set(fileName, url);
        }
      }
    }
    if (performance.now() >= deadline) {
      await yieldToMain();
      deadline = performance.now() + 50;
    }
  }

  let order = 0;
  for (let i = 0; i < spineItemRefs.length; i++) {
    const idref = spineItemRefs[i].getAttribute('idref');
    if (!idref || !manifestItems[idref]) continue;

    const href = manifestItems[idref].href;
    const fullPath = opfDir + href;
    const chapterFile = zip.file(fullPath) || zip.file(href);
    if (!chapterFile) continue;

    let htmlText = await chapterFile.async('text');
    cumulativeBytes += htmlText.length;
    if (htmlText.length > MAX_EPUB_CHAPTER_CHARS || cumulativeBytes > MAX_EPUB_EXTRACTED_BYTES) {
      assetBlobMap.forEach((url) => URL.revokeObjectURL(url));
      throw new Error('EPUB chapter exceeds safe size limit.');
    }

    // Single-pass O(n) image src rewriter instead of O(chapters * images) regex loops
    if (assetBlobMap.size > 0) {
      htmlText = htmlText.replace(/src=["']([^"']+)["']/gi, (match, rawSrc: string) => {
        const cleanSrc = rawSrc.split('#')[0].split('?')[0];
        const decoded = (() => {
          try { return decodeURIComponent(cleanSrc); } catch { return cleanSrc; }
        })();
        const direct = assetBlobMap.get(decoded) || assetBlobMap.get(decoded.replace(/^\.?\//, ''));
        if (direct) return `src="${direct}"`;
        const baseName = decoded.split('/').pop();
        if (baseName && assetBlobMap.has(baseName)) {
          return `src="${assetBlobMap.get(baseName)}"`;
        }
        return match;
      });
    }

    const chapterDoc = parser.parseFromString(htmlText, 'text/html');
    const chapterTitle =
      chapterDoc.querySelector('h1, h2, h3, title')?.textContent?.trim() ||
      `Chapter ${order + 1}`;

    // Parse-time defense-in-depth HTML sanitization (rendered via native Sanitizer API / DOMPurify)
    const bodyContent = sanitizeEpubHtmlDocument(chapterDoc.body?.innerHTML || htmlText);

    chapters.push({
      id: idref,
      title: chapterTitle,
      href,
      htmlContent: bodyContent,
      order: order++
    });

    if (performance.now() >= deadline) {
      await yieldToMain();
      deadline = performance.now() + 50;
    }
  }

  const toc: EpubTocItem[] = chapters.map((ch, idx) => ({
    title: ch.title,
    href: ch.href,
    chapterIndex: idx
  }));

  return {
    title,
    author,
    coverBlobUrl,
    chapters,
    toc
  };
}
