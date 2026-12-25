'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Headphones,
  Sparkles,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Download,
  FileText,
  Trash2,
  Plus,
  ShieldCheck,
  Volume2,
  Loader2,
  Edit3,
  Check,
  Feather,
  X,
  Users,
  Rss,
} from 'lucide-react';
import { Book, BookHighlight } from '@/types/book';
import {
  PodcastAppOrigin,
  PodcastEpisode,
  PodcastFormat,
  PodcastLength,
  PodcastTurn,
  WritingEntry,
} from '@/types/writing';
import {
  FORMAT_META,
  buildPodcastMarkdownExport,
  filterSpoilerFreeHighlights,
  generatePodcastEpisode,
} from '@/lib/audio/podcastScriptService';
import {
  PODCAST_VOICES,
  SynthesizeWavProgress,
  WebSpeechEpisodeController,
  createWebSpeechEpisodePlayer,
  synthesizePodcastWav,
} from '@/lib/audio/podcastAudio';
import { getPodcastAudioBlob, savePodcastAudioBlob } from '@/lib/storage/idb';
import { SolisReflectionPayload } from '@/lib/appLinks';
import { RssFeedsPanel } from './RssFeedsPanel';

export interface PodcastSeedRequest {
  nonce: number;
  format?: PodcastFormat;
  draft?: { id: string; title: string; content: string };
  bookIds?: string[];
  highlightIds?: string[];
}

interface PodcastStudioViewProps {
  appOrigin: PodcastAppOrigin;
  episodes: PodcastEpisode[];
  onSaveEpisode: (ep: PodcastEpisode) => Promise<void>;
  onDeleteEpisode: (episodeId: string) => Promise<void>;
  /** Solis inputs */
  writingEntries?: WritingEntry[];
  /** Lunaris / shared inputs */
  books?: Book[];
  highlights?: BookHighlight[];
  /** Optional BYOK Gemini API key */
  geminiApiKey?: string;
  /** Optional pre-seeded request from toolbar / BookDetails / HighlightsHub */
  seedRequest?: PodcastSeedRequest | null;
  /** Solis: start a follow-up draft from a selected prompt */
  onStartFollowUpDraft?: (title: string, promptText: string) => void;
  /** Lunaris: open a reflection in Solis from a briefing */
  onReflectInSolis?: (payload: SolisReflectionPayload) => void;
  /** Optional: save an RSS episode / briefing as an Obsidian Vault note */
  onSaveToVault?: (title: string, markdown: string) => Promise<void> | void;
  /** Lunaris: notify parent when an episode is playing so persistent mini-player can stay synced */
  onActivePlaybackChange?: (payload: {
    episode: PodcastEpisode;
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    activeTurnText: string;
    togglePlay: () => void;
    skip: (deltaSec: number) => void;
    stop: () => void;
  } | null) => void;
}

const SPEED_OPTIONS = [0.8, 1.0, 1.25, 1.5, 2.0] as const;

function formatSec(sec?: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export const PodcastStudioView: React.FC<PodcastStudioViewProps> = ({
  appOrigin,
  episodes,
  onSaveEpisode,
  onDeleteEpisode,
  writingEntries = [],
  books = [],
  highlights = [],
  geminiApiKey,
  seedRequest,
  onStartFollowUpDraft,
  onReflectInSolis,
  onSaveToVault,
  onActivePlaybackChange,
}) => {
  const isSolis = appOrigin === 'solis';
  const [studioTab, setStudioTab] = useState<'studio' | 'feeds'>('studio');
  const [rssUnreadCount, setRssUnreadCount] = useState<number>(0);
  const availableFormats: PodcastFormat[] = isSolis
    ? ['deep-dive', 'solo-essay', 'socratic']
    : ['previously-on', 'book-club'];

  // Composer state
  const [format, setFormat] = useState<PodcastFormat>(isSolis ? 'deep-dive' : 'previously-on');
  const [length, setLength] = useState<PodcastLength>('short');
  const [hostAVoice, setHostAVoice] = useState<string>(isSolis ? 'Kore' : 'Zephyr');
  const [hostBVoice, setHostBVoice] = useState<string>('Puck');
  const [autoRenderAudio, setAutoRenderAudio] = useState(false);

  // Compact user-selectable sources (never auto-dump everything!)
  const [activeSeedDraft, setActiveSeedDraft] = useState<{ id: string; title: string; content: string } | null>(null);
  const [includeSeedDraft, setIncludeSeedDraft] = useState(true);
  const [selectedEntryIds, setSelectedEntryIds] = useState<string[]>([]);
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>(() =>
    !isSolis && books[0] ? [books[0].id] : []
  );
  const [selectedHighlightIds, setSelectedHighlightIds] = useState<string[]>([]);
  const [showHighlightPicker, setShowHighlightPicker] = useState(false);

  // Generation / Rendering status
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [renderProgress, setRenderProgress] = useState<SynthesizeWavProgress | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);

  // Library filter ("All · Lunaris · Solis", defaults to current app)
  const [originFilter, setOriginFilter] = useState<'all' | 'solis' | 'lunaris'>(appOrigin);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | null>(
    () => episodes.find((e) => e.appOrigin === appOrigin)?.id || episodes[0]?.id || null
  );
  const [editingTurnId, setEditingTurnId] = useState<string | null>(null);
  const [selectedPromptIdx, setSelectedPromptIdx] = useState<number>(0);

  // Playback state (HTML5 Audio for WAV OR Web Speech API fallback)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const webSpeechRef = useRef<WebSpeechEpisodeController | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackMode, setPlaybackMode] = useState<'wav' | 'speech'>('wav');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState<number>(1.0);
  const [activeTurnIdx, setActiveTurnIdx] = useState<number>(0);

  // Apply incoming seedRequest during render (React 19 recommended pattern — avoids cascading effect renders)
  const [prevSeedNonce, setPrevSeedNonce] = useState<number>(0);
  if (seedRequest && seedRequest.nonce !== prevSeedNonce) {
    setPrevSeedNonce(seedRequest.nonce);
    if (seedRequest.format) setFormat(seedRequest.format);
    if (seedRequest.draft) {
      setActiveSeedDraft(seedRequest.draft);
      setIncludeSeedDraft(true);
    }
    if (seedRequest.bookIds && seedRequest.bookIds.length > 0) {
      setSelectedBookIds(seedRequest.bookIds.slice(0, 3));
    }
    if (seedRequest.highlightIds && seedRequest.highlightIds.length > 0) {
      setSelectedHighlightIds(seedRequest.highlightIds.slice(0, 5));
      setShowHighlightPicker(true);
    }
    setStatusMessage('Sources loaded — review your selected items below and tap Generate Script & Insights.');
  }

  const filteredEpisodes = useMemo(() => {
    if (originFilter === 'all') return episodes;
    return episodes.filter((ep) => ep.appOrigin === originFilter);
  }, [episodes, originFilter]);

  const activeEpisode = useMemo(() => {
    return (
      episodes.find((ep) => ep.id === selectedEpisodeId) ||
      filteredEpisodes[0] ||
      null
    );
  }, [episodes, filteredEpisodes, selectedEpisodeId]);

  // Candidate highlights scoped to selected books (for Lunaris) or recent highlights (for Solis)
  const suggestedHighlights = useMemo(() => {
    if (!isSolis && selectedBookIds.length > 0) {
      if (format === 'previously-on') {
        const targetBook = books.find((b) => b.id === selectedBookIds[0]);
        if (targetBook) {
          return filterSpoilerFreeHighlights(targetBook, highlights).allowed.slice(0, 8);
        }
      }
      return highlights
        .filter((h) => selectedBookIds.includes(h.bookId))
        .slice(0, 8);
    }
    return highlights.slice(0, 8);
  }, [isSolis, format, selectedBookIds, books, highlights]);

  // Reset playback state when activeEpisode switches (React 19 render-time adjustment)
  const activeEpisodeId = activeEpisode?.id ?? null;
  const activeEpisodeHasAudio = Boolean(activeEpisode?.hasLocalAudio);
  const activeEpisodeDuration = activeEpisode?.durationSec || 0;
  const [prevEpisodeKey, setPrevEpisodeKey] = useState<string | null>(activeEpisodeId);
  if (activeEpisodeId !== prevEpisodeKey) {
    setPrevEpisodeKey(activeEpisodeId);
    setIsPlaying(false);
    setCurrentTime(0);
    setActiveTurnIdx(0);
    setSelectedPromptIdx(0);
    setDuration(activeEpisodeDuration);
    if (!activeEpisodeId) {
      setAudioUrl(null);
      setPlaybackMode('speech');
    }
  }

  // Load local WAV blob asynchronously whenever activeEpisode changes
  useEffect(() => {
    let revokedUrl: string | null = null;
    let cancelled = false;
    webSpeechRef.current?.stop();

    if (!activeEpisodeId) return;

    void getPodcastAudioBlob(activeEpisodeId).then((blob) => {
      if (cancelled) return;
      if (blob) {
        const url = URL.createObjectURL(blob);
        revokedUrl = url;
        setAudioUrl(url);
        setPlaybackMode('wav');
      } else {
        setAudioUrl(null);
        setPlaybackMode('speech');
      }
    });

    return () => {
      cancelled = true;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [activeEpisodeId, activeEpisodeHasAudio]);

  // Derive active turn index for WAV playback without setState in an effect
  const displayTurnIdx = useMemo(() => {
    if (playbackMode !== 'wav' || !activeEpisode) return activeTurnIdx;
    const idx = activeEpisode.turns.findIndex(
      (t) =>
        typeof t.startTime === 'number' &&
        typeof t.endTime === 'number' &&
        currentTime >= t.startTime &&
        currentTime <= t.endTime + 0.35
    );
    return idx >= 0 ? idx : activeTurnIdx;
  }, [currentTime, playbackMode, activeEpisode, activeTurnIdx]);

  const togglePlay = useCallback(() => {
    if (!activeEpisode) return;
    if (playbackMode === 'wav' && audioUrl && audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        audioRef.current.playbackRate = speed;
        void audioRef.current.play().catch(() => {});
        setIsPlaying(true);
      }
      return;
    }

    // Web Speech API fallback
    if (isPlaying) {
      webSpeechRef.current?.pause();
      setIsPlaying(false);
    } else {
      webSpeechRef.current?.stop();
      const ctrl = createWebSpeechEpisodePlayer(activeEpisode.turns, {
        onTurnChange: (idx) => setActiveTurnIdx(idx),
        onPlayingChange: (p) => setIsPlaying(p),
        onEnded: () => setIsPlaying(false),
      });
      ctrl.setRate(speed);
      webSpeechRef.current = ctrl;
      ctrl.playFrom(activeTurnIdx);
    }
  }, [activeEpisode, playbackMode, audioUrl, isPlaying, speed, activeTurnIdx]);

  const handleSkip = useCallback(
    (deltaSec: number) => {
      if (playbackMode === 'wav' && audioRef.current) {
        const next = Math.max(0, Math.min(duration || 0, audioRef.current.currentTime + deltaSec));
        audioRef.current.currentTime = next;
        setCurrentTime(next);
      } else if (activeEpisode) {
        const nextIdx = Math.max(
          0,
          Math.min(activeEpisode.turns.length - 1, activeTurnIdx + (deltaSec > 0 ? 1 : -1))
        );
        setActiveTurnIdx(nextIdx);
        if (isPlaying) webSpeechRef.current?.playFrom(nextIdx);
      }
    },
    [playbackMode, duration, activeEpisode, activeTurnIdx, isPlaying]
  );

  const handleStopAll = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    webSpeechRef.current?.stop();
    setIsPlaying(false);
    onActivePlaybackChange?.(null);
  }, [onActivePlaybackChange]);

  // MediaSession lockscreen controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !activeEpisode) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: activeEpisode.title,
        artist: `${activeEpisode.hostAName}${FORMAT_META[activeEpisode.format].twoHost ? ` & ${activeEpisode.hostBName}` : ''}`,
        album: activeEpisode.appOrigin === 'solis' ? 'Solis Audio Reflections' : 'Lunaris Audio Briefings',
      });
      navigator.mediaSession.setActionHandler('play', () => togglePlay());
      navigator.mediaSession.setActionHandler('pause', () => togglePlay());
      navigator.mediaSession.setActionHandler('seekbackward', () => handleSkip(-15));
      navigator.mediaSession.setActionHandler('seekforward', () => handleSkip(15));
    } catch {
      // MediaSession not supported in this context
    }
  }, [activeEpisode, togglePlay, handleSkip]);

  // Report playback state to parent mini-player (Lunaris)
  useEffect(() => {
    if (!onActivePlaybackChange) return;
    if (!activeEpisode || (!isPlaying && currentTime === 0)) return;
    const turnText = activeEpisode.turns[activeTurnIdx]?.text || '';
    onActivePlaybackChange({
      episode: activeEpisode,
      isPlaying,
      currentTime,
      duration,
      activeTurnText: turnText,
      togglePlay,
      skip: handleSkip,
      stop: handleStopAll,
    });
  }, [
    onActivePlaybackChange,
    activeEpisode,
    isPlaying,
    currentTime,
    duration,
    activeTurnIdx,
    togglePlay,
    handleSkip,
    handleStopAll,
  ]);

  const handleRenderAudio = useCallback(
    async (episode: PodcastEpisode) => {
      if (!geminiApiKey?.trim()) {
        setErrorMessage('Add your personal Gemini API key in Settings to render downloadable .wav audio (or tap Play with Device Voice below).');
        return;
      }
      setErrorMessage(null);
      const controller = new AbortController();
      renderAbortRef.current = controller;
      setRenderProgress({ completedTurns: 0, totalTurns: episode.turns.length, statusMessage: 'Starting audio synthesis…' });

      try {
        const { blob, durationSec, timedTurns } = await synthesizePodcastWav(episode, geminiApiKey, {
          onProgress: (p) => setRenderProgress(p),
          signal: controller.signal,
        });
        await savePodcastAudioBlob(episode.id, blob);
        const updated: PodcastEpisode = {
          ...episode,
          turns: timedTurns,
          durationSec,
          hasLocalAudio: true,
          updatedAt: Date.now(),
        };
        await onSaveEpisode(updated);
        const nextUrl = URL.createObjectURL(blob);
        setAudioUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return nextUrl;
        });
        setPlaybackMode('wav');
        setDuration(durationSec);
        setStatusMessage(`Rendered ${formatSec(durationSec)} podcast audio (.wav) and cached locally in IndexedDB.`);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          setStatusMessage('Audio rendering cancelled.');
        } else {
          setErrorMessage((err as Error)?.message || 'Failed to render podcast audio.');
        }
      } finally {
        renderAbortRef.current = null;
        setRenderProgress(null);
      }
    },
    [geminiApiKey, onSaveEpisode]
  );

  const handleGenerateScript = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsGeneratingScript(true);

    try {
      const chosenDrafts: Array<{ id: string; title: string; content: string }> = [];
      if (activeSeedDraft && includeSeedDraft) {
        chosenDrafts.push(activeSeedDraft);
      }
      if (isSolis) {
        for (const id of selectedEntryIds) {
          const entry = writingEntries.find((e) => e.id === id);
          if (entry && !chosenDrafts.some((d) => d.id === entry.id)) {
            chosenDrafts.push({ id: entry.id, title: entry.title, content: entry.content });
          }
        }
        // Fallback: if nothing explicitly checked, use the most recent entry
        if (chosenDrafts.length === 0 && writingEntries[0]) {
          chosenDrafts.push({
            id: writingEntries[0].id,
            title: writingEntries[0].title,
            content: writingEntries[0].content,
          });
        }
      }

      const chosenBooks = !isSolis
        ? books.filter((b) => selectedBookIds.includes(b.id)).slice(0, format === 'previously-on' ? 1 : 3)
        : [];
      if (!isSolis && chosenBooks.length === 0 && chosenDrafts.length === 0 && books[0]) {
        chosenBooks.push(books[0]);
      }

      const chosenHighlights = highlights.filter((h) => selectedHighlightIds.includes(h.id));

      const ep = await generatePodcastEpisode({
        appOrigin,
        format,
        length,
        drafts: chosenDrafts,
        books: chosenBooks,
        highlights: chosenHighlights,
        hostAVoice,
        hostBVoice,
        apiKey: geminiApiKey,
      });

      await onSaveEpisode(ep);
      setSelectedEpisodeId(ep.id);
      setOriginFilter(appOrigin);
      setStatusMessage(
        `Generated "${ep.title}" (${ep.turns.length} turns · ${ep.engineUsed === 'ai-gemini' ? 'BYOK Gemini' : ep.engineUsed === 'ai-local' ? 'On-Device AI' : 'Offline Synthesizer'}). Review or edit turns below.`
      );

      if (autoRenderAudio && geminiApiKey?.trim()) {
        await handleRenderAudio(ep);
      }
    } catch (err) {
      setErrorMessage((err as Error)?.message || 'Failed to generate podcast script.');
    } finally {
      setIsGeneratingScript(false);
    }
  };

  const handleUpdateTurn = useCallback(
    async (turnId: string, patch: Partial<PodcastTurn>) => {
      if (!activeEpisode) return;
      const nextTurns = activeEpisode.turns.map((t) => {
        if (t.id !== turnId) return t;
        const nextSpeaker = patch.speaker || t.speaker;
        return {
          ...t,
          ...patch,
          speakerName: patch.speaker
            ? nextSpeaker === 'hostB'
              ? activeEpisode.hostBName
              : activeEpisode.hostAName
            : t.speakerName,
        };
      });
      await onSaveEpisode({ ...activeEpisode, turns: nextTurns, updatedAt: Date.now() });
    },
    [activeEpisode, onSaveEpisode]
  );

  const handleDeleteTurn = useCallback(
    async (turnId: string) => {
      if (!activeEpisode || activeEpisode.turns.length <= 1) return;
      const nextTurns = activeEpisode.turns.filter((t) => t.id !== turnId);
      await onSaveEpisode({ ...activeEpisode, turns: nextTurns, updatedAt: Date.now() });
    },
    [activeEpisode, onSaveEpisode]
  );

  const handleAddTurn = useCallback(async () => {
    if (!activeEpisode) return;
    const last = activeEpisode.turns[activeEpisode.turns.length - 1];
    const nextSpeaker =
      FORMAT_META[activeEpisode.format].twoHost && last?.speaker === 'hostA' ? 'hostB' : 'hostA';
    const newTurn: PodcastTurn = {
      id: `turn-${Date.now()}`,
      speaker: nextSpeaker,
      speakerName: nextSpeaker === 'hostB' ? activeEpisode.hostBName : activeEpisode.hostAName,
      text: 'Add your own spoken reflection or question here…',
    };
    await onSaveEpisode({
      ...activeEpisode,
      turns: [...activeEpisode.turns, newTurn],
      updatedAt: Date.now(),
    });
    setEditingTurnId(newTurn.id);
  }, [activeEpisode, onSaveEpisode]);

  const handleDownloadWav = () => {
    if (!audioUrl || !activeEpisode) return;
    const a = document.createElement('a');
    a.href = audioUrl;
    a.download = `${activeEpisode.appOrigin}-${activeEpisode.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.wav`;
    a.click();
  };

  const handleDownloadMarkdown = () => {
    if (!activeEpisode) return;
    const { filename, markdown } = buildPodcastMarkdownExport(activeEpisode);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleSelection = (list: string[], id: string, max: number): string[] => {
    if (list.includes(id)) return list.filter((x) => x !== id);
    if (list.length >= max) return [...list.slice(1), id];
    return [...list, id];
  };

  return (
    <div
      data-testid="podcast-studio-view"
      className="h-full overflow-y-auto px-3 sm:px-6 py-4 sm:py-6 max-w-6xl mx-auto space-y-5 text-xs text-[var(--text-normal)]"
    >
      {/* Hidden HTML5 audio element for rendered WAV episodes */}
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || activeEpisode?.durationSec || 0)}
          onEnded={() => setIsPlaying(false)}
          className="hidden"
        />
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent)]/15 border border-[var(--accent)]/30 text-[var(--accent)] flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-[var(--text-normal)]">
              {isSolis ? 'Solis Podcast Studio' : 'Lunaris Audio Briefings'}
            </h1>
            <p className="text-[11px] text-[var(--text-muted)]">
              {isSolis
                ? 'Expand your drafts into 1- or 2-host audio reflections with insights, blind spots & follow-up prompts.'
                : 'Spoiler-free “Previously On…” catch-ups and 2-host Book Club discussions across your highlights.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* AI Studio / RSS Feeds Switcher */}
          <div
            role="tablist"
            aria-label="Podcast workspace mode"
            className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={studioTab === 'studio'}
              data-testid="podcast-tab-studio"
              onClick={() => setStudioTab('studio')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                studioTab === 'studio'
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span>AI Studio</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studioTab === 'feeds'}
              data-testid="podcast-tab-feeds"
              onClick={() => setStudioTab('feeds')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                studioTab === 'feeds'
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
              }`}
            >
              <Rss className="w-3 h-3" aria-hidden="true" />
              <span>Feeds</span>
              {rssUnreadCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                  {rssUnreadCount}
                </span>
              )}
            </button>
          </div>

          {/* All / Lunaris / Solis Filter Pill (shown on AI Studio tab) */}
          {studioTab === 'studio' && (
            <div
              role="group"
              aria-label="Filter episodes by app origin"
              className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)]"
            >
              {(['all', 'lunaris', 'solis'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setOriginFilter(f)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize transition-colors ${
                    originFilter === f
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                  }`}
                >
                  {f === 'all' ? 'All' : f === 'lunaris' ? '☾ Lunaris' : '☀ Solis'}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* External RSS Podcast & Website Feeds Panel (kept mounted so audio persists in Mini-Player) */}
      <div className={studioTab === 'feeds' ? 'flex-1 min-h-[600px]' : 'hidden'}>
        <RssFeedsPanel
          appOrigin={appOrigin}
          geminiApiKey={geminiApiKey}
          onUnreadCountChange={setRssUnreadCount}
          onConvertToAiPodcast={(title, text) => {
            setActiveSeedDraft({ id: `rss_${Date.now()}`, title, content: text });
            setIncludeSeedDraft(true);
            setStudioTab('studio');
            setStatusMessage(
              `Loaded RSS post "${title}" into AI Studio — tap Generate Script & Insights to synthesize an episode.`
            );
          }}
          onStartFollowUpDraft={onStartFollowUpDraft}
          onReflectInSolis={onReflectInSolis}
          onSaveToVault={onSaveToVault}
          onActivePlaybackChange={onActivePlaybackChange}
        />
      </div>

      <div className={studioTab === 'studio' ? 'space-y-5' : 'hidden'}>
      {/* Composer Card */}
      <section className="rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-xs uppercase tracking-wider text-[var(--text-faint)]">
            1. Choose Format, Length &amp; Exact Sources
          </div>
          <label className="flex items-center gap-2 cursor-pointer text-[11px] text-[var(--text-muted)]">
            <span>Auto-render .wav</span>
            <input
              type="checkbox"
              {...({ switch: '' } as Record<string, string>)}
              checked={autoRenderAudio}
              onChange={(e) => setAutoRenderAudio(e.target.checked)}
              disabled={!geminiApiKey?.trim()}
            />
          </label>
        </div>

        {/* Format + Length Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <span className="text-[10px] font-mono uppercase text-[var(--text-faint)]">Show Format</span>
            <div className="flex flex-wrap gap-1.5">
              {availableFormats.map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setFormat(fmt)}
                  data-testid={`format-btn-${fmt}`}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                    format === fmt
                      ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                      : 'bg-[var(--bg-primary)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-normal)]'
                  }`}
                >
                  {FORMAT_META[fmt].shortLabel}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">{FORMAT_META[format].description}</p>
          </div>

          <div className="space-y-1.5">
            <span className="text-[10px] font-mono uppercase text-[var(--text-faint)]">Episode Length &amp; Voices</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['short', 'Short (~2m)'],
                  ['standard', 'Standard (~5m)'],
                  ['deep', 'Deep (~8–10m)'],
                ] as const
              ).map(([lenKey, lenLabel]) => (
                <button
                  key={lenKey}
                  type="button"
                  onClick={() => setLength(lenKey)}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-medium transition-colors ${
                    length === lenKey
                      ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                      : 'bg-[var(--bg-primary)] text-[var(--text-muted)] border-[var(--border-subtle)]'
                  }`}
                >
                  {lenLabel}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <label className="flex items-center gap-1.5 text-[11px]">
                <span className="text-[var(--text-faint)]">Host A:</span>
                <select
                  value={hostAVoice}
                  onChange={(e) => setHostAVoice(e.target.value)}
                  className="px-2 py-1 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-normal)]"
                >
                  {PODCAST_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} — {v.vibe}
                    </option>
                  ))}
                </select>
              </label>

              {FORMAT_META[format].twoHost && (
                <label className="flex items-center gap-1.5 text-[11px]">
                  <span className="text-[var(--text-faint)]">Host B:</span>
                  <select
                    value={hostBVoice}
                    onChange={(e) => setHostBVoice(e.target.value)}
                    className="px-2 py-1 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-normal)]"
                  >
                    {PODCAST_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} — {v.vibe}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>
        </div>

        {/* Compact User-Selectable Source & Suggestion Picker (No Overload) */}
        <div className="p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] space-y-2.5">
          {isSolis ? (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[var(--text-normal)]">
                  Select Drafts to Include (pick up to 5)
                </span>
                <span className="text-[10px] text-[var(--text-faint)]">
                  {(activeSeedDraft && includeSeedDraft ? 1 : 0) + selectedEntryIds.length} selected
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeSeedDraft && (
                  <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/40 cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={includeSeedDraft}
                      onChange={(e) => setIncludeSeedDraft(e.target.checked)}
                    />
                    <span className="font-medium truncate max-w-[180px]">
                      Active Draft: {activeSeedDraft.title || 'Untitled'}
                    </span>
                  </label>
                )}
                {writingEntries.slice(0, 6).map((entry) => {
                  const checked = selectedEntryIds.includes(entry.id);
                  return (
                    <label
                      key={entry.id}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer text-[11px] transition-colors ${
                        checked
                          ? 'bg-[var(--accent)]/15 border-[var(--accent)]/50 text-[var(--text-normal)]'
                          : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setSelectedEntryIds((prev) => toggleSelection(prev, entry.id, 5))}
                      />
                      <span className="truncate max-w-[170px]">{entry.title || 'Untitled Reflection'}</span>
                    </label>
                  );
                })}
                {!activeSeedDraft && writingEntries.length === 0 && (
                  <span className="text-[11px] text-[var(--text-faint)]">
                    No saved drafts yet — tap Generate to create a starter reflective episode, or write in Studio first.
                  </span>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[var(--text-normal)]">
                  {format === 'previously-on'
                    ? 'Pick 1 Book for Spoiler-Free Catch-Up'
                    : 'Pick 1–3 Books for Book Club Synthesis'}
                </span>
                {format === 'previously-on' && selectedBookIds[0] && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/50 border border-emerald-700/40 text-emerald-300 text-[10px]">
                    <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                    Spoiler-Free Cap Active
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeSeedDraft && (
                  <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/40 cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={includeSeedDraft}
                      onChange={(e) => setIncludeSeedDraft(e.target.checked)}
                    />
                    <span className="font-medium truncate max-w-[200px]">
                      RSS / Article: {activeSeedDraft.title || 'Untitled'}
                    </span>
                  </label>
                )}
                {books.slice(0, 8).map((b) => {
                  const checked = selectedBookIds.includes(b.id);
                  return (
                    <label
                      key={b.id}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer text-[11px] transition-colors ${
                        checked
                          ? 'bg-[var(--accent)]/15 border-[var(--accent)]/50 text-[var(--text-normal)]'
                          : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                      }`}
                    >
                      <input
                        type={format === 'previously-on' ? 'radio' : 'checkbox'}
                        name="lunaris-briefing-book"
                        checked={checked}
                        onChange={() =>
                          setSelectedBookIds((prev) =>
                            format === 'previously-on' ? [b.id] : toggleSelection(prev, b.id, 3)
                          )
                        }
                      />
                      <span className="truncate max-w-[180px]">{b.title}</span>
                      <span className="text-[10px] font-mono opacity-60">
                        {Math.round((b.progress || 0) * 100)}%
                      </span>
                    </label>
                  );
                })}
              </div>
            </>
          )}

          {/* Optional Selectable Highlights Drawer */}
          {suggestedHighlights.length > 0 && (
            <div className="pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setShowHighlightPicker((s) => !s)}
                className="text-[11px] text-[var(--accent)] hover:underline font-medium"
              >
                {showHighlightPicker
                  ? `Hide highlight selector (${selectedHighlightIds.length} chosen)`
                  : `+ Optionally pick specific highlights to weave in (${selectedHighlightIds.length} selected)`}
              </button>
              {showHighlightPicker && (
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                  {suggestedHighlights.map((hl) => {
                    const checked = selectedHighlightIds.includes(hl.id);
                    return (
                      <label
                        key={hl.id}
                        className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer text-[11px] ${
                          checked
                            ? 'bg-[var(--accent)]/15 border-[var(--accent)]/50'
                            : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 shrink-0"
                          checked={checked}
                          onChange={() =>
                            setSelectedHighlightIds((prev) => toggleSelection(prev, hl.id, 6))
                          }
                        />
                        <span className="line-clamp-2">&ldquo;{hl.text}&rdquo;</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Generate CTA + Status */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={isGeneratingScript || Boolean(renderProgress)}
            onClick={() => void handleGenerateScript()}
            data-testid="generate-podcast-script-btn"
            className="touch-target sm:min-h-0 px-4 py-2 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-semibold flex items-center gap-2 transition-opacity disabled:opacity-50"
          >
            {isGeneratingScript ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{isGeneratingScript ? 'Crafting Script & Insights…' : 'Generate Script & Insights'}</span>
          </button>

          <span className="text-[11px] text-[var(--text-faint)]">
            {geminiApiKey?.trim()
              ? 'BYOK Gemini Flash + 10-voice WAV TTS ready'
              : 'No Gemini key — offline script synthesis + Device Voice playback active'}
          </span>
        </div>

        {statusMessage && (
          <div
            role="status"
            data-testid="podcast-status-banner"
            className="px-3 py-2 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[11px] text-emerald-400 flex items-center justify-between gap-2"
          >
            <span>{statusMessage}</span>
            <button type="button" onClick={() => setStatusMessage(null)} aria-label="Dismiss status">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {errorMessage && (
          <div
            role="alert"
            className="px-3 py-2 rounded-xl bg-rose-950/30 border border-rose-800/50 text-[11px] text-rose-300 flex items-center justify-between gap-2"
          >
            <span>{errorMessage}</span>
            <button type="button" onClick={() => setErrorMessage(null)} aria-label="Dismiss error">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* Main Split: Episodes Library (Left) + Workbench & Synced Player (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Saved Episodes List */}
        <aside className="lg:col-span-4 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-faint)] px-1">
            Saved Episodes ({filteredEpisodes.length})
          </div>
          {filteredEpisodes.length === 0 ? (
            <div className="p-5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-center text-[var(--text-muted)] space-y-1">
              <Headphones className="w-6 h-6 mx-auto opacity-40" aria-hidden="true" />
              <p className="font-medium">No episodes yet</p>
              <p className="text-[11px] text-[var(--text-faint)]">
                Generate your first script above — works offline with zero setup.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {filteredEpisodes.map((ep) => {
                const selected = ep.id === activeEpisode?.id;
                return (
                  <div
                    key={ep.id}
                    onClick={() => setSelectedEpisodeId(ep.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setSelectedEpisodeId(ep.id)}
                    className={`p-3 rounded-xl border cursor-pointer transition-colors space-y-1.5 ${
                      selected
                        ? 'bg-[var(--accent)]/12 border-[var(--accent)]/60'
                        : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] hover:border-[var(--accent)]/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-[var(--text-normal)] line-clamp-2">
                        {ep.title}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (ep.id === activeEpisode?.id) handleStopAll();
                          void onDeleteEpisode(ep.id);
                        }}
                        aria-label={`Delete ${ep.title}`}
                        className="p-1 rounded hover:bg-rose-950/40 text-[var(--text-faint)] hover:text-rose-400 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                      <span className="px-1.5 py-0.5 rounded bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
                        {ep.appOrigin === 'solis' ? '☀ Solis' : '☾ Lunaris'} · {FORMAT_META[ep.format].shortLabel}
                      </span>
                      <span>{ep.turns.length} turns</span>
                      {ep.hasLocalAudio && (
                        <span className="text-emerald-400 font-medium">· .wav ({formatSec(ep.durationSec)})</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* Active Episode Player, Show Notes & Editable Transcript */}
        <div className="lg:col-span-8 space-y-4">
          {activeEpisode ? (
            <>
              {/* Player & Audio Render Bar */}
              <div className="rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <h2 className="text-sm sm:text-base font-bold text-[var(--text-normal)]">
                      {activeEpisode.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3" aria-hidden="true" />
                        {activeEpisode.hostAName}
                        {FORMAT_META[activeEpisode.format].twoHost ? ` & ${activeEpisode.hostBName}` : ''}
                      </span>
                      {activeEpisode.showNotes.spoilerCapLabel && (
                        <span
                          data-testid="spoiler-free-badge"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/50 border border-emerald-700/40 text-emerald-300 text-[10px] font-medium"
                        >
                          <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                          {activeEpisode.showNotes.spoilerCapLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Export & Render Actions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {renderProgress ? (
                      <button
                        type="button"
                        onClick={() => renderAbortRef.current?.abort()}
                        className="px-3 py-1.5 rounded-lg bg-rose-950/40 border border-rose-700/50 text-rose-300 font-medium text-[11px]"
                      >
                        Cancel Render
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleRenderAudio(activeEpisode)}
                        disabled={!geminiApiKey?.trim()}
                        title={
                          geminiApiKey?.trim()
                            ? 'Synthesize multi-voice .wav via BYOK Gemini TTS'
                            : 'Add a personal Gemini API key in Settings to render .wav audio'
                        }
                        className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:opacity-90 text-white font-semibold text-[11px] flex items-center gap-1.5 disabled:opacity-45"
                      >
                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{audioUrl ? 'Re-render .wav' : 'Render Audio (.wav)'}</span>
                      </button>
                    )}

                    {audioUrl && (
                      <button
                        type="button"
                        onClick={handleDownloadWav}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[11px] flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>.wav</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleDownloadMarkdown}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[11px] flex items-center gap-1"
                    >
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>.md</span>
                    </button>
                  </div>
                </div>

                {/* Live TTS Rendering Progress Bar */}
                {renderProgress && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                      <span>{renderProgress.statusMessage}</span>
                      <span className="font-mono">
                        {renderProgress.completedTurns}/{renderProgress.totalTurns}
                      </span>
                    </div>
                    <progress
                      value={renderProgress.completedTurns}
                      max={Math.max(1, renderProgress.totalTurns)}
                      className="w-full h-2 rounded-full overflow-clip accent-[var(--accent)]"
                    />
                  </div>
                )}

                {/* Playback Transport Controls */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleSkip(-15)}
                    aria-label="Back 15 seconds"
                    className="p-2 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={togglePlay}
                    data-testid="podcast-play-btn"
                    className="px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white font-semibold flex items-center gap-1.5"
                  >
                    {isPlaying ? (
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isPlaying
                        ? 'Pause'
                        : audioUrl
                        ? 'Play Episode'
                        : 'Play with Device Voice'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSkip(15)}
                    aria-label="Forward 15 seconds"
                    className="p-2 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]"
                  >
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  {audioUrl && (
                    <div className="flex-1 min-w-[140px] flex items-center gap-2">
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        {formatSec(currentTime)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, duration)}
                        step={0.1}
                        value={Math.min(currentTime, duration || 0)}
                        onChange={(e) => {
                          const t = Number(e.target.value);
                          setCurrentTime(t);
                          if (audioRef.current) audioRef.current.currentTime = t;
                        }}
                        aria-label="Seek episode timeline"
                        className="flex-1 accent-[var(--accent)]"
                      />
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        {formatSec(duration)}
                      </span>
                    </div>
                  )}

                  {/* Speed Picker */}
                  <select
                    value={speed}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setSpeed(next);
                      if (audioRef.current) audioRef.current.playbackRate = next;
                      webSpeechRef.current?.setRate(next);
                    }}
                    aria-label="Playback speed"
                    className="px-2 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[11px] font-mono"
                  >
                    {SPEED_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}×
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Show Notes & Selectable Follow-Up Angles */}
              <div className="rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] p-4 space-y-3">
                <div className="font-semibold text-[11px] uppercase tracking-wider text-[var(--text-faint)]">
                  Show Notes &amp; Insights
                </div>

                <div className="p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)]">
                  <div className="text-[10px] font-mono uppercase text-[var(--accent)] mb-1">Core Thesis</div>
                  <p className="text-xs font-medium leading-relaxed text-[var(--text-normal)]">
                    {activeEpisode.showNotes.coreThesis}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-[var(--text-faint)]">Key Insights</div>
                    <ul className="space-y-1 text-[11px] text-[var(--text-muted)] list-disc pl-4">
                      {activeEpisode.showNotes.keyInsights.map((ins, i) => (
                        <li key={i}>{ins}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-[var(--text-faint)]">Blind Spots &amp; Tensions</div>
                    <ul className="space-y-1 text-[11px] text-[var(--text-muted)] list-disc pl-4">
                      {activeEpisode.showNotes.blindSpots.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* User-Selectable Follow-Up Angle */}
                {activeEpisode.showNotes.followUpPrompts.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                    <div className="text-[10px] font-mono uppercase text-[var(--text-faint)]">
                      Pick a Follow-Up Angle
                    </div>
                    <div className="space-y-1.5">
                      {activeEpisode.showNotes.followUpPrompts.map((promptText, idx) => (
                        <label
                          key={idx}
                          className={`flex items-start gap-2 p-2 rounded-xl border cursor-pointer text-[11px] ${
                            selectedPromptIdx === idx
                              ? 'bg-[var(--accent)]/12 border-[var(--accent)]/50 text-[var(--text-normal)]'
                              : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          <input
                            type="radio"
                            name="followup-angle"
                            checked={selectedPromptIdx === idx}
                            onChange={() => setSelectedPromptIdx(idx)}
                            className="mt-0.5"
                          />
                          <span>{promptText}</span>
                        </label>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {isSolis && onStartFollowUpDraft && (
                        <button
                          type="button"
                          data-testid="start-followup-draft-btn"
                          onClick={() => {
                            const chosen =
                              activeEpisode.showNotes.followUpPrompts[selectedPromptIdx] ||
                              activeEpisode.showNotes.followUpPrompts[0];
                            onStartFollowUpDraft(`Follow-Up: ${activeEpisode.title}`, chosen);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white font-semibold text-[11px] flex items-center gap-1.5"
                        >
                          <Feather className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Start Follow-Up Draft</span>
                        </button>
                      )}
                      {!isSolis && onReflectInSolis && (
                        <button
                          type="button"
                          data-testid="briefing-reflect-solis-btn"
                          onClick={() => {
                            const chosen =
                              activeEpisode.showNotes.followUpPrompts[selectedPromptIdx] ||
                              activeEpisode.showNotes.coreThesis;
                            onReflectInSolis({
                              bookTitle: activeEpisode.sourceTitles[0] || activeEpisode.title,
                              quoteText: `${activeEpisode.showNotes.coreThesis}\n\nFollow-up prompt: ${chosen}`,
                              source: 'wisdom',
                            });
                          }}
                          className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-[11px] flex items-center gap-1.5"
                        >
                          <Feather className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reflect in Solis</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Synced & Editable Transcript */}
              <div className="rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-[11px] uppercase tracking-wider text-[var(--text-faint)]">
                    Synced Script &amp; Transcript (Click any turn to jump · Edit before rendering)
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAddTurn()}
                    className="px-2 py-1 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[11px] flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>Add Turn</span>
                  </button>
                </div>

                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                  {activeEpisode.turns.map((turn, idx) => {
                    const isActive = idx === displayTurnIdx;
                    const isEditing = editingTurnId === turn.id;
                    return (
                      <div
                        key={turn.id}
                        onClick={() => {
                          if (isEditing) return;
                          setActiveTurnIdx(idx);
                          if (playbackMode === 'wav' && audioRef.current && typeof turn.startTime === 'number') {
                            audioRef.current.currentTime = turn.startTime;
                            setCurrentTime(turn.startTime);
                          } else if (isPlaying) {
                            webSpeechRef.current?.playFrom(idx);
                          }
                        }}
                        className={`p-3 rounded-xl border transition-colors cursor-pointer space-y-1.5 ${
                          isActive
                            ? 'bg-[var(--accent)]/12 border-[var(--accent)]/60'
                            : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] hover:border-[var(--accent)]/35'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                turn.speaker === 'hostB'
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-purple-500/20 text-purple-300'
                              }`}
                            >
                              {turn.speakerName}
                            </span>
                            {typeof turn.startTime === 'number' && (
                              <span className="text-[10px] font-mono text-[var(--text-faint)]">
                                {formatSec(turn.startTime)}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            {FORMAT_META[activeEpisode.format].twoHost && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateTurn(turn.id, {
                                    speaker: turn.speaker === 'hostA' ? 'hostB' : 'hostA',
                                  })
                                }
                                title="Swap speaker"
                                className="px-1.5 py-0.5 rounded text-[10px] text-[var(--text-faint)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)]"
                              >
                                Swap
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingTurnId(isEditing ? null : turn.id)}
                              aria-label={isEditing ? 'Finish editing turn' : 'Edit turn'}
                              className="p-1 rounded text-[var(--text-faint)] hover:text-[var(--text-normal)]"
                            >
                              {isEditing ? <Check className="w-3 h-3 text-emerald-400" /> : <Edit3 className="w-3 h-3" />}
                            </button>
                            {activeEpisode.turns.length > 1 && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteTurn(turn.id)}
                                aria-label="Delete turn"
                                className="p-1 rounded text-[var(--text-faint)] hover:text-rose-400"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditing ? (
                          <textarea
                            value={turn.text}
                            onChange={(e) => void handleUpdateTurn(turn.id, { text: e.target.value })}
                            rows={3}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full p-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--accent)] text-xs text-[var(--text-normal)] outline-none"
                          />
                        ) : (
                          <p className="text-xs leading-relaxed text-[var(--text-normal)]">{turn.text}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] p-8 text-center text-[var(--text-muted)] space-y-2">
              <Headphones className="w-8 h-8 mx-auto opacity-40" aria-hidden="true" />
              <p className="font-semibold text-sm text-[var(--text-normal)]">
                Select an episode or generate one above
              </p>
              <p className="text-xs text-[var(--text-faint)] max-w-md mx-auto">
                Your script, insights, blind spots, and synced transcript will appear here—editable before rendering to .wav.
              </p>
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
};
