import type { Book } from '@/types/book';

export interface SeriesExtractionResult {
  isSeries: boolean;
  cleanTitle: string;
  seriesTitle?: string;
  episodeNumber?: number;
  seasonNumber?: number;
  totalPartsHint?: number;
}

function stripExtension(raw: string): string {
  return raw
    .replace(/\.(epub|pdf|mp3|m4b|m4a|aac|ogg|oga|opus|wav|flac|cbz|cbr|fb2|txt|md)$/i, '')
    .trim();
}

function cleanSegment(s: string): string {
  return s
    .replace(/[._]+/g, ' ')
    .replace(/^[\s\-–—:|,.;/\\()\[\]]+/, '')
    .replace(/[\s\-–—:|,.;/\\()\[\]]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isLikelyYear(num: number): boolean {
  return num >= 1900 && num <= 2099;
}

/**
 * Heuristically parses book/audiobook/comic filename or title to detect multi-part series info.
 * Handles:
 * - "Series - S01E03 - Episode Title", "Podcast Ep. 12" (with strict word boundaries!)
 * - "Disc 1 - Track 03", "CD2 - 04"
 * - "Audiobook - Part 1", "Pt. 2", "Part 3 of 5", "Parte 2 de 8"
 * - "Book - Chapter 04", "Ch. 12", "Capítulo 3", "Cap 05", "Track 02", "Section 4"
 * - "Light Novel - Volume 3", "Vol. 02", "Book 3", "#04"
 * - "Audiobook (1 of 12)", "Title [03]", "Title (02/10)"
 * - Leading track numbers: "01 - Atomic Habits", "02. Introduction"
 * - Trailing part numbers: "Dune 01", "Dune_02", "Power of Now - 03"
 */
export function extractSeriesInfo(rawInput: string): SeriesExtractionResult {
  if (!rawInput) {
    return { isSeries: false, cleanTitle: rawInput };
  }

  const stripped = stripExtension(rawInput);
  const clean = stripped.replace(/_/g, ' ').replace(/\s{2,}/g, ' ').trim();

  // Pattern 1: Season & Episode (STRICT word boundary so "The 7 Habits" never matches "e 7")
  const sePattern = /\b(?:(?:s|season)\s*(\d+)[\s._-]*)?(?:ep\.?|episode)\s*(\d+)\b|\bs(\d+)[\s._-]*e(\d+)\b/i;
  const seMatch = clean.match(sePattern);
  if (seMatch) {
    const season = seMatch[1] ? parseInt(seMatch[1], 10) : seMatch[3] ? parseInt(seMatch[3], 10) : 1;
    const episode = parseInt(seMatch[2] || seMatch[4], 10);
    const idx = seMatch.index ?? 0;
    const before = cleanSegment(clean.slice(0, idx));
    const after = cleanSegment(clean.slice(idx + seMatch[0].length));
    const seriesTitle = before || after || 'Series';
    const epLabel = after && before ? `${seriesTitle} — Ep ${episode}: ${after}` : `${seriesTitle} — Ep ${episode}`;
    return {
      isSeries: true,
      cleanTitle: epLabel,
      seriesTitle,
      episodeNumber: episode,
      seasonNumber: season
    };
  }

  // Pattern 2: Disc / CD + Track (e.g., "Dune - Disc 1 Track 04", "Book CD2 - 03")
  const discTrackPattern = /\b(?:disc|disk|cd)[\s._-]*(\d+)[\s._\-:,]*(?:track|trk|part|pt\.?|ch\.?)?[\s._-]*(\d+)\b/i;
  const discMatch = clean.match(discTrackPattern);
  if (discMatch) {
    const disc = parseInt(discMatch[1], 10);
    const track = parseInt(discMatch[2], 10);
    const idx = discMatch.index ?? 0;
    const before = cleanSegment(clean.slice(0, idx));
    const after = cleanSegment(clean.slice(idx + discMatch[0].length));
    const seriesTitle = before || after || 'Audiobook';
    return {
      isSeries: true,
      cleanTitle: after && before ? `${seriesTitle} — Disc ${disc} Track ${track}: ${after}` : `${seriesTitle} — Disc ${disc} Track ${track}`,
      seriesTitle,
      seasonNumber: disc,
      episodeNumber: track
    };
  }

  // Pattern 3: Part / Pt / Parte / Chapter / Ch / Capítulo / Cap / Track / Section / File / Pista / Disc-only
  const partPattern = /\b(part|pt\.?|parte|chapter|ch\.?|cap[ií]tulo|cap\.?|track|trk\.?|section|secci[oó]n|pista|disc|disk|cd|audio|file)[\s._#-]*(\d+)(?:\s*(?:of|de|\/)\s*(\d+))?\b/i;
  const partMatch = clean.match(partPattern);
  if (partMatch) {
    const keyword = partMatch[1].toLowerCase();
    const episode = parseInt(partMatch[2], 10);
    const totalPartsHint = partMatch[3] ? parseInt(partMatch[3], 10) : undefined;
    const idx = partMatch.index ?? 0;
    const before = cleanSegment(clean.slice(0, idx));
    const after = cleanSegment(clean.slice(idx + partMatch[0].length));
    const labelWord = keyword.startsWith('ch') || keyword.startsWith('cap')
      ? 'Ch'
      : keyword.startsWith('tr') || keyword.startsWith('pista')
      ? 'Track'
      : keyword.startsWith('cd') || keyword.startsWith('dis')
      ? 'Disc'
      : 'Part';
    const seriesTitle = before || (after && !/^\d+$/.test(after) ? after : undefined);
    if (seriesTitle) {
      return {
        isSeries: true,
        cleanTitle: before && after ? `${seriesTitle} — ${labelWord} ${episode}: ${after}` : `${seriesTitle} — ${labelWord} ${episode}`,
        seriesTitle,
        episodeNumber: episode,
        seasonNumber: 1,
        totalPartsHint
      };
    }
    return {
      isSeries: true,
      cleanTitle: `${labelWord} ${episode}`,
      seriesTitle: undefined,
      episodeNumber: episode,
      seasonNumber: 1,
      totalPartsHint
    };
  }

  // Pattern 4: Volume / Vol / Tomo
  const volPattern = /\b(?:volume|vol\.?|tomo)[\s._#-]*(\d+)\b/i;
  const volMatch = clean.match(volPattern);
  if (volMatch) {
    const volNum = parseInt(volMatch[1], 10);
    const idx = volMatch.index ?? 0;
    const before = cleanSegment(clean.slice(0, idx));
    const after = cleanSegment(clean.slice(idx + volMatch[0].length));
    const seriesTitle = before || after || 'Series';
    return {
      isSeries: true,
      cleanTitle: before && after ? `${seriesTitle} — Vol ${volNum}: ${after}` : `${seriesTitle} — Vol ${volNum}`,
      seriesTitle,
      episodeNumber: volNum,
      seasonNumber: 1
    };
  }

  // Pattern 5: Book N or #N
  const bookNumPattern = /\bbook\s*(\d+)\b|#\s*(\d+)\b/i;
  const bookNumMatch = clean.match(bookNumPattern);
  if (bookNumMatch) {
    const num = parseInt(bookNumMatch[1] || bookNumMatch[2], 10);
    const idx = bookNumMatch.index ?? 0;
    const before = cleanSegment(clean.slice(0, idx));
    const after = cleanSegment(clean.slice(idx + bookNumMatch[0].length));
    const seriesTitle = before || after || 'Series';
    return {
      isSeries: true,
      cleanTitle: before && after ? `${seriesTitle} — Book ${num}: ${after}` : `${seriesTitle} — Book ${num}`,
      seriesTitle,
      episodeNumber: num,
      seasonNumber: 1
    };
  }

  // Pattern 6: Explicit "X of Y" / "(X/Y)" / "[03]"
  const ofTotalPattern = /(?:\(|\[|\s|^)(\d{1,3})\s*(?:of|de|\/)\s*(\d{1,3})(?:\)|\]|\s|$)/i;
  const ofMatch = clean.match(ofTotalPattern);
  if (ofMatch) {
    const num = parseInt(ofMatch[1], 10);
    const total = parseInt(ofMatch[2], 10);
    if (total > 1 && num >= 1 && num <= total) {
      const idx = ofMatch.index ?? 0;
      const before = cleanSegment(clean.slice(0, idx));
      const after = cleanSegment(clean.slice(idx + ofMatch[0].length));
      const seriesTitle = before || after;
      if (seriesTitle) {
        return {
          isSeries: true,
          cleanTitle: `${seriesTitle} — Part ${num}`,
          seriesTitle,
          episodeNumber: num,
          seasonNumber: 1,
          totalPartsHint: total
        };
      }
    }
  }

  // Pattern 7: Leading track number with separator ("01 - Atomic Habits", "02. Chapter Two", "03 Atomic Habits")
  const leadingNumPattern = /^(\d{1,3})\s*(?:[-–—.:)\]]+|\s+)(.+)$/;
  const leadMatch = clean.match(leadingNumPattern);
  if (leadMatch) {
    const num = parseInt(leadMatch[1], 10);
    const rest = cleanSegment(leadMatch[2]);
    // Only treat as leading track number if zero-padded (01) or followed by explicit delimiter (-, ., ))
    const hasDelimiter = /^(\d{1,3})\s*[-–—.:)\]]/.test(clean);
    const isZeroPadded = leadMatch[1].length >= 2 && leadMatch[1].startsWith('0');
    if (rest && !isLikelyYear(num) && (hasDelimiter || isZeroPadded)) {
      // Check if "01 - Book Name - Chapter Name" has a shared prefix
      const subParts = rest.split(/\s+[-–—]\s+/);
      const seriesTitle = subParts.length >= 2 ? cleanSegment(subParts[0]) : rest;
      return {
        isSeries: true,
        cleanTitle: `${rest} (Part ${num})`,
        seriesTitle,
        episodeNumber: num,
        seasonNumber: 1
      };
    }
  }

  // Pattern 8: Trailing part number ("Dune 01", "Power of Now - 02", "Atomic Habits (2)", "Book [03]")
  const trailingNumPattern = /^(.+?)(?:\s*[-–—]\s*|\s*[\(\[]\s*|\s+)(\d{1,3})[\)\]]?$/;
  const trailMatch = clean.match(trailingNumPattern);
  if (trailMatch) {
    const base = cleanSegment(trailMatch[1]);
    const num = parseInt(trailMatch[2], 10);
    if (base && base.length >= 2 && !isLikelyYear(num) && num >= 0 && num <= 500) {
      return {
        isSeries: true,
        cleanTitle: `${base} — Part ${num}`,
        seriesTitle: base,
        episodeNumber: num,
        seasonNumber: 1
      };
    }
  }

  return { isSeries: false, cleanTitle: cleanSegment(clean) || stripped };
}

/**
 * Finds the longest clean common prefix across a batch of filenames (for multi-part audiobook uploads).
 */
export function detectBatchSeriesName(fileNames: string[], albumHint?: string): string {
  if (albumHint && albumHint.trim().length >= 2) {
    return albumHint.trim();
  }
  if (fileNames.length === 0) return 'Audiobook Series';

  // First try series titles extracted individually
  const extractedCounts = new Map<string, { display: string; count: number }>();
  for (const name of fileNames) {
    const info = extractSeriesInfo(name);
    if (info.seriesTitle) {
      const key = normalizeSeriesKey(info.seriesTitle);
      if (key.length >= 2) {
        const prev = extractedCounts.get(key);
        extractedCounts.set(key, {
          display: prev?.display || info.seriesTitle,
          count: (prev?.count || 0) + 1
        });
      }
    }
  }

  let bestExtracted: { display: string; count: number } | null = null;
  extractedCounts.forEach(entry => {
    if (!bestExtracted || entry.count > bestExtracted.count) {
      bestExtracted = entry;
    }
  });
  if (bestExtracted && (bestExtracted as { display: string; count: number }).count >= Math.ceil(fileNames.length / 2)) {
    return (bestExtracted as { display: string; count: number }).display;
  }

  // Second: Longest common prefix of stripped names
  const cleaned = fileNames.map(f => stripExtension(f).replace(/[_]+/g, ' ').trim());
  let prefix = cleaned[0] || '';
  for (let i = 1; i < cleaned.length; i++) {
    let j = 0;
    while (j < prefix.length && j < cleaned[i].length && prefix[j].toLowerCase() === cleaned[i][j].toLowerCase()) {
      j++;
    }
    prefix = prefix.slice(0, j);
  }
  // Remove trailing partial digits or separators from common prefix
  prefix = cleanSegment(
    prefix
      .replace(/\b(?:part|pt|parte|chapter|ch|cap|cap[ií]tulo|track|disc|cd|ep|episode|vol|volume)\s*$/i, '')
      .replace(/\d+$/, '')
  );

  if (prefix.length >= 3) {
    return prefix;
  }

  return cleanSegment(cleaned[0].replace(/^\d+\s*[-–—.:]?\s*/, '')) || 'Audiobook Series';
}

export function normalizeSeriesKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9\u00C0-\u024F]/g, '');
}

/**
 * Pure natural-order comparator for filenames / part titles so Part 2 comes before Part 10.
 */
export function compareNatural(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Connects multiple books into linked series chains cleanly (immutable clone, clears stale links).
 * Finds all books sharing the same seriesTitle (case-insensitive normalized),
 * sorts them by seasonNumber -> episodeNumber -> natural title order, and populates:
 * - seriesId, seriesTitle, episodeNumber, totalEpisodes, prevEpisodeId, nextEpisodeId
 */
export function connectSeriesEpisodes(books: Book[]): Book[] {
  const cloned = books.map(b => ({
    ...b,
    prevEpisodeId: undefined as string | undefined,
    nextEpisodeId: undefined as string | undefined,
    totalEpisodes: undefined as number | undefined
  }));

  const seriesGroups = new Map<string, Book[]>();

  for (const book of cloned) {
    let sTitle = book.seriesTitle?.trim();

    // Try heuristic extraction from originalFileName first (retains part numbers), then title
    if (!sTitle) {
      const sourceStr = book.originalFileName || book.title;
      const extracted = extractSeriesInfo(sourceStr);
      if (extracted.isSeries && extracted.seriesTitle) {
        sTitle = extracted.seriesTitle;
        book.seriesTitle = extracted.seriesTitle;
        book.episodeNumber = book.episodeNumber ?? extracted.episodeNumber;
        book.seasonNumber = book.seasonNumber ?? extracted.seasonNumber;
      }
    }

    if (sTitle) {
      const normKey = normalizeSeriesKey(sTitle);
      if (normKey) {
        const existing = seriesGroups.get(normKey) || [];
        existing.push(book);
        seriesGroups.set(normKey, existing);
      }
    }
  }

  seriesGroups.forEach((group, normKey) => {
    if (group.length > 1) {
      group.sort((a, b) => {
        const seasonA = a.seasonNumber || 1;
        const seasonB = b.seasonNumber || 1;
        if (seasonA !== seasonB) return seasonA - seasonB;
        const epA = a.episodeNumber ?? Number.MAX_SAFE_INTEGER;
        const epB = b.episodeNumber ?? Number.MAX_SAFE_INTEGER;
        if (epA !== epB) return epA - epB;
        return compareNatural(a.originalFileName || a.title, b.originalFileName || b.title);
      });

      const seriesId = `series-${normKey}`;
      const totalEpisodes = group.length;
      // Pick the richest cover & author across the group so all parts share consistent artwork
      const sharedCover = group.find(b => b.coverUrl && !b.coverUrl.startsWith('blob:'))?.coverUrl;
      const sharedAuthor = group.find(
        b => b.author && !['Unknown Author', 'Audiobook', 'Document', 'Comic Artist'].includes(b.author)
      )?.author;

      for (let i = 0; i < group.length; i++) {
        const current = group[i];
        current.seriesId = seriesId;
        current.totalEpisodes = totalEpisodes;
        if (current.episodeNumber === undefined) {
          current.episodeNumber = i + 1;
        }
        current.prevEpisodeId = i > 0 ? group[i - 1].id : undefined;
        current.nextEpisodeId = i < group.length - 1 ? group[i + 1].id : undefined;
        if (!current.coverUrl && sharedCover) {
          current.coverUrl = sharedCover;
        }
        if (sharedAuthor && (!current.author || current.author === 'Audiobook' || current.author === 'Unknown Author')) {
          current.author = sharedAuthor;
        }
      }
    } else if (group.length === 1) {
      const only = group[0];
      only.seriesId = only.seriesTitle ? `series-${normKey}` : undefined;
      only.totalEpisodes = 1;
    }
  });

  return cloned;
}
