import { Book, BookFormat } from '@/types/book';
import { extractSeriesInfo } from './seriesDetector';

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

/**
 * Extracts clean main title and subtitle for high-precision search.
 * e.g., "PRACTICING THE POWER OF NOW - ESSENTIAL TEACHINGS... .pdf"
 * -> mainTitle: "PRACTICING THE POWER OF NOW"
 * -> fullQuery: "Practicing the Power of Now Essential Teachings"
 */
export function extractSearchQueries(raw: string): { mainTitle: string; fullQuery: string } {
  if (!raw) return { mainTitle: '', fullQuery: '' };

  const strippedExt = raw
    .replace(/\.(epub|pdf|mp3|m4b|m4a|aac|cbz|cbr|fb2|txt|md)$/i, '')
    .trim();

  // Extract text before first delimiter (-, :, ;, —, |)
  const mainPart = strippedExt.split(/[-:;—|]/)[0] || '';
  const mainTitle = mainPart
    .replace(/\s*\[.*?\]|\s*\(.*?\)/g, '')
    .replace(/[._+]/g, ' ')
    .replace(/(?:v\d+|vol\d+|part\s*\d+|ep\s*\d+).*/i, '')
    .trim();

  const fullQuery = strippedExt
    .replace(/[._\-+]/g, ' ')
    .replace(/\s*\[.*?\]|\s*\(.*?\)/g, '')
    .replace(/(?:v\d+|vol\d+|part\s*\d+|ep\s*\d+).*/i, '')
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
 * Searches iTunes and Open Library for matching book covers and rich metadata.
 */
export async function searchMetadataAndCovers(
  rawQuery: string,
  format?: BookFormat
): Promise<CandidateMetadata[]> {
  const { mainTitle, fullQuery } = extractSearchQueries(rawQuery);
  if (!mainTitle && !fullQuery) return [];

  const candidates: CandidateMetadata[] = [];
  const seriesInfo = extractSeriesInfo(rawQuery);
  const seenCovers = new Set<string>();

  // 1. Primary Search: iTunes API (Fast, rich 600x600 covers, highly accurate)
  try {
    const itunesEntity = format === 'audio' ? 'audiobook' : 'ebook';
    const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(mainTitle)}&entity=${itunesEntity}&limit=5`;
    const res = await fetch(itunesUrl);
    if (res.ok) {
      const data = await res.json();
      const results = data.results || [];
      for (const item of results) {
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
  } catch (err) {
    console.warn('iTunes primary search warning:', err);
  }

  // 2. Open Library Books API (title search & q fallback)
  try {
    const olQueryUrl = `https://openlibrary.org/search.json?title=${encodeURIComponent(mainTitle)}&limit=5`;
    const res = await fetch(olQueryUrl);
    if (res.ok) {
      const data = await res.json();
      const docs = data.docs || [];
      for (const doc of docs) {
        let coverUrl: string | undefined = undefined;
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
  } catch (err) {
    console.warn('Open Library search warning:', err);
  }

  // 3. Fallback Heuristic Card if no external API match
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

  return candidates;
}

/**
 * Automatically enriches a book with series detection and online metadata/cover.
 */
export async function autoEnrichBook(book: Book): Promise<Book> {
  const seriesInfo = extractSeriesInfo(book.title);
  const updated: Book = {
    ...book,
    seriesTitle: book.seriesTitle || (seriesInfo.isSeries ? seriesInfo.seriesTitle : undefined),
    episodeNumber: book.episodeNumber ?? (seriesInfo.isSeries ? seriesInfo.episodeNumber : undefined),
    seasonNumber: book.seasonNumber ?? (seriesInfo.isSeries ? seriesInfo.seasonNumber : undefined)
  };

  const hasPermanentCover = updated.coverUrl && !updated.coverUrl.startsWith('blob:');
  const isGenericAuthor = !updated.author || 
    updated.author === 'Unknown Author' || 
    updated.author === 'Audiobook' || 
    updated.author === 'Document' || 
    updated.author === 'Comic Artist';

  // If already has permanent cover and real author, return early
  if (hasPermanentCover && !isGenericAuthor) {
    return updated;
  }

  // Query metadata for cover & info
  try {
    const candidates = await searchMetadataAndCovers(book.title, book.format);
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
