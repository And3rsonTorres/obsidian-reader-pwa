export type RssFeedKind = 'podcast' | 'article' | 'mixed';

export interface RssTranscriptLink {
  url: string;
  type: string;
  language?: string;
}

export interface RssTranscriptCue {
  startSec: number;
  endSec: number;
  text: string;
  speaker?: string;
}

export interface RssEpisodeAiTakeaways {
  summary: string;
  keyPoints: string[];
  reflectionPrompt: string;
  generatedAt: number;
}

export interface RssFeedSubscription {
  id: string;
  feedUrl: string;
  siteUrl?: string;
  title: string;
  description?: string;
  author?: string;
  imageUrl?: string;
  kind: RssFeedKind;
  autoRefresh: boolean;
  lastFetchedAt?: number;
  /** Timestamp (ms) of the newest episode seen by the user (drives the "New" unread badge) */
  lastSeenEpisodeAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface RssEpisodeItem {
  id: string;
  feedId: string;
  guid: string;
  title: string;
  link?: string;
  pubDateMs: number;
  author?: string;
  durationSec?: number;
  audioUrl?: string;
  audioType?: string;
  audioLengthBytes?: number;
  imageUrl?: string;
  /** Plain-text excerpt or body extracted from the feed item */
  summaryText: string;
  /** Strictly sanitized HTML show notes (safe subset of tags only) */
  showNotesHtml?: string;
  /** Full extracted article text cached on demand for excerpt-only blog feeds */
  extractedArticleText?: string;
  transcriptLinks?: RssTranscriptLink[];
  cachedTranscript?: RssTranscriptCue[];
  aiTakeaways?: RssEpisodeAiTakeaways;
  playbackPositionSec?: number;
  played?: boolean;
  bookmarked?: boolean;
  /** Transient local flag indicating an IndexedDB offline audio blob exists on this device */
  hasOfflineAudio?: boolean;
  updatedAt: number;
}

export interface RssEpisodeProgressRecord {
  positionSec: number;
  played?: boolean;
  bookmarked?: boolean;
  updatedAt: number;
}

export interface RssSyncState {
  feeds: RssFeedSubscription[];
  progress: Record<string, RssEpisodeProgressRecord>;
  deletedFeedIds?: Record<string, number>;
}

export interface RssPreferences {
  autoRefreshOnOpen: boolean;
  staleMinutes: number;
}

export const DEFAULT_RSS_PREFERENCES: RssPreferences = {
  autoRefreshOnOpen: true,
  staleMinutes: 30,
};
