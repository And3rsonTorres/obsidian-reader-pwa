import { Book } from '@/types/book';

export interface SeriesExtractionResult {
  isSeries: boolean;
  cleanTitle: string;
  seriesTitle?: string;
  episodeNumber?: number;
  seasonNumber?: number;
}

/**
 * Heuristically parses book/audio/comic title to detect if it is part of a multi-episode series.
 * Supports patterns like:
 * - "My Series - S01E03 - Episode Title"
 * - "Podcast Name - Episode 4" / "Ep. 12" / "Ep 05"
 * - "Audiobook - Part 1" / "Pt. 2" / "Part 3 of 5"
 * - "Light Novel - Volume 3" / "Vol. 4" / "Vol 02"
 * - "Manga - Ch 12" / "Chapter 5"
 * - "Book Title #04"
 */
export function extractSeriesInfo(rawTitle: string): SeriesExtractionResult {
  if (!rawTitle) {
    return { isSeries: false, cleanTitle: rawTitle };
  }

  const clean = rawTitle.trim();

  // Pattern 1: Season & Episode (e.g. S01E04, S1E4, Season 1 Episode 4)
  const sPattern = /(?:(?:s|season)\s*(\d+)[\s._-]*)?(?:e|ep|episode)\s*(\d+)/i;
  const sMatch = clean.match(sPattern);
  if (sMatch) {
    const season = sMatch[1] ? parseInt(sMatch[1], 10) : 1;
    const episode = parseInt(sMatch[2], 10);
    // Split series title from episode title
    const parts = clean.split(sMatch[0]);
    const seriesTitle = (parts[0] || '').replace(/[-_.: ]+$/, '').trim() || 'Series';
    const epName = (parts[1] || '').replace(/^[-_.: ]+/, '').trim();
    return {
      isSeries: true,
      cleanTitle: epName ? `${seriesTitle}: Episode ${episode} - ${epName}` : `${seriesTitle}: Episode ${episode}`,
      seriesTitle,
      episodeNumber: episode,
      seasonNumber: season
    };
  }

  // Pattern 2: Part / Pt (e.g. Part 1, Pt. 2, Part 3 of 6)
  const partPattern = /(?:part|pt\.?)\s*(\d+)(?:\s*(?:of|\/)\s*(\d+))?/i;
  const partMatch = clean.match(partPattern);
  if (partMatch) {
    const episode = parseInt(partMatch[1], 10);
    const parts = clean.split(partMatch[0]);
    const seriesTitle = (parts[0] || '').replace(/[-_.: ]+$/, '').trim() || 'Series';
    const subName = (parts[1] || '').replace(/^[-_.: ]+/, '').trim();
    return {
      isSeries: true,
      cleanTitle: subName ? `${seriesTitle}: Part ${episode} - ${subName}` : `${seriesTitle}: Part ${episode}`,
      seriesTitle,
      episodeNumber: episode,
      seasonNumber: 1
    };
  }

  // Pattern 3: Volume / Vol (e.g. Volume 2, Vol. 03)
  const volPattern = /(?:volume|vol\.?)\s*(\d+)/i;
  const volMatch = clean.match(volPattern);
  if (volMatch) {
    const volNum = parseInt(volMatch[1], 10);
    const parts = clean.split(volMatch[0]);
    const seriesTitle = (parts[0] || '').replace(/[-_.: ]+$/, '').trim() || 'Series';
    const subName = (parts[1] || '').replace(/^[-_.: ]+/, '').trim();
    return {
      isSeries: true,
      cleanTitle: subName ? `${seriesTitle}: Vol ${volNum} - ${subName}` : `${seriesTitle}: Vol ${volNum}`,
      seriesTitle,
      episodeNumber: volNum,
      seasonNumber: 1
    };
  }

  // Pattern 4: Book N or #N (e.g. Book 3, #05)
  const numPattern = /(?:book\s*(\d+)|#\s*(\d+))/i;
  const numMatch = clean.match(numPattern);
  if (numMatch) {
    const num = parseInt(numMatch[1] || numMatch[2], 10);
    const parts = clean.split(numMatch[0]);
    const seriesTitle = (parts[0] || '').replace(/[-_.: ]+$/, '').trim() || 'Series';
    const subName = (parts[1] || '').replace(/^[-_.: ]+/, '').trim();
    return {
      isSeries: true,
      cleanTitle: subName ? `${seriesTitle}: Book ${num} - ${subName}` : `${seriesTitle}: Book ${num}`,
      seriesTitle,
      episodeNumber: num,
      seasonNumber: 1
    };
  }

  return { isSeries: false, cleanTitle: clean };
}

/**
 * Connects multiple books into linked series chains.
 * Finds all books sharing the same seriesTitle (case-insensitive normalized),
 * sorts them by seasonNumber and episodeNumber, and populates:
 * - seriesId
 * - totalEpisodes
 * - prevEpisodeId
 * - nextEpisodeId
 */
export function connectSeriesEpisodes(books: Book[]): Book[] {
  // 1. Group by normalized seriesTitle
  const seriesGroups = new Map<string, Book[]>();

  for (const book of books) {
    let sTitle = book.seriesTitle?.trim();
    if (!sTitle) {
      // Try heuristic extraction from title
      const extracted = extractSeriesInfo(book.title);
      if (extracted.isSeries && extracted.seriesTitle) {
        sTitle = extracted.seriesTitle;
        book.seriesTitle = extracted.seriesTitle;
        book.episodeNumber = book.episodeNumber ?? extracted.episodeNumber;
        book.seasonNumber = book.seasonNumber ?? extracted.seasonNumber;
      }
    }

    if (sTitle) {
      const normKey = sTitle.toLowerCase().replace(/[^a-z0-9]/g, '');
      const existing = seriesGroups.get(normKey) || [];
      existing.push(book);
      seriesGroups.set(normKey, existing);
    }
  }

  // 2. Link each series group
  seriesGroups.forEach((group, normKey) => {
    if (group.length > 1) {
      // Sort episodes in ascending order
      group.sort((a, b) => {
        const seasonA = a.seasonNumber || 1;
        const seasonB = b.seasonNumber || 1;
        if (seasonA !== seasonB) return seasonA - seasonB;
        return (a.episodeNumber || 0) - (b.episodeNumber || 0);
      });

      const seriesId = `series-${normKey}`;
      const totalEpisodes = group.length;

      for (let i = 0; i < group.length; i++) {
        const current = group[i];
        current.seriesId = seriesId;
        current.totalEpisodes = totalEpisodes;
        current.prevEpisodeId = i > 0 ? group[i - 1].id : undefined;
        current.nextEpisodeId = i < group.length - 1 ? group[i + 1].id : undefined;
      }
    }
  });

  return [...books];
}
