import {
  RssEpisodeItem,
  RssEpisodeProgressRecord,
  RssFeedKind,
  RssFeedSubscription,
  RssSyncState,
  RssTranscriptCue,
  RssTranscriptLink,
} from '@/types/rss';

export const DEFAULT_EPISODES_PER_FEED_CAP = 50;

/**
 * Deterministic short hash (FNV-1a 64-bit style using two 32-bit lanes) for stable feed/episode IDs
 * across devices so Turso sync matches the same episode everywhere.
 */
export function stableRssHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h2 << 6) + (h2 >> 2));
  }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

export function buildFeedId(feedUrl: string): string {
  return `rssf_${stableRssHash(feedUrl.trim().toLowerCase())}`;
}

export function buildEpisodeId(feedId: string, guidOrTitle: string): string {
  return `rsse_${stableRssHash(`${feedId}::${guidOrTitle.trim()}`)}`;
}

export function decodeXmlEntities(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;|&rsquo;|&lsquo;/gi, "'")
    .replace(/&rdquo;|&ldquo;/gi, '"')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&hellip;/gi, '…');
}

export function stripHtmlToText(html: string): string {
  if (!html) return '';
  return decodeXmlEntities(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|li|br|h[1-6]|blockquote|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function escapeHtmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeSafeHref(rawHref: string): string | null {
  const cleaned = decodeXmlEntities(rawHref).trim();
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Strictly sanitizes RSS show notes HTML to a safe allowlist of formatting tags and HTTPS/HTTP links.
 * Strips scripts, styles, iframes, images, inline event handlers, and javascript: URLs.
 */
export function sanitizeShowNotesHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  const unwrapped = rawHtml.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const withoutDangerousBlocks = unwrapped
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const ALLOWED_TAGS = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'ul', 'ol', 'li', 'blockquote', 'a', 'code']);

  return withoutDangerousBlocks
    .replace(/<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)([^>]*)>/g, (_, slash: string, rawTag: string, attrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) {
        if (tag === 'div' || tag === 'section' || /^h[1-6]$/.test(tag)) {
          return slash ? '</p>' : '<p>';
        }
        return '';
      }
      if (tag === 'br') return '<br />';
      if (slash) return `</${tag}>`;
      if (tag === 'a') {
        const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
        const rawHref = hrefMatch ? (hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '') : '';
        const safeHref = sanitizeSafeHref(rawHref);
        if (!safeHref) return '<span>';
        return `<a href="${escapeHtmlAttr(safeHref)}" target="_blank" rel="noopener noreferrer">`;
      }
      return `<${tag}>`;
    })
    .trim();
}

export function parseItunesDuration(raw?: string): number | undefined {
  if (!raw) return undefined;
  const cleaned = decodeXmlEntities(raw).trim();
  if (!cleaned) return undefined;
  if (/^\d+(\.\d+)?$/.test(cleaned)) {
    const secs = Math.round(Number(cleaned));
    return secs > 0 ? secs : undefined;
  }
  const parts = cleaned.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
  if (parts.length === 3) {
    return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  if (parts.length === 2) {
    return Math.round(parts[0] * 60 + parts[1]);
  }
  return undefined;
}

function extractTagContent(block: string, tagNames: string[]): string | undefined {
  for (const tag of tagNames) {
    const escaped = tag.replace(':', '\\:');
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
    const match = block.match(re);
    if (match && match[1] !== undefined) {
      return match[1].trim();
    }
  }
  return undefined;
}

function extractTagAttr(block: string, tagName: string, attrName: string): string | undefined {
  const escapedTag = tagName.replace(':', '\\:');
  const tagRe = new RegExp(`<${escapedTag}\\b([^>]*)/?>`, 'ig');
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(block)) !== null) {
    const attrs = m[1] || '';
    const attrRe = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
    const am = attrs.match(attrRe);
    if (am) {
      const value = decodeXmlEntities(am[1] ?? am[2] ?? '').trim();
      if (value) return value;
    }
  }
  return undefined;
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const out: Record<string, string> = {};
  const attrRe = /([a-zA-Z0-9:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(rawAttrs)) !== null) {
    out[m[1].toLowerCase()] = decodeXmlEntities(m[2] ?? m[3] ?? '').trim();
  }
  return out;
}

function resolveOptionalHttpsUrl(raw: string | undefined, baseUrl: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = decodeXmlEntities(raw).trim();
  if (!trimmed) return undefined;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol === 'https:' || resolved.protocol === 'http:') {
      return resolved.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export interface ParsedFeedResult {
  feed: Omit<RssFeedSubscription, 'autoRefresh' | 'lastSeenEpisodeAt' | 'createdAt' | 'updatedAt'>;
  episodes: RssEpisodeItem[];
}

/**
 * Parses an RSS 2.0 (with iTunes, Media RSS, Podcasting 2.0 extensions) or Atom 1.0 feed
 * into normalized Lunaris/Solis subscription and episode objects.
 */
export function parseRssOrAtomFeed(xml: string, feedUrl: string, maxItems = DEFAULT_EPISODES_PER_FEED_CAP): ParsedFeedResult {
  const trimmed = xml.trim();
  const isAtom = /<feed[\s>]/i.test(trimmed) && !/<rss[\s>]/i.test(trimmed);
  const feedId = buildFeedId(feedUrl);
  const now = Date.now();

  if (isAtom) {
    const firstEntryIdx = trimmed.search(/<entry[\s>]/i);
    const headerBlock = firstEntryIdx >= 0 ? trimmed.slice(0, firstEntryIdx) : trimmed;

    const title = stripHtmlToText(extractTagContent(headerBlock, ['title']) || '') || new URL(feedUrl).hostname;
    const description = stripHtmlToText(extractTagContent(headerBlock, ['subtitle', 'tagline']) || '');
    const author = stripHtmlToText(extractTagContent(headerBlock, ['name', 'author']) || '');
    const imageUrl = resolveOptionalHttpsUrl(
      extractTagContent(headerBlock, ['icon', 'logo']) || extractTagAttr(headerBlock, 'itunes:image', 'href'),
      feedUrl
    );

    let siteUrl: string | undefined;
    const linkRe = /<link\b([^>]*)\/?>/gi;
    let lm: RegExpExecArray | null;
    while ((lm = linkRe.exec(headerBlock)) !== null) {
      const attrs = parseAttributes(lm[1]);
      if (!attrs.rel || attrs.rel === 'alternate') {
        siteUrl = resolveOptionalHttpsUrl(attrs.href, feedUrl);
        if (siteUrl) break;
      }
    }

    const episodes: RssEpisodeItem[] = [];
    const entryRe = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
    let em: RegExpExecArray | null;
    while ((em = entryRe.exec(trimmed)) !== null && episodes.length < maxItems) {
      const entry = em[1];
      const epTitle = stripHtmlToText(extractTagContent(entry, ['title']) || '') || 'Untitled Post';
      const guid = decodeXmlEntities(extractTagContent(entry, ['id']) || '') || epTitle;
      const dateRaw = decodeXmlEntities(extractTagContent(entry, ['published', 'updated']) || '');
      const pubDateMs = dateRaw ? Date.parse(dateRaw) || now : now;
      const rawBody = extractTagContent(entry, ['content', 'summary']) || '';
      const epAuthor = stripHtmlToText(extractTagContent(entry, ['name']) || '') || author || undefined;

      let epLink: string | undefined;
      let audioUrl: string | undefined;
      let audioType: string | undefined;
      let audioLengthBytes: number | undefined;

      const entryLinkRe = /<link\b([^>]*)\/?>/gi;
      let elm: RegExpExecArray | null;
      while ((elm = entryLinkRe.exec(entry)) !== null) {
        const attrs = parseAttributes(elm[1]);
        if (attrs.rel === 'enclosure' && attrs.href && (!attrs.type || attrs.type.startsWith('audio/'))) {
          audioUrl = resolveOptionalHttpsUrl(attrs.href, feedUrl);
          audioType = attrs.type || 'audio/mpeg';
          const len = Number(attrs.length);
          if (Number.isFinite(len) && len > 0) audioLengthBytes = len;
        } else if ((!attrs.rel || attrs.rel === 'alternate') && attrs.href && !epLink) {
          epLink = resolveOptionalHttpsUrl(attrs.href, feedUrl);
        }
      }

      episodes.push({
        id: buildEpisodeId(feedId, guid),
        feedId,
        guid,
        title: epTitle,
        link: epLink,
        pubDateMs,
        author: epAuthor,
        audioUrl,
        audioType,
        audioLengthBytes,
        imageUrl,
        summaryText: stripHtmlToText(rawBody).slice(0, 12_000),
        showNotesHtml: rawBody ? sanitizeShowNotesHtml(rawBody) : undefined,
        updatedAt: now,
      });
    }

    const audioCount = episodes.filter((e) => Boolean(e.audioUrl)).length;
    const kind: RssFeedKind =
      audioCount === 0 ? 'article' : audioCount === episodes.length ? 'podcast' : 'mixed';

    return {
      feed: {
        id: feedId,
        feedUrl,
        siteUrl,
        title,
        description: description || undefined,
        author: author || undefined,
        imageUrl,
        kind,
        lastFetchedAt: now,
      },
      episodes: episodes.sort((a, b) => b.pubDateMs - a.pubDateMs),
    };
  }

  // RSS 2.0 / iTunes / Podcasting 2.0
  const channelMatch = trimmed.match(/<channel\b[^>]*>([\s\S]*?)<\/channel>/i);
  const channelContent = channelMatch ? channelMatch[1] : trimmed;
  const firstItemIdx = channelContent.search(/<item[\s>]/i);
  const headerBlock = firstItemIdx >= 0 ? channelContent.slice(0, firstItemIdx) : channelContent;

  const title = stripHtmlToText(extractTagContent(headerBlock, ['title']) || '') || new URL(feedUrl).hostname;
  const description = stripHtmlToText(
    extractTagContent(headerBlock, ['description', 'itunes:summary', 'itunes:subtitle']) || ''
  );
  const author = stripHtmlToText(
    extractTagContent(headerBlock, ['itunes:author', 'managingEditor', 'dc:creator', 'author']) || ''
  );
  const siteUrl = resolveOptionalHttpsUrl(extractTagContent(headerBlock, ['link']), feedUrl);

  const imageBlock = extractTagContent(headerBlock, ['image']);
  const imageUrl = resolveOptionalHttpsUrl(
    extractTagAttr(headerBlock, 'itunes:image', 'href') ||
      (imageBlock ? extractTagContent(imageBlock, ['url']) : undefined),
    feedUrl
  );

  const episodes: RssEpisodeItem[] = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let im: RegExpExecArray | null;
  while ((im = itemRe.exec(channelContent)) !== null && episodes.length < maxItems) {
    const item = im[1];
    const epTitle =
      stripHtmlToText(extractTagContent(item, ['itunes:title', 'title']) || '') || 'Untitled Episode';
    const guid = decodeXmlEntities(extractTagContent(item, ['guid', 'omny:clipId']) || '') || epTitle;
    const epLink = resolveOptionalHttpsUrl(extractTagContent(item, ['link']), feedUrl);
    const dateRaw = decodeXmlEntities(extractTagContent(item, ['pubDate', 'dc:date']) || '');
    const pubDateMs = dateRaw ? Date.parse(dateRaw) || now : now;
    const epAuthor =
      stripHtmlToText(extractTagContent(item, ['itunes:author', 'dc:creator', 'author']) || '') ||
      author ||
      undefined;
    const durationSec = parseItunesDuration(extractTagContent(item, ['itunes:duration']));
    const epImage =
      resolveOptionalHttpsUrl(extractTagAttr(item, 'itunes:image', 'href'), feedUrl) || imageUrl;

    // Audio enclosure (<enclosure> first, then <media:content type="audio/...">)
    let audioUrl: string | undefined;
    let audioType: string | undefined;
    let audioLengthBytes: number | undefined;

    const encRe = /<enclosure\b([^>]*)\/?>/gi;
    let encMatch: RegExpExecArray | null;
    while ((encMatch = encRe.exec(item)) !== null) {
      const attrs = parseAttributes(encMatch[1]);
      if (attrs.url && (!attrs.type || attrs.type.toLowerCase().startsWith('audio/'))) {
        audioUrl = resolveOptionalHttpsUrl(attrs.url, feedUrl);
        audioType = attrs.type || 'audio/mpeg';
        const len = Number(attrs.length);
        if (Number.isFinite(len) && len > 0) audioLengthBytes = len;
        break;
      }
    }

    if (!audioUrl) {
      const mediaRe = /<media:content\b([^>]*)\/?>/gi;
      let mm: RegExpExecArray | null;
      while ((mm = mediaRe.exec(item)) !== null) {
        const attrs = parseAttributes(mm[1]);
        if (attrs.url && attrs.type && attrs.type.toLowerCase().startsWith('audio/')) {
          audioUrl = resolveOptionalHttpsUrl(attrs.url, feedUrl);
          audioType = attrs.type;
          const len = Number(attrs.fileSize || attrs.length);
          if (Number.isFinite(len) && len > 0) audioLengthBytes = len;
          break;
        }
      }
    }

    // Podcasting 2.0 <podcast:transcript> links
    const transcriptLinks: RssTranscriptLink[] = [];
    const trRe = /<podcast:transcript\b([^>]*)\/?>/gi;
    let trm: RegExpExecArray | null;
    while ((trm = trRe.exec(item)) !== null) {
      const attrs = parseAttributes(trm[1]);
      const trUrl = resolveOptionalHttpsUrl(attrs.url, feedUrl);
      if (trUrl) {
        transcriptLinks.push({
          url: trUrl,
          type: attrs.type || 'text/vtt',
          language: attrs.language || undefined,
        });
      }
    }

    const rawBody =
      extractTagContent(item, ['content:encoded', 'description', 'itunes:summary', 'itunes:subtitle']) || '';

    episodes.push({
      id: buildEpisodeId(feedId, guid),
      feedId,
      guid,
      title: epTitle,
      link: epLink,
      pubDateMs,
      author: epAuthor,
      durationSec,
      audioUrl,
      audioType,
      audioLengthBytes,
      imageUrl: epImage,
      summaryText: stripHtmlToText(rawBody).slice(0, 12_000),
      showNotesHtml: rawBody ? sanitizeShowNotesHtml(rawBody) : undefined,
      transcriptLinks: transcriptLinks.length > 0 ? transcriptLinks : undefined,
      updatedAt: now,
    });
  }

  const audioCount = episodes.filter((e) => Boolean(e.audioUrl)).length;
  const kind: RssFeedKind =
    audioCount === 0 ? 'article' : audioCount === episodes.length ? 'podcast' : 'mixed';

  return {
    feed: {
      id: feedId,
      feedUrl,
      siteUrl,
      title,
      description: description || undefined,
      author: author || undefined,
      imageUrl,
      kind,
      lastFetchedAt: now,
    },
    episodes: episodes.sort((a, b) => b.pubDateMs - a.pubDateMs),
  };
}

/**
 * Discovers RSS / Atom feed URLs from an HTML page's <link rel="alternate"> tags.
 */
export function discoverFeedUrlsFromHtml(html: string, pageUrl: string): string[] {
  const discovered: string[] = [];
  const seen = new Set<string>();
  const linkRe = /<link\b([^>]*)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) !== null) {
    const attrs = parseAttributes(m[1]);
    const rel = (attrs.rel || '').toLowerCase();
    const type = (attrs.type || '').toLowerCase();
    if (
      rel.includes('alternate') &&
      (type.includes('rss+xml') || type.includes('atom+xml') || type === 'application/xml' || type === 'text/xml') &&
      attrs.href
    ) {
      const resolved = resolveOptionalHttpsUrl(attrs.href, pageUrl);
      if (resolved && resolved.startsWith('https://') && !seen.has(resolved)) {
        seen.add(resolved);
        discovered.push(resolved);
      }
    }
  }
  return discovered;
}

/**
 * Extracts clean readable article text from a web page HTML (used for excerpt-only blog RSS feeds).
 */
export function extractCleanArticleText(html: string): { title?: string; text: string } {
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripHtmlToText(titleMatch[1]).slice(0, 200) : undefined;

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<form[\s\S]*?<\/form>/gi, ' ');

  const articleMatch = cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const bodyMatch = cleaned.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);

  const primaryBlock = articleMatch?.[1] || mainMatch?.[1] || bodyMatch?.[1] || cleaned;
  const text = stripHtmlToText(primaryBlock).slice(0, 35_000);
  return { title, text };
}

function parseTimestampSec(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

/**
 * Parses WebVTT (.vtt), SubRip (.srt), or Podcasting 2.0 JSON transcript files into timestamped cues.
 */
export function parseTranscriptText(raw: string, mimeType = ''): RssTranscriptCue[] {
  const trimmed = raw.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return [];

  if (mimeType.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.segments) ? parsed.segments : [];
      const cues: RssTranscriptCue[] = [];
      for (const seg of list) {
        const text = String(seg?.body ?? seg?.text ?? '').trim();
        if (!text) continue;
        const startSec = Number(seg?.startTime ?? seg?.start ?? 0);
        const endSec = Number(seg?.endTime ?? seg?.end ?? startSec + 3);
        cues.push({
          startSec: Number.isFinite(startSec) ? startSec : 0,
          endSec: Number.isFinite(endSec) ? endSec : startSec + 3,
          text,
          speaker: typeof seg?.speaker === 'string' && seg.speaker.trim() ? seg.speaker.trim() : undefined,
        });
      }
      if (cues.length > 0) return cues;
    } catch {
      // Fall through to VTT/SRT parser
    }
  }

  const lines = trimmed.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const cues: RssTranscriptCue[] = [];
  const timeRe = /^(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)/;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    const tm = line.match(timeRe);
    if (!tm) {
      i += 1;
      continue;
    }
    const startSec = parseTimestampSec(tm[1]);
    const endSec = parseTimestampSec(tm[2]);
    i += 1;
    const textLines: string[] = [];
    while (i < lines.length && lines[i].trim() !== '') {
      textLines.push(lines[i].trim());
      i += 1;
    }
    const rawCueText = textLines.join(' ');
    const speakerMatch = rawCueText.match(/^<v\s+([^>]+)>([\s\S]*)$/i);
    const speaker = speakerMatch ? speakerMatch[1].trim() : undefined;
    const text = stripHtmlToText(speakerMatch ? speakerMatch[2] : rawCueText);
    if (text) {
      cues.push({ startSec, endSec: Math.max(endSec, startSec), text, speaker });
    }
  }

  return cues;
}

/**
 * Parses an OPML 1.0/2.0 subscription file into feed URLs + optional titles.
 */
export function parseOpml(xml: string): Array<{ feedUrl: string; title?: string }> {
  const results: Array<{ feedUrl: string; title?: string }> = [];
  const seen = new Set<string>();
  const outlineRe = /<outline\b([^>]*)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = outlineRe.exec(xml)) !== null) {
    const attrs = parseAttributes(m[1]);
    const rawUrl = attrs.xmlurl || attrs.url;
    if (!rawUrl) continue;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') continue;
      const normalized = parsed.toString();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      results.push({
        feedUrl: normalized,
        title: attrs.title || attrs.text || undefined,
      });
    } catch {
      continue;
    }
  }
  return results;
}

/**
 * Exports subscribed RSS feeds as a standards-compliant OPML 2.0 XML document.
 */
export function exportOpml(feeds: RssFeedSubscription[]): string {
  const escapeXml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const outlines = feeds
    .map((f) => {
      const htmlAttr = f.siteUrl ? ` htmlUrl="${escapeXml(f.siteUrl)}"` : '';
      return `      <outline type="rss" text="${escapeXml(f.title)}" title="${escapeXml(f.title)}" xmlUrl="${escapeXml(f.feedUrl)}"${htmlAttr} />`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>Lunaris &amp; Solis RSS Subscriptions</title>
    <dateCreated>${new Date().toUTCString()}</dateCreated>
  </head>
  <body>
    <outline text="Subscriptions" title="Subscriptions">
${outlines}
    </outline>
  </body>
</opml>
`;
}

/**
 * Merges incoming refreshed feed episodes with existing local episodes, preserving all user state
 * (playback progress, played/bookmarked flags, cached transcripts, AI takeaways, offline audio)
 * and enforcing the 50-episode cap without ever evicting played, bookmarked, or downloaded items.
 */
export function mergeAndPruneFeedEpisodes(
  existing: RssEpisodeItem[],
  incoming: RssEpisodeItem[],
  cap = DEFAULT_EPISODES_PER_FEED_CAP
): RssEpisodeItem[] {
  const byId = new Map<string, RssEpisodeItem>();
  for (const ep of existing) {
    byId.set(ep.id, ep);
  }

  for (const fresh of incoming) {
    const prev = byId.get(fresh.id);
    if (!prev) {
      byId.set(fresh.id, fresh);
    } else {
      byId.set(fresh.id, {
        ...fresh,
        extractedArticleText: prev.extractedArticleText || fresh.extractedArticleText,
        cachedTranscript: prev.cachedTranscript || fresh.cachedTranscript,
        aiTakeaways: prev.aiTakeaways || fresh.aiTakeaways,
        playbackPositionSec: prev.playbackPositionSec,
        played: prev.played,
        bookmarked: prev.bookmarked,
        hasOfflineAudio: prev.hasOfflineAudio,
        updatedAt: Math.max(prev.updatedAt || 0, fresh.updatedAt || 0),
      });
    }
  }

  const sorted = Array.from(byId.values()).sort((a, b) => b.pubDateMs - a.pubDateMs);
  if (sorted.length <= cap) return sorted;

  const isPinned = (ep: RssEpisodeItem) =>
    Boolean(
      ep.played ||
        ep.bookmarked ||
        ep.hasOfflineAudio ||
        ep.aiTakeaways ||
        (ep.playbackPositionSec && ep.playbackPositionSec > 5)
    );

  const kept: RssEpisodeItem[] = [];
  const keptIds = new Set<string>();

  for (const ep of sorted) {
    if (kept.length < cap) {
      kept.push(ep);
      keptIds.add(ep.id);
    } else if (isPinned(ep) && !keptIds.has(ep.id)) {
      kept.push(ep);
      keptIds.add(ep.id);
    }
  }

  return kept;
}

/**
 * Last-Write-Wins + deletion tombstone merge for encrypted Turso RSS sync state.
 */
export function mergeRssSyncState(
  local: RssSyncState,
  remote?: RssSyncState | null
): RssSyncState {
  const deletedFeedIds: Record<string, number> = {
    ...(local.deletedFeedIds || {}),
    ...(remote?.deletedFeedIds || {}),
  };

  const feedMap = new Map<string, RssFeedSubscription>();
  for (const f of [...(local.feeds || []), ...(remote?.feeds || [])]) {
    const deletedAt = deletedFeedIds[f.id] || 0;
    const feedTime = f.updatedAt || f.createdAt || 0;
    if (deletedAt > feedTime) continue;
    const prev = feedMap.get(f.id);
    if (!prev || feedTime >= (prev.updatedAt || prev.createdAt || 0)) {
      feedMap.set(f.id, f);
    }
  }

  const progress: Record<string, RssEpisodeProgressRecord> = { ...(local.progress || {}) };
  for (const [epId, remRec] of Object.entries(remote?.progress || {})) {
    const locRec = progress[epId];
    if (!locRec || (remRec.updatedAt || 0) >= (locRec.updatedAt || 0)) {
      progress[epId] = remRec;
    }
  }

  return {
    feeds: Array.from(feedMap.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),
    progress,
    deletedFeedIds,
  };
}
