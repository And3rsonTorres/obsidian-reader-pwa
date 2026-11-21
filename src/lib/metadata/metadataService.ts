import { Book, BookFormat } from '@/types/book';
import { extractSeriesInfo, normalizeSeriesKey } from './seriesDetector';

export interface CandidateMetadata {
  title: string;
  author: string;
  coverUrl?: string;
  description?: string;
  publishedYear?: number;
  publisher?: string;
  isbn?: string;
  tags?: string[];
  seriesTitle?: string;
  episodeNumber?: number;
  seasonNumber?: number;
  source: 'openlibrary' | 'itunes' | 'embedded' | 'heuristic';
}

const FETCH_TIMEOUT_MS = 4000;
const metadataCache = new Map<string, CandidateMetadata[]>();

async function fetchJsonWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Extracts clean main title and subtitle for high-precision cover/metadata search.
 * Only used for querying external APIs — never overwrites part/episode info on the Book itself.
 */
export function extractSearchQueries(raw: string): { mainTitle: string; fullQuery: string } {
  if (!raw) return { mainTitle: '', fullQuery: '' };

  const strippedExt = raw
    .replace(/\.(epub|pdf|mp3|m4b|m4a|aac|ogg|oga|opus|wav|flac|cbz|cbr|fb2|txt|md)$/i, '')
    .trim();

  // Strip leading track numbers like "01 - "
  const withoutLeadingNum = strippedExt.replace(/^\d{1,3}\s*[-–—.:)\]]+\s*/, '');

  const mainPart = withoutLeadingNum.split(/[-–—:;—|]/)[0] || withoutLeadingNum;
  const mainTitle = mainPart
    .replace(/\s*\[.*?\]|\s*\(.*?\)/g, '')
    .replace(/[._+]/g, ' ')
    .replace(/\b(?:v\d+|vol\.?\s*\d+|part\s*\d+|pt\.?\s*\d+|parte\s*\d+|ch\.?\s*\d+|chapter\s*\d+|cap\.?\s*\d+|cap[ií]tulo\s*\d+|ep\.?\s*\d+|episode\s*\d+|disc\s*\d+|cd\s*\d+|track\s*\d+).*/i, '')
    .replace(/\s+\d{1,3}$/, '')
    .trim();

  const fullQuery = withoutLeadingNum
    .replace(/[._\-+]/g, ' ')
    .replace(/\s*\[.*?\]|\s*\(.*?\)/g, '')
    .replace(/\b(?:v\d+|vol\.?\s*\d+|part\s*\d+|pt\.?\s*\d+|parte\s*\d+|ch\.?\s*\d+|chapter\s*\d+|ep\.?\s*\d+).*/i, '')
    .trim();

  return {
    mainTitle: mainTitle || fullQuery,
    fullQuery: fullQuery || mainTitle
  };
}

export function cleanSearchQuery(raw: string): string {
  return extractSearchQueries(raw).mainTitle;
}

/**
 * Searches iTunes and Open Library IN PARALLEL with a strict 4s timeout.
 * Results are cached per (query, format) so multi-part audiobooks only make 1 network lookup.
 */
export async function searchMetadataAndCovers(
  rawQuery: string,
  format?: BookFormat
): Promise<CandidateMetadata[]> {
  const { mainTitle, fullQuery } = extractSearchQueries(rawQuery);
  if (!mainTitle && !fullQuery) return [];

  const cacheKey = `${format || 'any'}:${normalizeSeriesKey(mainTitle)}`;
  const cached = metadataCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const candidates: CandidateMetadata[] = [];
  const seriesInfo = extractSeriesInfo(rawQuery);
  const seenCovers = new Set<string>();

  const itunesEntity = format === 'audio' ? 'audiobook' : 'ebook';
  const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(mainTitle)}&entity=${itunesEntity}&limit=5`;
  const olQueryUrl = `https://openlibrary.org/search.json?title=${encodeURIComponent(mainTitle)}&limit=5`;

  // Run both searches in parallel with strict 4s timeout
  const [itunesData, olData] = await Promise.all([
    fetchJsonWithTimeout(itunesUrl),
    fetchJsonWithTimeout(olQueryUrl)
  ]);

  if (itunesData?.results) {
    for (const item of itunesData.results) {
      const rawArt = item.artworkUrl100 || item.artworkUrl60;
      const coverUrl = rawArt ? rawArt.replace(/100x100bb\.jpg$/, '600x600bb.jpg') : undefined;
      if (coverUrl) seenCovers.add(coverUrl);

      const rawDesc = item.description || '';
      const cleanDesc = rawDesc.replace(/<[^>]*>?/gm, '').trim();

      candidates.push({
        title: item.trackName || item.collectionName || mainTitle,
        author: item.artistName || 'Author',
        coverUrl,
        description: cleanDesc ? cleanDesc.slice(0, 350) + (cleanDesc.length > 350 ? '...' : '') : undefined,
        publishedYear: item.releaseDate ? new Date(item.releaseDate).getFullYear() : undefined,
        tags: [format || 'book', item.primaryGenreName?.toLowerCase() || 'literature'].filter(Boolean),
        seriesTitle: seriesInfo.isSeries ? seriesInfo.seriesTitle : undefined,
        episodeNumber: seriesInfo.episodeNumber,
        seasonNumber: seriesInfo.seasonNumber,
        source: 'itunes'
      });
    }
  }

  if (olData?.docs) {
    for (const doc of olData.docs) {
      let coverUrl: string | undefined;
      if (doc.cover_i) {
        coverUrl = `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`;
      } else if (doc.isbn && doc.isbn.length > 0) {
        coverUrl = `https://covers.openlibrary.org/b/isbn/${doc.isbn[0]}-L.jpg`;
      }

      if (coverUrl && seenCovers.has(coverUrl)) continue;
      if (coverUrl) seenCovers.add(coverUrl);

      const tags = Array.isArray(doc.subject)
        ? doc.subject.slice(0, 4).map((s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, ''))
        : [];

      candidates.push({
        title: doc.title || mainTitle,
        author: doc.author_name ? doc.author_name.join(', ') : 'Unknown Author',
        coverUrl,
        publishedYear: doc.first_publish_year,
        publisher: doc.publisher ? doc.publisher[0] : undefined,
        isbn: doc.isbn ? doc.isbn[0] : undefined,
        tags,
        seriesTitle: seriesInfo.isSeries ? seriesInfo.seriesTitle : undefined,
        episodeNumber: seriesInfo.episodeNumber,
        seasonNumber: seriesInfo.seasonNumber,
        source: 'openlibrary'
      });
    }
  }

  if (candidates.length === 0) {
    candidates.push({
      title: seriesInfo.cleanTitle || mainTitle,
      author: 'Unknown Author',
      seriesTitle: seriesInfo.isSeries ? seriesInfo.seriesTitle : undefined,
      episodeNumber: seriesInfo.episodeNumber,
      seasonNumber: seriesInfo.seasonNumber,
      source: 'heuristic'
    });
  }

  metadataCache.set(cacheKey, candidates);
  return candidates;
}

/**
 * Automatically enriches a book with series detection and online metadata/cover.
 * Uses seriesTitle as the search term when available so multi-part audiobooks share 1 lookup.
 */
export async function autoEnrichBook(book: Book): Promise<Book> {
  const seriesInfo = extractSeriesInfo(book.originalFileName || book.title);
  const updated: Book = {
    ...book,
    seriesTitle: book.seriesTitle || (seriesInfo.isSeries ? seriesInfo.seriesTitle : undefined),
    episodeNumber: book.episodeNumber ?? (seriesInfo.isSeries ? seriesInfo.episodeNumber : undefined),
    seasonNumber: book.seasonNumber ?? (seriesInfo.isSeries ? seriesInfo.seasonNumber : undefined)
  };

  const hasPermanentCover = Boolean(updated.coverUrl && !updated.coverUrl.startsWith('blob:'));
  const isGenericAuthor = !updated.author ||
    updated.author === 'Unknown Author' ||
    updated.author === 'Audiobook' ||
    updated.author === 'Document' ||
    updated.author === 'Comic Artist';

  if (hasPermanentCover && !isGenericAuthor) {
    return updated;
  }

  // Prefer searching by seriesTitle (e.g., "Atomic Habits") rather than "Chapter 03"
  const searchTarget = updated.seriesTitle || updated.title;

  try {
    const candidates = await searchMetadataAndCovers(searchTarget, book.format);
    const bestMatch = candidates.find(c => Boolean(c.coverUrl)) || candidates[0];

    if (bestMatch) {
      if (!hasPermanentCover && bestMatch.coverUrl) {
        updated.coverUrl = bestMatch.coverUrl;
      }
      if (isGenericAuthor && bestMatch.author && bestMatch.author !== 'Unknown Author') {
        updated.author = bestMatch.author;
      }
      if (!updated.description && bestMatch.description) {
        updated.description = bestMatch.description;
      }
      if (!updated.publishYear && bestMatch.publishedYear) {
        updated.publishYear = bestMatch.publishedYear;
      }
      if (!updated.publisher && bestMatch.publisher) {
        updated.publisher = bestMatch.publisher;
      }
      if (!updated.isbn && bestMatch.isbn) {
        updated.isbn = bestMatch.isbn;
      }
      if (bestMatch.tags && bestMatch.tags.length > 0) {
        updated.tags = Array.from(new Set([...updated.tags, ...bestMatch.tags]));
      }
    }
  } catch (e) {
    console.warn('Auto enrich failed for book:', book.title, e);
  }

  return updated;
}
