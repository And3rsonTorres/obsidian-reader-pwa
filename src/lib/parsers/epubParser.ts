import JSZip from 'jszip';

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

export async function parseEpub(buffer: ArrayBuffer): Promise<ParsedEpub> {
  const zip = await JSZip.loadAsync(buffer);

  // 1. Locate container.xml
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

  // 2. Metadata
  const title = opfDoc.querySelector('title')?.textContent || 'Untitled Book';
  const author = opfDoc.querySelector('creator')?.textContent || 'Unknown Author';

  // 3. Manifest items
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

  // Check <meta name="cover" content="..."> in metadata
  const metaCoverNode = opfDoc.querySelector('metadata > meta[name="cover"]');
  const metaCoverId = metaCoverNode?.getAttribute('content');
  if (metaCoverId && manifestItems[metaCoverId]) {
    coverId = metaCoverId;
  }

  // Extract cover image as persistent Base64 Data URL (never expires on reload)
  let coverBlobUrl: string | undefined;
  if (coverId && manifestItems[coverId]) {
    const coverFullPath = opfDir + manifestItems[coverId].href;
    const coverZipFile = zip.file(coverFullPath) || zip.file(manifestItems[coverId].href);
    if (coverZipFile) {
      const base64 = await coverZipFile.async('base64');
      const mediaType = manifestItems[coverId].mediaType || 'image/jpeg';
      coverBlobUrl = `data:${mediaType};base64,${base64}`;
    }
  }

  // Fallback: search zip files directly for any cover image
  if (!coverBlobUrl) {
    const matchingFiles = zip.file(/(?:cover|titlepage)\.(jpe?g|png|webp)$/i);
    if (matchingFiles && matchingFiles.length > 0) {
      const coverZipFile = matchingFiles[0];
      const base64 = await coverZipFile.async('base64');
      const ext = coverZipFile.name.split('.').pop()?.toLowerCase();
      const mediaType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      coverBlobUrl = `data:${mediaType};base64,${base64}`;
    }
  }

  // 4. Spine items in reading order
  const spineItemRefs = opfDoc.querySelectorAll('spine > itemref');
  const chapters: EpubChapter[] = [];

  // Cache images and assets into object URLs for inlining
  const assetBlobMap: Record<string, string> = {};
  for (const [id, item] of Object.entries(manifestItems)) {
    if (item.mediaType.startsWith('image/')) {
      const fullPath = opfDir + item.href;
      const file = zip.file(fullPath) || zip.file(item.href);
      if (file) {
        const blob = await file.async('blob');
        const url = URL.createObjectURL(blob);
        assetBlobMap[item.href] = url;
        // Also map relative path from chapter directory
        const fileName = item.href.split('/').pop();
        if (fileName) {
          assetBlobMap[fileName] = url;
        }
      }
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

    // Rewrite image sources to blob URLs
    for (const [assetHref, blobUrl] of Object.entries(assetBlobMap)) {
      const regex = new RegExp(`src=["'][^"']*${assetHref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`, 'g');
      htmlText = htmlText.replace(regex, `src="${blobUrl}"`);
    }

    // Parse title from chapter HTML
    const chapterDoc = parser.parseFromString(htmlText, 'text/html');
    const chapterTitle = 
      chapterDoc.querySelector('h1, h2, h3, title')?.textContent?.trim() || 
      `Chapter ${order + 1}`;

    // Extract body content
    const bodyContent = chapterDoc.body?.innerHTML || htmlText;

    chapters.push({
      id: idref,
      title: chapterTitle,
      href,
      htmlContent: bodyContent,
      order: order++
    });
  }

  // 5. Build TOC from chapters or NCX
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
