'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Rss,
  Plus,
  RefreshCw,
  WifiOff,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Download,
  CheckCircle2,
  Bookmark,
  Trash2,
  Sparkles,
  Feather,
  FileText,
  Mic,
  Upload,
  ExternalLink,
  Loader2,
  Moon,
  Volume2,
  Check,
  Search,
  Headphones,
} from 'lucide-react';
import {
  DEFAULT_RSS_PREFERENCES,
  RssEpisodeItem,
  RssFeedSubscription,
  RssPreferences,
  RssTranscriptCue,
} from '@/types/rss';
import { PodcastAppOrigin, PodcastEpisode } from '@/types/writing';
import { exportOpml, parseOpml } from '@/lib/rss/rssParser';
import {
  buildRssEpisodeMarkdown,
  downloadEpisodeAudioOffline,
  fetchAndCacheEpisodeTranscript,
  followFeedUrl,
  generateEpisodeTakeaways,
  refreshSubscribedFeed,
  resolveFullArticleText,
  transcribeEpisodeWithGemini,
} from '@/lib/rss/rssClient';
import {
  deleteRssFeed,
  deleteRssOfflineAudio,
  getAllRssEpisodes,
  getRssFeeds,
  getRssOfflineAudio,
  getRssPreferences,
  saveRssPreferences,
  updateRssEpisode,
  upsertRssFeed,
} from '@/lib/storage/idb';
import { SolisReflectionPayload } from '@/lib/appLinks';

const SPEED_OPTIONS = [0.75, 1.0, 1.25, 1.5, 2.0, 2.5] as const;
const SLEEP_OPTIONS = [
  { label: 'Off', minutes: 0 },
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '45m', minutes: 45 },
  { label: 'End', minutes: -1 },
] as const;

export interface RssMiniPlaybackBridge {
  episode: PodcastEpisode;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  activeTurnText: string;
  togglePlay: () => void;
  skip: (deltaSec: number) => void;
  stop: () => void;
}

interface RssFeedsPanelProps {
  appOrigin: PodcastAppOrigin;
  geminiApiKey?: string;
  onUnreadCountChange?: (count: number) => void;
  onConvertToAiPodcast: (title: string, text: string) => void;
  onStartFollowUpDraft?: (title: string, promptText: string) => void;
  onReflectInSolis?: (payload: SolisReflectionPayload) => void;
  onSaveToVault?: (title: string, markdown: string) => Promise<void> | void;
  onActivePlaybackChange?: (payload: RssMiniPlaybackBridge | null) => void;
}

function fmtSec(sec?: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function fmtDate(ms?: number): string {
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

/**
 * Converts a plain-text / sanitized show notes string into safe React paragraphs with clickable HTTPS links
 * (zero dangerouslySetInnerHTML).
 */
function renderSafeShowNotes(text: string): React.ReactNode {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    return <p className="text-xs text-[var(--text-faint)] italic">No show notes provided for this episode.</p>;
  }

  const urlSplitRe = /(https:\/\/[^\s<>()]+|http:\/\/[^\s<>()]+)/g;

  return (
    <div className="space-y-2.5 text-xs leading-relaxed text-[var(--text-normal)]">
      {paragraphs.map((para, pIdx) => {
        const parts = para.split(urlSplitRe);
        return (
          <p key={pIdx} className="whitespace-pre-wrap break-words">
            {parts.map((part, idx) => {
              if (/^https?:\/\//i.test(part)) {
                const cleaned = part.replace(/[.,);!?]+$/, '');
                const trailing = part.slice(cleaned.length);
                return (
                  <React.Fragment key={idx}>
                    <a
                      href={cleaned}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--accent)] underline underline-offset-2 hover:opacity-80 break-all"
                    >
                      {cleaned}
                    </a>
                    {trailing}
                  </React.Fragment>
                );
              }
              return <React.Fragment key={idx}>{part}</React.Fragment>;
            })}
          </p>
        );
      })}
    </div>
  );
}

/** Builds a lightweight PodcastEpisode adapter so external RSS audio works inside PodcastMiniPlayer */
function toMiniPlayerEpisode(ep: RssEpisodeItem, feedTitle: string): PodcastEpisode {
  return {
    id: ep.id,
    appOrigin: 'lunaris',
    title: ep.title,
    format: 'deep-dive',
    length: 'standard',
    sourceIds: [ep.feedId],
    sourceTitles: [feedTitle],
    linkedHighlightIds: [],
    hostAVoice: 'RSS',
    hostBVoice: 'RSS',
    hostAName: feedTitle,
    hostBName: ep.author || feedTitle,
    turns: [],
    showNotes: {
      coreThesis: ep.summaryText.slice(0, 180),
      keyInsights: [],
      blindSpots: [],
      followUpPrompts: [],
    },
    durationSec: ep.durationSec,
    hasLocalAudio: ep.hasOfflineAudio,
    engineUsed: 'heuristic',
    createdAt: ep.pubDateMs,
    updatedAt: ep.updatedAt,
  };
}

export const RssFeedsPanel: React.FC<RssFeedsPanelProps> = ({
  appOrigin,
  geminiApiKey,
  onUnreadCountChange,
  onConvertToAiPodcast,
  onStartFollowUpDraft,
  onReflectInSolis,
  onSaveToVault,
  onActivePlaybackChange,
}) => {
  const [feeds, setFeeds] = useState<RssFeedSubscription[]>([]);
  const [episodes, setEpisodes] = useState<RssEpisodeItem[]>([]);
  const [prefs, setPrefs] = useState<RssPreferences>(DEFAULT_RSS_PREFERENCES);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  // Follow bar & filtering
  const [feedInput, setFeedInput] = useState('');
  const [isFollowing, setIsFollowing] = useState(false);
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);
  const [refreshingFeedId, setRefreshingFeedId] = useState<string | null>(null);
  const [selectedFeedId, setSelectedFeedId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);
  const [onlyOffline, setOnlyOffline] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Selected episode & detail sub-tab
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'notes' | 'transcript' | 'takeaways'>('notes');
  const [isLoadingTranscript, setIsLoadingTranscript] = useState(false);
  const [isDownloadingAudio, setIsDownloadingAudio] = useState(false);
  const [isGeneratingTakeaways, setIsGeneratingTakeaways] = useState(false);
  const [isTranscribingGemini, setIsTranscribingGemini] = useState(false);
  const [isPreparingAiPodcast, setIsPreparingAiPodcast] = useState(false);
  const [vaultSavedNotice, setVaultSavedNotice] = useState(false);

  // Audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const loadedEpisodeIdRef = useRef<string | null>(null);
  const lastSavedPosRef = useRef<number>(0);
  const autoRefreshedOnceRef = useRef<boolean>(false);

  const [playingEpisodeId, setPlayingEpisodeId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [sleepEndAtMs, setSleepEndAtMs] = useState<number | null>(null);
  const [sleepAtEpisodeEnd, setSleepAtEpisodeEnd] = useState(false);
  const [sleepRemainingMin, setSleepRemainingMin] = useState<number | null>(null);

  const opmlInputRef = useRef<HTMLInputElement | null>(null);

  const feedMap = useMemo(() => {
    const map = new Map<string, RssFeedSubscription>();
    for (const f of feeds) map.set(f.id, f);
    return map;
  }, [feeds]);

  // Reload everything from IndexedDB
  const reloadFromIdb = useCallback(async () => {
    const [storedFeeds, storedEpisodes, storedPrefs] = await Promise.all([
      getRssFeeds(),
      getAllRssEpisodes(),
      getRssPreferences(),
    ]);
    setFeeds(storedFeeds);
    setEpisodes(storedEpisodes);
    setPrefs(storedPrefs);
    setIsLoaded(true);
    return { storedFeeds, storedEpisodes, storedPrefs };
  }, []);

  // Online / offline listeners
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Initial load from IndexedDB + auto-refresh stale feeds when online
  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      const [storedFeeds, storedEpisodes, storedPrefs] = await Promise.all([
        getRssFeeds(),
        getAllRssEpisodes(),
        getRssPreferences(),
      ]);
      if (cancelled) return;
      setFeeds(storedFeeds);
      setEpisodes(storedEpisodes);
      setPrefs(storedPrefs);
      setIsLoaded(true);

      if (
        autoRefreshedOnceRef.current ||
        !storedPrefs.autoRefreshOnOpen ||
        storedFeeds.length === 0 ||
        (typeof navigator !== 'undefined' && !navigator.onLine)
      ) {
        return;
      }
      autoRefreshedOnceRef.current = true;
      const staleMs = (storedPrefs.staleMinutes || 30) * 60_000;
      const now = Date.now();
      const staleFeeds = storedFeeds.filter(
        (f) => f.autoRefresh && (!f.lastFetchedAt || now - f.lastFetchedAt > staleMs)
      );
      if (staleFeeds.length === 0) return;

      setIsRefreshingAll(true);
      let totalNew = 0;
      for (const feed of staleFeeds) {
        if (cancelled) break;
        try {
          const res = await refreshSubscribedFeed(feed);
          totalNew += res.newCount;
        } catch {
          // Non-blocking background refresh
        }
      }
      if (!cancelled) {
        const [refreshedFeeds, refreshedEpisodes] = await Promise.all([
          getRssFeeds(),
          getAllRssEpisodes(),
        ]);
        if (cancelled) return;
        setFeeds(refreshedFeeds);
        setEpisodes(refreshedEpisodes);
        setIsRefreshingAll(false);
        if (totalNew > 0) {
          setStatusMsg(`Auto-retrieved ${totalNew} new item${totalNew === 1 ? '' : 's'} from your followed sites.`);
        }
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  // Compute unread "New" counts per feed
  const unreadByFeed = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ep of episodes) {
      const feed = feedMap.get(ep.feedId);
      const seenAt = feed?.lastSeenEpisodeAt || 0;
      if (!ep.played && ep.pubDateMs > seenAt) {
        counts.set(ep.feedId, (counts.get(ep.feedId) || 0) + 1);
      }
    }
    return counts;
  }, [episodes, feedMap]);

  const totalUnread = useMemo(() => {
    let sum = 0;
    for (const c of unreadByFeed.values()) sum += c;
    return sum;
  }, [unreadByFeed]);

  useEffect(() => {
    onUnreadCountChange?.(totalUnread);
  }, [totalUnread, onUnreadCountChange]);

  // Filtered episode list
  const visibleEpisodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return episodes.filter((ep) => {
      if (selectedFeedId !== 'all' && ep.feedId !== selectedFeedId) return false;
      if (onlyBookmarked && !ep.bookmarked) return false;
      if (onlyOffline && !ep.hasOfflineAudio) return false;
      if (q) {
        const feedTitle = (feedMap.get(ep.feedId)?.title || '').toLowerCase();
        const hit =
          ep.title.toLowerCase().includes(q) ||
          ep.summaryText.toLowerCase().includes(q) ||
          feedTitle.includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [episodes, selectedFeedId, onlyBookmarked, onlyOffline, searchQuery, feedMap]);

  const selectedEpisode = useMemo(
    () =>
      episodes.find((e) => e.id === selectedEpisodeId) ||
      visibleEpisodes[0] ||
      null,
    [episodes, selectedEpisodeId, visibleEpisodes]
  );

  const selectedFeed = selectedEpisode ? feedMap.get(selectedEpisode.feedId) : undefined;
  const playingEpisode = useMemo(
    () => (playingEpisodeId ? episodes.find((e) => e.id === playingEpisodeId) || null : null),
    [episodes, playingEpisodeId]
  );

  // Wall-clock sleep timer ticker
  useEffect(() => {
    if (!sleepEndAtMs) {
      return;
    }
    const tick = () => {
      const remMs = sleepEndAtMs - Date.now();
      if (remMs <= 0) {
        if (audioRef.current && !audioRef.current.paused) {
          audioRef.current.pause();
        }
        setSleepEndAtMs(null);
        setSleepRemainingMin(null);
        setStatusMsg('Sleep timer paused playback.');
      } else {
        setSleepRemainingMin(Math.ceil(remMs / 60_000));
      }
    };
    tick();
    const id = window.setInterval(tick, 10_000);
    return () => window.clearInterval(id);
  }, [sleepEndAtMs]);

  const selectSleepTimer = useCallback((minutes: number) => {
    if (minutes === 0) {
      setSleepEndAtMs(null);
      setSleepAtEpisodeEnd(false);
      setSleepRemainingMin(null);
    } else if (minutes === -1) {
      setSleepEndAtMs(null);
      setSleepAtEpisodeEnd(true);
      setSleepRemainingMin(null);
    } else {
      setSleepAtEpisodeEnd(false);
      setSleepEndAtMs(Date.now() + minutes * 60_000);
      setSleepRemainingMin(minutes);
    }
  }, []);

  // Mark feed seen when selecting a feed pill
  const handleSelectFeedPill = async (feedId: string) => {
    setSelectedFeedId(feedId);
    if (feedId !== 'all') {
      const feed = feedMap.get(feedId);
      if (feed) {
        const newest = episodes.find((e) => e.feedId === feedId)?.pubDateMs || Date.now();
        if (newest > (feed.lastSeenEpisodeAt || 0)) {
          await upsertRssFeed({ ...feed, lastSeenEpisodeAt: newest, updatedAt: Date.now() });
          await reloadFromIdb();
        }
      }
    }
  };

  // Follow a website or RSS URL
  const handleFollowSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = feedInput.trim();
    if (!trimmed) return;
    if (!isOnline) {
      setErrorMsg('You are offline. Reconnect to follow a new RSS feed or website.');
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    setIsFollowing(true);
    try {
      const res = await followFeedUrl(trimmed);
      setFeedInput('');
      await reloadFromIdb();
      setSelectedFeedId(res.feed.id);
      if (res.episodes[0]) setSelectedEpisodeId(res.episodes[0].id);
      setStatusMsg(
        res.discoveredFromUrl
          ? `Discovered and followed "${res.feed.title}" (${res.episodes.length} items cached for offline).`
          : `Followed "${res.feed.title}" (${res.episodes.length} items cached for offline).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not follow that URL.');
    } finally {
      setIsFollowing(false);
    }
  };

  // Refresh all followed feeds
  const handleRefreshAll = async () => {
    if (!isOnline) {
      setStatusMsg('Offline — showing cached episodes.');
      return;
    }
    if (feeds.length === 0) return;
    setErrorMsg(null);
    setIsRefreshingAll(true);
    let totalNew = 0;
    let failed = 0;
    for (const feed of feeds) {
      try {
        const res = await refreshSubscribedFeed(feed);
        totalNew += res.newCount;
      } catch {
        failed += 1;
      }
    }
    await reloadFromIdb();
    setIsRefreshingAll(false);
    setStatusMsg(
      totalNew > 0
        ? `Retrieved ${totalNew} new item${totalNew === 1 ? '' : 's'}${failed > 0 ? ` (${failed} feed failed)` : ''}.`
        : failed > 0
          ? `Refreshed feeds (${failed} could not be reached).`
          : 'All followed feeds are up to date.'
    );
  };

  // Refresh single feed
  const handleRefreshSingle = async (feed: RssFeedSubscription) => {
    if (!isOnline) {
      setStatusMsg('Offline — showing cached episodes.');
      return;
    }
    setErrorMsg(null);
    setRefreshingFeedId(feed.id);
    try {
      const res = await refreshSubscribedFeed(feed);
      await reloadFromIdb();
      setStatusMsg(
        res.newCount > 0
          ? `Retrieved ${res.newCount} new item${res.newCount === 1 ? '' : 's'} from ${feed.title}.`
          : `${feed.title} is up to date.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to refresh ${feed.title}.`);
    } finally {
      setRefreshingFeedId(null);
    }
  };

  // Unfollow feed
  const handleUnfollowFeed = async (feed: RssFeedSubscription) => {
    if (playingEpisode?.feedId === feed.id && audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
      setPlayingEpisodeId(null);
      onActivePlaybackChange?.(null);
    }
    await deleteRssFeed(feed.id);
    if (selectedFeedId === feed.id) setSelectedFeedId('all');
    await reloadFromIdb();
    setStatusMsg(`Unfollowed "${feed.title}" and cleared its local cache.`);
  };

  // Toggle auto-refresh preference
  const handleToggleAutoRefresh = async () => {
    const next: RssPreferences = { ...prefs, autoRefreshOnOpen: !prefs.autoRefreshOnOpen };
    setPrefs(next);
    await saveRssPreferences(next);
  };

  // OPML Import & Export
  const handleOpmlImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isOnline) {
      setErrorMsg('You are offline. Reconnect to import OPML feeds.');
      return;
    }
    setErrorMsg(null);
    setIsRefreshingAll(true);
    try {
      const xml = await file.text();
      const entries = parseOpml(xml);
      if (entries.length === 0) {
        setErrorMsg('No HTTPS RSS/Atom feed URLs found in that OPML file.');
        return;
      }
      let added = 0;
      for (const entry of entries.slice(0, 25)) {
        try {
          await followFeedUrl(entry.feedUrl);
          added += 1;
        } catch {
          // Continue importing remaining feeds
        }
      }
      await reloadFromIdb();
      setStatusMsg(`Imported ${added} of ${entries.length} OPML feed${entries.length === 1 ? '' : 's'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'OPML import failed.');
    } finally {
      setIsRefreshingAll(false);
    }
  };

  const handleOpmlExport = () => {
    const xml = exportOpml(feeds);
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lunaris-solis-feeds.opml';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Load & play an episode in the persistent <audio> element (preferring offline IndexedDB blob)
  const loadAndPlayEpisode = useCallback(
    async (ep: RssEpisodeItem, seekSec?: number) => {
      if (!ep.audioUrl && !ep.hasOfflineAudio) {
        setErrorMsg('This post has no audio file. Click "Turn into AI Podcast" to synthesize audio for it.');
        return;
      }
      setErrorMsg(null);
      const audio = audioRef.current;
      if (!audio) return;

      const isSameLoaded = loadedEpisodeIdRef.current === ep.id;
      if (isSameLoaded && seekSec === undefined) {
        if (audio.paused) {
          await audio.play().catch((err) => setErrorMsg(err?.message || 'Playback failed.'));
        } else {
          audio.pause();
        }
        return;
      }

      if (!isSameLoaded) {
        if (blobUrlRef.current) {
          URL.revokeObjectURL(blobUrlRef.current);
          blobUrlRef.current = null;
        }

        const offlineBlob = await getRssOfflineAudio(ep.id);
        if (offlineBlob) {
          const objUrl = URL.createObjectURL(offlineBlob);
          blobUrlRef.current = objUrl;
          audio.src = objUrl;
        } else if (ep.audioUrl) {
          if (!isOnline) {
            setErrorMsg('This episode is not downloaded for offline playback. Download it while online first.');
            return;
          }
          audio.src = ep.audioUrl;
        }
        audio.playbackRate = playbackRate;
        loadedEpisodeIdRef.current = ep.id;
        setPlayingEpisodeId(ep.id);
        setSelectedEpisodeId(ep.id);

        const resumeAt = seekSec !== undefined ? seekSec : ep.playbackPositionSec || 0;
        const onLoadedMeta = () => {
          if (resumeAt > 0 && Number.isFinite(audio.duration) && resumeAt < audio.duration - 2) {
            audio.currentTime = resumeAt;
          }
          setDuration(audio.duration || ep.durationSec || 0);
        };
        audio.addEventListener('loadedmetadata', onLoadedMeta, { once: true });
      } else if (seekSec !== undefined) {
        audio.currentTime = Math.max(0, seekSec);
      }

      await audio.play().catch((err) => {
        setErrorMsg(
          !isOnline
            ? 'Offline playback requires downloading this episode first.'
            : err?.message || 'Audio playback failed.'
        );
      });
    },
    [isOnline, playbackRate]
  );

  const togglePlayCurrent = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !playingEpisode) {
      if (selectedEpisode) void loadAndPlayEpisode(selectedEpisode);
      return;
    }
    if (audio.paused) {
      void audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  }, [playingEpisode, selectedEpisode, loadAndPlayEpisode]);

  const skipAudio = useCallback((deltaSec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const next = Math.max(0, Math.min(audio.duration || Infinity, (audio.currentTime || 0) + deltaSec));
    audio.currentTime = next;
    setCurrentTime(next);
  }, []);

  const stopAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    setIsPlaying(false);
    setPlayingEpisodeId(null);
    onActivePlaybackChange?.(null);
  }, [onActivePlaybackChange]);

  const handleCycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    const nextRate = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(nextRate);
    if (audioRef.current) audioRef.current.playbackRate = nextRate;
  };

  // Persist playback position throttled every 5s
  const persistPosition = useCallback(
    async (ep: RssEpisodeItem, posSec: number, markPlayed?: boolean) => {
      const patch: Partial<RssEpisodeItem> = {
        playbackPositionSec: Math.floor(posSec),
      };
      if (markPlayed !== undefined) patch.played = markPlayed;
      await updateRssEpisode(ep.feedId, ep.id, patch);
      setEpisodes((prev) =>
        prev.map((item) =>
          item.id === ep.id
            ? { ...item, ...patch, updatedAt: Date.now() }
            : item
        )
      );
    },
    []
  );

  // Sync MediaSession & PodcastMiniPlayer
  useEffect(() => {
    if (!playingEpisode) return;
    const feedTitle = feedMap.get(playingEpisode.feedId)?.title || 'RSS Podcast';

    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: playingEpisode.title,
          artist: playingEpisode.author || feedTitle,
          album: feedTitle,
          artwork: playingEpisode.imageUrl ? [{ src: playingEpisode.imageUrl }] : undefined,
        });
        navigator.mediaSession.setActionHandler('play', () => void audioRef.current?.play());
        navigator.mediaSession.setActionHandler('pause', () => audioRef.current?.pause());
        navigator.mediaSession.setActionHandler('seekbackward', () => skipAudio(-15));
        navigator.mediaSession.setActionHandler('seekforward', () => skipAudio(15));
      } catch {
        // MediaSession optional
      }
    }

    onActivePlaybackChange?.({
      episode: toMiniPlayerEpisode(playingEpisode, feedTitle),
      isPlaying,
      currentTime,
      duration: duration || playingEpisode.durationSec || 0,
      activeTurnText: `${feedTitle} · ${fmtSec(currentTime)} / ${fmtSec(duration || playingEpisode.durationSec || 0)}`,
      togglePlay: togglePlayCurrent,
      skip: skipAudio,
      stop: stopAudio,
    });
  }, [
    playingEpisode,
    isPlaying,
    currentTime,
    duration,
    feedMap,
    onActivePlaybackChange,
    togglePlayCurrent,
    skipAudio,
    stopAudio,
  ]);

  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  // Load <podcast:transcript> when switching to Transcript tab
  const handleLoadFeedTranscript = async (ep: RssEpisodeItem) => {
    if (ep.cachedTranscript && ep.cachedTranscript.length > 0) return;
    if (!ep.transcriptLinks || ep.transcriptLinks.length === 0) return;
    if (!isOnline) {
      setErrorMsg('You are offline. Transcripts load automatically while online and cache for offline viewing.');
      return;
    }
    setErrorMsg(null);
    setIsLoadingTranscript(true);
    try {
      const cues = await fetchAndCacheEpisodeTranscript(ep);
      setEpisodes((prev) =>
        prev.map((item) => (item.id === ep.id ? { ...item, cachedTranscript: cues } : item))
      );
      if (cues.length === 0) {
        setStatusMsg('Transcript file did not contain timed cues.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load transcript.');
    } finally {
      setIsLoadingTranscript(false);
    }
  };

  // Download or remove offline audio
  const handleToggleOfflineDownload = async (ep: RssEpisodeItem) => {
    setErrorMsg(null);
    if (ep.hasOfflineAudio) {
      await deleteRssOfflineAudio(ep.feedId, ep.id);
      setEpisodes((prev) =>
        prev.map((item) => (item.id === ep.id ? { ...item, hasOfflineAudio: false } : item))
      );
      setStatusMsg('Removed offline audio from local storage.');
      return;
    }
    if (!isOnline) {
      setErrorMsg('Reconnect to download this episode for offline listening.');
      return;
    }
    setIsDownloadingAudio(true);
    try {
      const blob = await downloadEpisodeAudioOffline(ep);
      setEpisodes((prev) =>
        prev.map((item) => (item.id === ep.id ? { ...item, hasOfflineAudio: true } : item))
      );
      setStatusMsg(`Saved offline (${(blob.size / (1024 * 1024)).toFixed(1)} MB) in IndexedDB.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Offline download failed.');
    } finally {
      setIsDownloadingAudio(false);
    }
  };

  // Toggle played / bookmarked
  const handleTogglePlayed = async (ep: RssEpisodeItem) => {
    const nextVal = !ep.played;
    await updateRssEpisode(ep.feedId, ep.id, { played: nextVal });
    setEpisodes((prev) => prev.map((i) => (i.id === ep.id ? { ...i, played: nextVal } : i)));
  };

  const handleToggleBookmarked = async (ep: RssEpisodeItem) => {
    const nextVal = !ep.bookmarked;
    await updateRssEpisode(ep.feedId, ep.id, { bookmarked: nextVal });
    setEpisodes((prev) => prev.map((i) => (i.id === ep.id ? { ...i, bookmarked: nextVal } : i)));
  };

  // Turn text-only post (or any episode) into AI Podcast via Studio
  const handleTurnIntoAiPodcast = async (ep: RssEpisodeItem) => {
    setErrorMsg(null);
    setIsPreparingAiPodcast(true);
    try {
      let sourceText = '';
      if (ep.cachedTranscript && ep.cachedTranscript.length > 0) {
        sourceText = ep.cachedTranscript.map((c) => c.text).join(' ');
      } else {
        sourceText = await resolveFullArticleText(ep);
      }
      onConvertToAiPodcast(ep.title, sourceText.slice(0, 20_000));
    } finally {
      setIsPreparingAiPodcast(false);
    }
  };

  // BYOK Gemini 4 Hydrogen Key Takeaways
  const handleGenerateTakeaways = async (ep: RssEpisodeItem) => {
    if (!geminiApiKey) {
      setErrorMsg('Add your BYOK Gemini API key in Settings to generate AI Key Takeaways.');
      return;
    }
    if (!isOnline) {
      setErrorMsg('Reconnect to generate AI Key Takeaways (already-generated takeaways remain available offline).');
      return;
    }
    setErrorMsg(null);
    setIsGeneratingTakeaways(true);
    try {
      const feedTitle = feedMap.get(ep.feedId)?.title || 'RSS Feed';
      const takeaways = await generateEpisodeTakeaways(ep, feedTitle, geminiApiKey);
      setEpisodes((prev) =>
        prev.map((i) => (i.id === ep.id ? { ...i, aiTakeaways: takeaways } : i))
      );
      setDetailTab('takeaways');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate AI Key Takeaways.');
    } finally {
      setIsGeneratingTakeaways(false);
    }
  };

  // BYOK Gemini Transcribe 1
  const handleTranscribeGemini = async (ep: RssEpisodeItem) => {
    if (!geminiApiKey) {
      setErrorMsg('Add your BYOK Gemini API key in Settings to transcribe episodes with Gemini.');
      return;
    }
    if (!isOnline) {
      setErrorMsg('Reconnect to transcribe audio with Gemini.');
      return;
    }
    setErrorMsg(null);
    setIsTranscribingGemini(true);
    try {
      const cues = await transcribeEpisodeWithGemini(ep, geminiApiKey);
      setEpisodes((prev) =>
        prev.map((i) => (i.id === ep.id ? { ...i, cachedTranscript: cues, hasOfflineAudio: true } : i))
      );
      setDetailTab('transcript');
      setStatusMsg(`Transcribed ${cues.length} timestamped segments with Gemini Transcribe 1.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gemini transcription failed.');
    } finally {
      setIsTranscribingGemini(false);
    }
  };

  // Reflect in Solis
  const handleReflect = (ep: RssEpisodeItem) => {
    const feedTitle = feedMap.get(ep.feedId)?.title || 'RSS Podcast';
    const quoteText =
      ep.aiTakeaways?.reflectionPrompt ||
      ep.aiTakeaways?.summary ||
      ep.summaryText.slice(0, 420) ||
      ep.title;

    if (appOrigin === 'solis' && onStartFollowUpDraft) {
      onStartFollowUpDraft(
        `Reflection: ${ep.title}`,
        `Source: ${feedTitle} — ${ep.title}${ep.link ? `\nLink: ${ep.link}` : ''}\n\n${quoteText}`
      );
      return;
    }
    if (onReflectInSolis) {
      onReflectInSolis({
        bookTitle: `${feedTitle}: ${ep.title}`,
        quoteText,
        source: 'wisdom',
      });
    }
  };

  // Save to Vault (Obsidian Markdown)
  const handleSaveVault = async (ep: RssEpisodeItem) => {
    const md = buildRssEpisodeMarkdown(feedMap.get(ep.feedId), ep);
    if (onSaveToVault) {
      await onSaveToVault(`RSS — ${ep.title}`, md);
      setVaultSavedNotice(true);
      setTimeout(() => setVaultSavedNotice(false), 2500);
      return;
    }
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ep.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60) || 'rss-episode'}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Active transcript cue index for highlighting while playing
  const activeCueIndex = useMemo(() => {
    if (!selectedEpisode?.cachedTranscript || playingEpisodeId !== selectedEpisode.id) return -1;
    return selectedEpisode.cachedTranscript.findIndex(
      (c) => currentTime >= c.startSec && currentTime <= (c.endSec || c.startSec + 6)
    );
  }, [selectedEpisode, playingEpisodeId, currentTime]);

  return (
    <div className="flex flex-col h-full min-h-0 gap-4">
      {/* Hidden persistent audio element for external RSS streams & offline blobs */}
      <audio
        ref={audioRef}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => {
          setIsPlaying(false);
          if (playingEpisode && audioRef.current) {
            void persistPosition(playingEpisode, audioRef.current.currentTime || 0);
          }
        }}
        onTimeUpdate={() => {
          const audio = audioRef.current;
          if (!audio) return;
          const t = audio.currentTime || 0;
          setCurrentTime(t);
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setDuration(audio.duration);
          }
          if (playingEpisode && Math.abs(t - lastSavedPosRef.current) >= 5) {
            lastSavedPosRef.current = t;
            void persistPosition(playingEpisode, t);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          if (playingEpisode) {
            void persistPosition(playingEpisode, 0, true);
          }
          if (sleepAtEpisodeEnd) {
            setSleepAtEpisodeEnd(false);
            setStatusMsg('Sleep timer stopped at end of episode.');
          }
        }}
        onError={() => {
          setIsPlaying(false);
          setErrorMsg(
            !isOnline
              ? 'Offline — download this episode while online to play it without internet.'
              : 'Could not stream this audio URL directly. Try downloading it offline.'
          );
        }}
      />

      {/* Top Follow Bar + Controls */}
      <div className="rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Rss className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            <span className="text-sm font-semibold text-[var(--text-normal)]">
              Follow Podcast RSS &amp; Website Feeds
            </span>
            {!isOnline && (
              <span
                data-testid="rss-offline-badge"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30"
              >
                <WifiOff className="w-3 h-3" aria-hidden="true" />
                Offline — showing cached episodes
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--bg-tertiary)] text-[var(--text-muted)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={prefs.autoRefreshOnOpen}
                onChange={handleToggleAutoRefresh}
                className="accent-[var(--accent)]"
              />
              <span>Auto-retrieve</span>
            </label>

            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={isRefreshingAll || feeds.length === 0 || !isOnline}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--bg-primary)] text-[var(--text-normal)] border border-[var(--border-subtle)] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingAll ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>

            <input
              ref={opmlInputRef}
              type="file"
              accept=".opml,.xml,text/xml,application/xml"
              onChange={handleOpmlImport}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => opmlInputRef.current?.click()}
              disabled={!isOnline || isRefreshingAll}
              title="Import subscriptions from OPML"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--bg-primary)] text-[var(--text-muted)] hover:text-[var(--text-normal)] border border-[var(--border-subtle)] disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Import OPML</span>
            </button>

            {feeds.length > 0 && (
              <button
                type="button"
                onClick={handleOpmlExport}
                title="Export subscriptions as OPML 2.0"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-tertiary)] hover:bg-[var(--bg-primary)] text-[var(--text-muted)] hover:text-[var(--text-normal)] border border-[var(--border-subtle)]"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export OPML</span>
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleFollowSubmit} className="flex gap-2">
          <input
            type="url"
            value={feedInput}
            onChange={(e) => setFeedInput(e.target.value)}
            placeholder="Paste any podcast RSS URL (e.g. omnycontent.com/.../podcast.rss) or website/Substack URL…"
            aria-label="Website or RSS feed URL"
            data-testid="rss-follow-input"
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs text-[var(--text-normal)] placeholder:text-[var(--text-faint)] focus:outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={isFollowing || !feedInput.trim() || !isOnline}
            data-testid="rss-follow-submit"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 shrink-0"
          >
            {isFollowing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Follow</span>
          </button>
        </form>

        {errorMsg && (
          <div className="text-xs px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400">
            {errorMsg}
          </div>
        )}
        {statusMsg && !errorMsg && (
          <div className="text-xs px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
            {statusMsg}
          </div>
        )}

        {/* Subscribed Feeds Pill Strip */}
        {feeds.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => handleSelectFeedPill('all')}
              className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                selectedFeedId === 'all'
                  ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                  : 'bg-[var(--bg-primary)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-normal)]'
              }`}
            >
              All Feeds ({episodes.length})
              {totalUnread > 0 && (
                <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-white/20 text-[10px]">
                  {totalUnread} new
                </span>
              )}
            </button>
            {feeds.map((feed) => {
              const unread = unreadByFeed.get(feed.id) || 0;
              const active = selectedFeedId === feed.id;
              return (
                <div
                  key={feed.id}
                  className={`shrink-0 inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-full text-xs border transition ${
                    active
                      ? 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/50 font-medium'
                      : 'bg-[var(--bg-primary)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-normal)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectFeedPill(feed.id)}
                    className="inline-flex items-center gap-1.5 max-w-[180px]"
                  >
                    {feed.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={feed.imageUrl}
                        alt=""
                        className="w-4 h-4 rounded-full object-cover shrink-0"
                        loading="lazy"
                      />
                    ) : (
                      <Rss className="w-3 h-3 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{feed.title}</span>
                    {unread > 0 && (
                      <span className="px-1.5 rounded-full bg-[var(--accent)] text-white text-[10px] font-semibold">
                        {unread}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRefreshSingle(feed)}
                    disabled={!isOnline || refreshingFeedId === feed.id}
                    aria-label={`Refresh ${feed.title}`}
                    title="Refresh feed"
                    className="p-0.5 rounded-full hover:bg-[var(--bg-tertiary)] disabled:opacity-40"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${refreshingFeedId === feed.id ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUnfollowFeed(feed)}
                    aria-label={`Unfollow ${feed.title}`}
                    title="Unfollow feed"
                    className="p-0.5 rounded-full hover:bg-rose-500/20 hover:text-rose-400"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Empty State */}
      {isLoaded && feeds.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-8 rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-secondary)]/40">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] flex items-center justify-center mb-3">
            <Rss className="w-6 h-6" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-semibold text-[var(--text-normal)] mb-1">
            Follow any Podcast RSS or Website Feed
          </h3>
          <p className="text-xs text-[var(--text-muted)] max-w-md leading-relaxed">
            Paste a podcast RSS link (Omny Studio, Apple, Substack, Libsyn) to stream or download episodes offline with synced transcripts — or follow any blog/Substack site and turn posts into AI podcasts in 1 tap.
          </p>
        </div>
      ) : (
        /* Split Master-Detail View */
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Episode List (Left) */}
          <div className="lg:col-span-5 flex flex-col min-h-0 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] overflow-hidden">
            <div className="p-2.5 border-b border-[var(--border-subtle)] flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  className="w-3.5 h-3.5 text-[var(--text-faint)] absolute left-2.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter episodes…"
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs text-[var(--text-normal)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <button
                type="button"
                onClick={() => setOnlyBookmarked((v) => !v)}
                title="Show bookmarked only"
                className={`p-1.5 rounded-lg border text-xs ${
                  onlyBookmarked
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                    : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setOnlyOffline((v) => !v)}
                title="Show offline-downloaded only"
                className={`p-1.5 rounded-lg border text-xs ${
                  onlyOffline
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                    : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
              {visibleEpisodes.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--text-faint)]">
                  No episodes match your current filter.
                </div>
              ) : (
                visibleEpisodes.map((ep) => {
                  const feed = feedMap.get(ep.feedId);
                  const isSelected = selectedEpisode?.id === ep.id;
                  const isThisPlaying = playingEpisodeId === ep.id && isPlaying;
                  const isNew = !ep.played && ep.pubDateMs > (feed?.lastSeenEpisodeAt || 0);
                  return (
                    <div
                      key={ep.id}
                      onClick={() => {
                        setSelectedEpisodeId(ep.id);
                        setDetailTab('notes');
                      }}
                      className={`p-3 cursor-pointer transition flex items-start gap-2.5 ${
                        isSelected
                          ? 'bg-[var(--accent)]/10 border-l-2 border-l-[var(--accent)]'
                          : 'hover:bg-[var(--bg-tertiary)]/50'
                      }`}
                    >
                      {ep.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={ep.imageUrl}
                          alt=""
                          className="w-10 h-10 rounded-xl object-cover shrink-0 border border-[var(--border-subtle)]"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-[var(--bg-tertiary)] flex items-center justify-center shrink-0 text-[var(--text-muted)]">
                          {ep.audioUrl ? (
                            <Headphones className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <FileText className="w-4 h-4" aria-hidden="true" />
                          )}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {isNew && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0"
                              title="New"
                            />
                          )}
                          <h4
                            className={`text-xs font-semibold truncate ${
                              ep.played ? 'text-[var(--text-muted)]' : 'text-[var(--text-normal)]'
                            }`}
                          >
                            {ep.title}
                          </h4>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-faint)]">
                          <span className="truncate max-w-[140px]">{feed?.title}</span>
                          <span>·</span>
                          <span>{fmtDate(ep.pubDateMs)}</span>
                          {ep.durationSec ? (
                            <>
                              <span>·</span>
                              <span>{fmtSec(ep.durationSec)}</span>
                            </>
                          ) : null}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {ep.hasOfflineAudio && (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-medium">
                              Offline
                            </span>
                          )}
                          {!ep.audioUrl && (
                            <span className="px-1.5 py-0.2 rounded bg-violet-500/15 text-violet-400 text-[10px] font-medium">
                              Article
                            </span>
                          )}
                          {ep.transcriptLinks && ep.transcriptLinks.length > 0 && (
                            <span className="px-1.5 py-0.2 rounded bg-sky-500/15 text-sky-400 text-[10px] font-medium">
                              Transcript
                            </span>
                          )}
                          {ep.playbackPositionSec && ep.playbackPositionSec > 5 && !ep.played ? (
                            <span className="text-[10px] text-[var(--accent)]">
                              Resume {fmtSec(ep.playbackPositionSec)}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {ep.audioUrl && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void loadAndPlayEpisode(ep);
                          }}
                          aria-label={isThisPlaying ? `Pause ${ep.title}` : `Play ${ep.title}`}
                          className="p-2 rounded-xl bg-[var(--bg-primary)] hover:bg-[var(--accent)] hover:text-white text-[var(--text-normal)] border border-[var(--border-subtle)] shrink-0"
                        >
                          {isThisPlaying ? (
                            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Episode Detail & Player (Right) */}
          <div className="lg:col-span-7 flex flex-col min-h-0 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] overflow-hidden">
            {!selectedEpisode ? (
              <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-faint)] p-6">
                Select an episode or post to listen, read transcripts, or reflect in Solis.
              </div>
            ) : (
              <>
                {/* Episode Header */}
                <div className="p-4 border-b border-[var(--border-subtle)] space-y-3">
                  <div className="flex items-start gap-3">
                    {selectedEpisode.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={selectedEpisode.imageUrl}
                        alt=""
                        className="w-14 h-14 rounded-2xl object-cover shrink-0 border border-[var(--border-subtle)]"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-medium text-[var(--accent)] truncate">
                        {selectedFeed?.title || 'RSS Feed'}
                        {selectedEpisode.author ? ` · ${selectedEpisode.author}` : ''}
                      </div>
                      <h3 className="text-sm font-bold text-[var(--text-normal)] leading-snug mt-0.5">
                        {selectedEpisode.title}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-faint)]">
                        <span>{fmtDate(selectedEpisode.pubDateMs)}</span>
                        {selectedEpisode.durationSec ? (
                          <span>· {fmtSec(selectedEpisode.durationSec)}</span>
                        ) : null}
                        {selectedEpisode.link && (
                          <a
                            href={selectedEpisode.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-[var(--accent)] hover:underline"
                          >
                            <span>Source</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleTogglePlayed(selectedEpisode)}
                        title={selectedEpisode.played ? 'Mark as unplayed' : 'Mark as played'}
                        className={`p-1.5 rounded-lg border ${
                          selectedEpisode.played
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                            : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleBookmarked(selectedEpisode)}
                        title={selectedEpisode.bookmarked ? 'Remove bookmark' : 'Bookmark episode'}
                        className={`p-1.5 rounded-lg border ${
                          selectedEpisode.bookmarked
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                            : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        <Bookmark className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Native Audio Player Controls (when audio enclosure exists) */}
                  {selectedEpisode.audioUrl && (
                    <div className="rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] p-3 space-y-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void loadAndPlayEpisode(selectedEpisode)}
                          className="p-2.5 rounded-xl bg-[var(--accent)] text-white hover:opacity-90 shrink-0"
                          aria-label={
                            playingEpisodeId === selectedEpisode.id && isPlaying ? 'Pause' : 'Play'
                          }
                        >
                          {playingEpisodeId === selectedEpisode.id && isPlaying ? (
                            <Pause className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Play className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => skipAudio(-15)}
                          disabled={playingEpisodeId !== selectedEpisode.id}
                          aria-label="Rewind 15 seconds"
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] disabled:opacity-40"
                        >
                          <RotateCcw className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => skipAudio(15)}
                          disabled={playingEpisodeId !== selectedEpisode.id}
                          aria-label="Forward 15 seconds"
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] disabled:opacity-40"
                        >
                          <RotateCw className="w-4 h-4" aria-hidden="true" />
                        </button>

                        <div className="flex-1 min-w-0 flex items-center gap-2">
                          <span className="text-[11px] tabular-nums text-[var(--text-muted)] w-10 text-right">
                            {fmtSec(
                              playingEpisodeId === selectedEpisode.id
                                ? currentTime
                                : selectedEpisode.playbackPositionSec || 0
                            )}
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={
                              Math.max(
                                1,
                                playingEpisodeId === selectedEpisode.id
                                  ? duration || selectedEpisode.durationSec || 1
                                  : selectedEpisode.durationSec || 1
                              )
                            }
                            value={
                              playingEpisodeId === selectedEpisode.id
                                ? currentTime
                                : selectedEpisode.playbackPositionSec || 0
                            }
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              if (playingEpisodeId === selectedEpisode.id && audioRef.current) {
                                audioRef.current.currentTime = val;
                                setCurrentTime(val);
                              } else {
                                void loadAndPlayEpisode(selectedEpisode, val);
                              }
                            }}
                            aria-label="Episode seek bar"
                            className="flex-1 accent-[var(--accent)]"
                          />
                          <span className="text-[11px] tabular-nums text-[var(--text-faint)] w-10">
                            {fmtSec(
                              playingEpisodeId === selectedEpisode.id
                                ? duration || selectedEpisode.durationSec
                                : selectedEpisode.durationSec
                            )}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={handleCycleSpeed}
                          title="Playback speed"
                          className="px-2 py-1 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-normal)]"
                        >
                          {playbackRate}×
                        </button>
                      </div>

                      {/* Sleep timer & offline indicator row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)] text-[11px]">
                        <div className="flex items-center gap-1 text-[var(--text-muted)]">
                          <Moon className="w-3 h-3" aria-hidden="true" />
                          <span>Sleep:</span>
                          {SLEEP_OPTIONS.map((opt) => {
                            const active =
                              (opt.minutes === 0 && !sleepEndAtMs && !sleepAtEpisodeEnd) ||
                              (opt.minutes === -1 && sleepAtEpisodeEnd) ||
                              (opt.minutes > 0 && sleepRemainingMin !== null && sleepEndAtMs !== null);
                            return (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() => selectSleepTimer(opt.minutes)}
                                className={`px-1.5 py-0.5 rounded ${
                                  active && (opt.minutes <= 0 || opt.minutes === sleepRemainingMin)
                                    ? 'bg-[var(--accent)]/20 text-[var(--accent)] font-semibold'
                                    : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-faint)]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                          {sleepRemainingMin !== null && (
                            <span className="text-[var(--accent)] ml-1">({sleepRemainingMin}m left)</span>
                          )}
                        </div>

                        <span className="text-[var(--text-faint)] inline-flex items-center gap-1">
                          <Volume2 className="w-3 h-3" aria-hidden="true" />
                          {selectedEpisode.hasOfflineAudio ? 'Playing from IndexedDB offline cache' : 'Streaming HTTPS'}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Action Bar */}
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {selectedEpisode.audioUrl && (
                      <button
                        type="button"
                        onClick={() => handleToggleOfflineDownload(selectedEpisode)}
                        disabled={isDownloadingAudio}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-medium ${
                          selectedEpisode.hasOfflineAudio
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                            : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-normal)] hover:border-[var(--accent)]'
                        }`}
                      >
                        {isDownloadingAudio ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{selectedEpisode.hasOfflineAudio ? 'Offline Ready' : 'Download Offline'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleTurnIntoAiPodcast(selectedEpisode)}
                      disabled={isPreparingAiPodcast}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-violet-500/15 border border-violet-500/30 text-violet-300 hover:bg-violet-500/25 font-medium"
                    >
                      {isPreparingAiPodcast ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Turn into AI Podcast</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleReflect(selectedEpisode)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] hover:border-[var(--accent)] font-medium"
                    >
                      <Feather className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                      <span>Reflect in Solis</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSaveVault(selectedEpisode)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] hover:border-[var(--accent)] font-medium"
                    >
                      {vaultSavedNotice ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{vaultSavedNotice ? 'Saved to Vault' : 'Save to Vault'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleGenerateTakeaways(selectedEpisode)}
                      disabled={isGeneratingTakeaways || !isOnline}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-normal)] hover:border-[var(--accent)] font-medium disabled:opacity-50"
                    >
                      {isGeneratingTakeaways ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                      )}
                      <span>AI Takeaways</span>
                    </button>
                  </div>
                </div>

                {/* Detail Tabs */}
                <div className="px-4 pt-2 border-b border-[var(--border-subtle)] flex items-center gap-4 text-xs">
                  {(
                    [
                      { id: 'notes', label: 'Show Notes' },
                      {
                        id: 'transcript',
                        label: `Transcript${selectedEpisode.cachedTranscript?.length ? ` (${selectedEpisode.cachedTranscript.length})` : ''}`,
                      },
                      {
                        id: 'takeaways',
                        label: `AI Takeaways${selectedEpisode.aiTakeaways ? ' ✓' : ''}`,
                      },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setDetailTab(t.id);
                        if (t.id === 'transcript') {
                          void handleLoadFeedTranscript(selectedEpisode);
                        }
                      }}
                      className={`pb-2 border-b-2 font-medium transition ${
                        detailTab === t.id
                          ? 'border-[var(--accent)] text-[var(--accent)]'
                          : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* Detail Body */}
                <div className="flex-1 overflow-y-auto p-4">
                  {detailTab === 'notes' && renderSafeShowNotes(selectedEpisode.summaryText)}

                  {detailTab === 'transcript' && (
                    <div className="space-y-3">
                      {isLoadingTranscript ? (
                        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] py-6 justify-center">
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>Loading &amp; caching episode transcript…</span>
                        </div>
                      ) : selectedEpisode.cachedTranscript && selectedEpisode.cachedTranscript.length > 0 ? (
                        <div className="space-y-1.5">
                          {selectedEpisode.cachedTranscript.map((cue: RssTranscriptCue, idx: number) => {
                            const active = idx === activeCueIndex;
                            return (
                              <button
                                key={`${cue.startSec}-${idx}`}
                                type="button"
                                onClick={() => void loadAndPlayEpisode(selectedEpisode, cue.startSec)}
                                className={`w-full text-left px-2.5 py-1.5 rounded-xl transition flex items-start gap-2 text-xs ${
                                  active
                                    ? 'bg-[var(--accent)]/15 border border-[var(--accent)]/40 text-[var(--text-normal)]'
                                    : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)]'
                                }`}
                              >
                                <span className="tabular-nums text-[10px] font-semibold text-[var(--accent)] shrink-0 pt-0.5 w-10">
                                  {fmtSec(cue.startSec)}
                                </span>
                                <span className="leading-relaxed">
                                  {cue.speaker && (
                                    <strong className="text-[var(--text-normal)] mr-1">{cue.speaker}:</strong>
                                  )}
                                  {cue.text}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-center py-6 space-y-3">
                          <p className="text-xs text-[var(--text-muted)]">
                            {selectedEpisode.transcriptLinks && selectedEpisode.transcriptLinks.length > 0
                              ? 'Transcript available from feed.'
                              : 'This episode does not include a publisher transcript.'}
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            {selectedEpisode.transcriptLinks && selectedEpisode.transcriptLinks.length > 0 && (
                              <button
                                type="button"
                                onClick={() => void handleLoadFeedTranscript(selectedEpisode)}
                                disabled={!isOnline}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent)] text-white text-xs font-medium disabled:opacity-50"
                              >
                                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Load Feed Transcript</span>
                              </button>
                            )}
                            {selectedEpisode.audioUrl && (
                              <button
                                type="button"
                                onClick={() => void handleTranscribeGemini(selectedEpisode)}
                                disabled={isTranscribingGemini || !isOnline}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-normal)] hover:border-[var(--accent)] disabled:opacity-50"
                              >
                                {isTranscribingGemini ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Mic className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                                )}
                                <span>Transcribe with Gemini (BYOK, &lt;20 MB)</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {detailTab === 'takeaways' && (
                    <div className="space-y-3">
                      {selectedEpisode.aiTakeaways ? (
                        <div className="space-y-3 text-xs">
                          <p className="leading-relaxed text-[var(--text-normal)]">
                            {selectedEpisode.aiTakeaways.summary}
                          </p>
                          {selectedEpisode.aiTakeaways.keyPoints.length > 0 && (
                            <ul className="space-y-1.5 list-disc pl-5 text-[var(--text-normal)]">
                              {selectedEpisode.aiTakeaways.keyPoints.map((pt, i) => (
                                <li key={i} className="leading-relaxed">
                                  {pt}
                                </li>
                              ))}
                            </ul>
                          )}
                          <div className="rounded-xl bg-[var(--accent)]/10 border border-[var(--accent)]/30 p-3 space-y-2">
                            <div className="font-semibold text-[var(--accent)]">Reflection Prompt</div>
                            <p className="text-[var(--text-normal)] leading-relaxed">
                              {selectedEpisode.aiTakeaways.reflectionPrompt}
                            </p>
                            <button
                              type="button"
                              onClick={() => handleReflect(selectedEpisode)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-semibold"
                            >
                              <Feather className="w-3 h-3" aria-hidden="true" />
                              <span>Write Reflection in Solis</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="text-center py-6 space-y-2.5">
                          <p className="text-xs text-[var(--text-muted)]">
                            Generate a crisp synthesis, key points, and Solis reflection prompt using your BYOK Gemini 4 Hydrogen key.
                          </p>
                          <button
                            type="button"
                            onClick={() => handleGenerateTakeaways(selectedEpisode)}
                            disabled={isGeneratingTakeaways || !isOnline}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold disabled:opacity-50"
                          >
                            {isGeneratingTakeaways ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>Generate AI Takeaways</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
