export type BookFormat = 'epub' | 'pdf' | 'audio' | 'cbz' | 'cbr' | 'markdown' | 'txt' | 'fb2';

export interface BookHighlight {
  id: string;
  bookId: string;
  chapterIndex?: number;
  cfiRange?: string; // For EPUB
  pageNumber?: number; // For PDF
  text: string;
  note?: string;
  color: 'purple' | 'yellow' | 'green' | 'blue' | 'red';
  createdAt: number;
  tags: string[];
}

export interface BookBookmark {
  id: string;
  bookId: string;
  title: string;
  location: string | number; // page number, chapter index, or timestamp
  createdAt: number;
}

export interface AudioChapter {
  id: string;
  title: string;
  startTime: number; // in seconds
  endTime: number;
}

export interface BookQuoteSnippet {
  text: string;
  locationLabel: string;
  capturedAt: number;
}

export type ReadingStatus = 'want-to-read' | 'reading' | 'finished';

export interface Book {
  id: string;
  title: string;
  author: string;
  format: BookFormat;
  coverUrl?: string;
  fileSize?: number;
  addedAt: number;
  lastReadAt: number;
  progress: number; // 0.0 to 1.0
  readingStatus?: ReadingStatus; // Optional manual override; auto-derived from progress when omitted
  isFavorite?: boolean;
  currentPage?: number;
  totalPages?: number;
  currentCfi?: string;
  currentAudioTime?: number;
  totalAudioDuration?: number;
  playbackSpeed?: number;
  description?: string;
  summary?: string;
  keyTakeaways?: string[];
  recentQuotes?: BookQuoteSnippet[];
  literatureNoteId?: string;
  tags: string[];
  // Raw file or storage key
  fileBlob?: Blob;
  fileBuffer?: ArrayBuffer;
  chapters?: AudioChapter[];
  hasTranscript?: boolean;
  transcriptId?: string;
  // Series & Multi-Episode Connection
  seriesId?: string;
  seriesTitle?: string;
  episodeNumber?: number;
  seasonNumber?: number;
  totalEpisodes?: number;
  prevEpisodeId?: string;
  nextEpisodeId?: string;
  // Enriched Metadata
  publisher?: string;
  publishYear?: number;
  isbn?: string;
  // Raw file metadata
  mimeType?: string;
  originalFileName?: string;
  // Encrypted Turso Binary Cloud Sync state
  cloudSyncStatus?: 'local' | 'syncing' | 'synced' | 'error';
  cloudSyncProgress?: number; // 0 to 100
  cloudChunksCount?: number;
  // Upload and processing state
  uploadProgress?: number; // 0 to 100
  isProcessing?: boolean;
}
