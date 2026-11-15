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
 * Cleans filenames and book titles for accurate API querying.
 * e.g., "Atomic_Habits_James_Clear_2018.epub" -> "Atomic Habits James Clear"
 */
export function cleanSearchQuery(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\.(epub|pdf|mp3|m4b|m4a|aac|cbz|cbr|fb2|txt|md)$/i, '')
    .replace(/[._\-+]/g, ' ')
    .replace(/\s*\[.*?\]|\s*\(.*?\)/g, '')
    .replace(/(?:v\d+|vol\d+|part\s*\d+|ep\s*\d+).*/i, '')
    .trim();
}

/**
 * Searches Open Library and iTunes for matching book covers and rich metadata.
 */
export async function searchMetadataAndCovers(
  rawQuery: string,
  format?: BookFormat
): Promise<CandidateMetadata[]> {
  const query = cleanSearchQuery(rawQuery);
  if (!query) return [];

  const candidates: CandidateMetadata[] = [];
  const seriesInfo = extractSeriesInfo(rawQuery);

  // 1. Query Open Library Books API
  try {
    const olUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=5`;
    const res = await fetch(olUrl);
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

        const tags = Array.isArray(doc.subject) 
          ? doc.subject.slice(0, 4).map((s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')) 
          : [];

        candidates.push({
          title: doc.title || query,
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

  // 2. Query iTunes API for Audiobooks or Podcasts if applicable
  if (format === 'audio' || candidates.length < 2) {
    try {
      const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=audiobook&limit=4`;
      const res = await fetch(itunesUrl);
      if (res.ok) {
        const data = await res.json();
        const results = data.results || [];
        for (const item of results) {
          const rawArt = item.artworkUrl100 || item.artworkUrl60;
          const coverUrl = rawArt ? rawArt.replace(/100x100bb\.jpg$/, '600x600bb.jpg') : undefined;

          // Strip HTML tags from iTunes description
          const rawDesc = item.description || '';
          const cleanDesc = rawDesc.replace(/<[^>]*>?/gm, '').trim();

          candidates.push({
            title: item.collectionName || item.trackName || query,
            author: item.artistName || 'Audiobook Narrator',
            coverUrl,
            description: cleanDesc ? cleanDesc.slice(0, 350) + (cleanDesc.length > 350 ? '...' : '') : undefined,
            publishedYear: item.releaseDate ? new Date(item.releaseDate).getFullYear() : undefined,
            tags: ['audiobook', item.primaryGenreName?.toLowerCase() || 'audio'],
            seriesTitle: seriesInfo.isSeries ? seriesInfo.seriesTitle : undefined,
            episodeNumber: seriesInfo.episodeNumber,
            seasonNumber: seriesInfo.seasonNumber,
            source: 'itunes'
          });
        }
      }
    } catch (err) {
      console.warn('iTunes search warning:', err);
    }
  }

  // 3. Fallback Heuristic Card if no external API match
  if (candidates.length === 0) {
    candidates.push({
      title: seriesInfo.cleanTitle || query,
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
 * Automatically enriches a book with series detection and online metadata/cover if missing.
 */
export async function autoEnrichBook(book: Book): Promise<Book> {
  // Always run series detection first
  const seriesInfo = extractSeriesInfo(book.title);
  const updated: Book = {
    ...book,
    seriesTitle: book.seriesTitle || (seriesInfo.isSeries ? seriesInfo.seriesTitle : undefined),
    episodeNumber: book.episodeNumber ?? (seriesInfo.isSeries ? seriesInfo.episodeNumber : undefined),
    seasonNumber: book.seasonNumber ?? (seriesInfo.isSeries ? seriesInfo.seasonNumber : undefined)
  };

  // If already has cover and real author, return early
  if (updated.coverUrl && updated.author && updated.author !== 'Unknown Author' && updated.author !== 'Audiobook') {
    return updated;
  }

  // Query metadata for cover & info
  try {
    const candidates = await searchMetadataAndCovers(book.title, book.format);
    const bestMatch = candidates.find(c => Boolean(c.coverUrl)) || candidates[0];
    if (bestMatch) {
      if (!updated.coverUrl && bestMatch.coverUrl) {
        updated.coverUrl = bestMatch.coverUrl;
      }
      if ((!updated.author || updated.author === 'Unknown Author' || updated.author === 'Audiobook' || updated.author === 'Document') && bestMatch.author) {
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
