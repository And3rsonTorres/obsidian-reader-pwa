'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Moon,
  FileText,
  Plus,
  Check,
  List,
  Sparkles,
  SkipBack,
  SkipForward,
  CheckCircle2,
  Layers,
  Settings2,
  CloudDownload,
  Search,
  Download,
  Loader2,
  Square,
  Lock,
  Unlock,
  X,
  AlertCircle,
  Feather
} from 'lucide-react';
import { Book, BookQuoteSnippet } from '@/types/book';
import { AudiobookTranscript, TranscriptCue } from '@/types/transcript';
import { formatTime } from '@/lib/parsers/audioParser';
import { extractMemorableQuotes } from '@/lib/readers/quoteExtractor';
import { SolisReflectionPayload } from '@/lib/appLinks';
import {
  transcribeAudioProgressive,
  ProgressiveTranscribeProgress,
  formatTranscriptAsVtt,
  formatTranscriptAsMarkdown,
  clearDecodedAudioCache
} from '@/lib/audio/audioTranscriber';

interface AudioBookPlayerProps {
  book: Book;
  audioBlobUrl?: string | null;
  transcript: AudiobookTranscript | null;
  seriesParts?: Book[];
  autoPlayOnLoad?: boolean;
  isLoadingAudio?: boolean;
  cloudDownloadPercent?: number | null;
  onExtractQuoteToNote: (quote: string, timestamp: number) => void;
  onUpdateProgress: (time: number, duration: number, forcePersist?: boolean) => void;
  onCacheRecentQuotes?: (bookId: string, quotes: BookQuoteSnippet[]) => void;
  onAppendTranscriptCue?: (cue: TranscriptCue) => void;
  onMergeTranscriptCues?: (cues: TranscriptCue[], replaceAll?: boolean) => void;
  onOpenAskAi?: (selectedText?: string) => void;
  onReflectInSolis?: (payload: SolisReflectionPayload) => void;
  onNextEpisode?: () => void;
  onPrevEpisode?: () => void;
  onSelectPart?: (partBook: Book, autoPlay?: boolean) => void;
  onManageSeries?: () => void;
  onSleepTimerFinished?: (book: Book, minutes: number) => void;
}

export const AudioBookPlayer: React.FC<AudioBookPlayerProps> = ({
  book,
  audioBlobUrl,
  transcript,
  seriesParts = [],
  autoPlayOnLoad = false,
  isLoadingAudio = false,
  cloudDownloadPercent = null,
  onExtractQuoteToNote,
  onUpdateProgress,
  onCacheRecentQuotes,
  onAppendTranscriptCue,
  onMergeTranscriptCues,
  onOpenAskAi,
  onReflectInSolis,
  onNextEpisode,
  onPrevEpisode,
  onSelectPart,
  onManageSeries,
  onSleepTimerFinished
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(book.currentAudioTime || 0);
  const [duration, setDuration] = useState(book.totalAudioDuration || 180);
  const [playbackSpeed, setPlaybackSpeed] = useState(book.playbackSpeed || 1.0);
  const [isMuted, setIsMuted] = useState(false);
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<number | null>(null);
  const [activeCueId, setActiveCueId] = useState<string | null>(null);
  const [savedQuoteCueId, setSavedQuoteCueId] = useState<string | null>(null);

  // Pure AI Transcript Studio state
  const [isAiTranscribing, setIsAiTranscribing] = useState(false);
  const [transcribeProgress, setTranscribeProgress] = useState<ProgressiveTranscribeProgress | null>(null);
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const [transcriptStatusMsg, setTranscriptStatusMsg] = useState('');
  const [transcriptSearch, setTranscriptSearch] = useState('');
  const [autoFollow, setAutoFollow] = useState(true);

  const [rightTab, setRightTab] = useState<'parts' | 'transcript'>(
    seriesParts.length > 1 && (!transcript || transcript.cues.length === 0) ? 'parts' : 'transcript'
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);
  const sleepTimerRef = useRef<NodeJS.Timeout | null>(null);
  const transcribeAbortRef = useRef<AbortController | null>(null);

  // Ref-stabilize callbacks to completely eliminate infinite render/IDB write loops
  const onUpdateProgressRef = useRef(onUpdateProgress);
  onUpdateProgressRef.current = onUpdateProgress;
  const onNextEpisodeRef = useRef(onNextEpisode);
  onNextEpisodeRef.current = onNextEpisode;
  const onPrevEpisodeRef = useRef(onPrevEpisode);
  onPrevEpisodeRef.current = onPrevEpisode;
  const onMergeCuesRef = useRef(onMergeTranscriptCues);
  onMergeCuesRef.current = onMergeTranscriptCues;
  const onAppendCueRef = useRef(onAppendTranscriptCue);
  onAppendCueRef.current = onAppendTranscriptCue;

  const lastPersistedMsRef = useRef<number>(0);
  const latestTimeRef = useRef<number>(book.currentAudioTime || 0);
  const latestDurationRef = useRef<number>(book.totalAudioDuration || 180);
  const pendingAutoPlayRef = useRef<boolean>(autoPlayOnLoad);

  // Abort active transcription and clear decoded buffer when switching audiobook parts
  useEffect(() => {
    setTranscribeError(null);
    setTranscribeProgress(null);
    setTranscriptSearch('');
    return () => {
      transcribeAbortRef.current?.abort();
      transcribeAbortRef.current = null;
      setIsAiTranscribing(false);
      clearDecodedAudioCache(book.id);
    };
  }, [book.id]);

  // Switch default tab to Parts when a multi-part audiobook without transcript is opened
  useEffect(() => {
    if (seriesParts.length > 1 && (!transcript || transcript.cues.length === 0)) {
      setRightTab('parts');
    }
  }, [book.id, seriesParts.length, transcript]);

  // Cleanly reset playback position when switching to a different audiobook part
  useEffect(() => {
    const startPos = book.currentAudioTime && book.totalAudioDuration && book.currentAudioTime < book.totalAudioDuration - 3
      ? book.currentAudioTime
      : 0;
    const initDur = book.totalAudioDuration || 180;
    setCurrentTime(startPos);
    setDuration(initDur);
    latestTimeRef.current = startPos;
    latestDurationRef.current = initDur;
    lastPersistedMsRef.current = Date.now();
    pendingAutoPlayRef.current = autoPlayOnLoad;
    setIsPlaying(autoPlayOnLoad);

    return () => {
      // Flush final position on part switch or unmount
      onUpdateProgressRef.current(latestTimeRef.current, latestDurationRef.current, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  // Apply playback rate & mute when element or controls update
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, audioBlobUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
    }
  }, [isMuted, audioBlobUrl]);

  // Real HTML5 audio play/pause sync
  useEffect(() => {
    const el = audioRef.current;
    if (!audioBlobUrl || !el) return;
    if (isPlaying) {
      el.play().catch(err => {
        // Autoplay may require user gesture if navigating directly
        console.warn('Audio playback paused by browser policy:', err);
        setIsPlaying(false);
      });
    } else {
      el.pause();
    }
  }, [isPlaying, audioBlobUrl]);

  // Throttled progress reporter (persists at most every 5 seconds while playing)
  const reportProgressThrottled = (time: number, dur: number, force = false) => {
    latestTimeRef.current = time;
    latestDurationRef.current = dur;
    const now = Date.now();
    if (force || now - lastPersistedMsRef.current >= 5000) {
      lastPersistedMsRef.current = now;
      onUpdateProgressRef.current(time, dur, force);
    }
  };

  // Fallback simulated timer ONLY when no real audio blob exists (demo audiobook)
  useEffect(() => {
    if (audioBlobUrl || isLoadingAudio) return;
    if (!isPlaying) return;

    const interval = setInterval(() => {
      setCurrentTime(prev => {
        const next = prev + 0.5 * playbackSpeed;
        if (next >= latestDurationRef.current) {
          setIsPlaying(false);
          reportProgressThrottled(latestDurationRef.current, latestDurationRef.current, true);
          if (book.nextEpisodeId && onNextEpisodeRef.current) {
            setTimeout(() => onNextEpisodeRef.current?.(), 300);
          }
          return latestDurationRef.current;
        }
        reportProgressThrottled(next, latestDurationRef.current, false);
        return next;
      });
    }, 500);

    return () => clearInterval(interval);
  }, [isPlaying, playbackSpeed, audioBlobUrl, isLoadingAudio, book.nextEpisodeId]);

  // Media Session API for Lock Screen & Bluetooth headset controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    try {
      const artwork: MediaImage[] =
        book.coverUrl && !book.coverUrl.startsWith('blob:')
          ? [{ src: book.coverUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [];

      navigator.mediaSession.metadata = new MediaMetadata({
        title: book.title,
        artist: book.author || 'Audiobook',
        album: book.seriesTitle || book.title,
        artwork
      });

      navigator.mediaSession.setActionHandler('play', () => setIsPlaying(true));
      navigator.mediaSession.setActionHandler('pause', () => {
        setIsPlaying(false);
        reportProgressThrottled(latestTimeRef.current, latestDurationRef.current, true);
      });
      navigator.mediaSession.setActionHandler('seekbackward', () => {
        handleSeek(Math.max(0, latestTimeRef.current - 15));
      });
      navigator.mediaSession.setActionHandler('seekforward', () => {
        handleSeek(Math.min(latestDurationRef.current, latestTimeRef.current + 15));
      });
      navigator.mediaSession.setActionHandler(
        'previoustrack',
        book.prevEpisodeId ? () => onPrevEpisodeRef.current?.() : null
      );
      navigator.mediaSession.setActionHandler(
        'nexttrack',
        book.nextEpisodeId ? () => onNextEpisodeRef.current?.() : null
      );
    } catch {
      // Ignore if MediaSession partially unsupported
    }
  }, [book.id, book.title, book.author, book.seriesTitle, book.coverUrl, book.prevEpisodeId, book.nextEpisodeId]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {}
  }, [isPlaying]);

  // Seek handler for both real audio and state
  const handleSeek = (newTime: number) => {
    const clamped = Math.max(0, Math.min(latestDurationRef.current || duration, newTime));
    setCurrentTime(clamped);
    if (audioRef.current) {
      audioRef.current.currentTime = clamped;
    }
    reportProgressThrottled(clamped, latestDurationRef.current || duration, true);
  };

  // Track active transcript cue (respects Auto-Follow lock so browsing earlier quotes never fights the user)
  useEffect(() => {
    if (!transcript) return;
    const current = transcript.cues.find(
      c => currentTime >= c.startTime && currentTime <= c.endTime
    );
    if (current && current.id !== activeCueId) {
      setActiveCueId(current.id);
      if (autoFollow) {
        const cueEl = document.getElementById(current.id);
        if (cueEl && transcriptContainerRef.current) {
          cueEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    }
  }, [currentTime, transcript, activeCueId, autoFollow]);

  // Capture spoiler-free memorable lines from recent transcript cues up to currentTime
  const onCacheQuotesRef = useRef(onCacheRecentQuotes);
  onCacheQuotesRef.current = onCacheRecentQuotes;
  useEffect(() => {
    if (!transcript?.cues?.length || !onCacheQuotesRef.current) return;
    const timer = setTimeout(() => {
      const readCues = transcript.cues.filter((c) => c.startTime <= Math.max(currentTime, 30)).slice(-12);
      if (!readCues.length) return;
      const anchor = readCues[readCues.length - 1];
      const quotes = extractMemorableQuotes(
        [{ text: readCues.map((c) => c.text).join(' '), locationLabel: `At ${formatTime(anchor.startTime)}` }],
        3
      );
      if (quotes.length) onCacheQuotesRef.current?.(book.id, quotes);
    }, 1200);
    return () => clearTimeout(timer);
  }, [book.id, transcript, activeCueId, currentTime]);

  // Sleep Timer countdown.
  // Only the chosen duration restarts the timer; book/progress updates are read
  // through refs so a progress save (new `book` object) never resets the countdown.
  const sleepTimerLiveRef = useRef({ book, onSleepTimerFinished, reportProgressThrottled });
  useEffect(() => {
    sleepTimerLiveRef.current = { book, onSleepTimerFinished, reportProgressThrottled };
  });
  useEffect(() => {
    if (sleepTimerMinutes !== null && sleepTimerMinutes > 0) {
      const minutes = sleepTimerMinutes;
      const endsAt = Date.now() + minutes * 60 * 1000;
      const fire = () => {
        setIsPlaying(false);
        setSleepTimerMinutes(null);
        const live = sleepTimerLiveRef.current;
        live.reportProgressThrottled(latestTimeRef.current, latestDurationRef.current, true);
        live.onSleepTimerFinished?.(live.book, minutes);
      };
      // Check against the wall clock so background-tab timer throttling cannot extend it.
      const check = () => {
        const remaining = endsAt - Date.now();
        if (remaining <= 0) {
          fire();
          return;
        }
        sleepTimerRef.current = setTimeout(check, Math.min(remaining, 15000));
      };
      sleepTimerRef.current = setTimeout(check, Math.min(minutes * 60 * 1000, 15000));
    }
    return () => {
      if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    };
  }, [sleepTimerMinutes]);

  const handleSeekCue = (cue: TranscriptCue) => {
    handleSeek(cue.startTime);
    if (!isPlaying) setIsPlaying(true);
  };

  const handleSeekWord = (startTime: number, e: React.MouseEvent) => {
    e.stopPropagation();
    handleSeek(startTime);
    if (!isPlaying) setIsPlaying(true);
  };

  const handleQuoteCue = (cue: TranscriptCue, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const quotedText = cue.speaker ? `${cue.speaker}: ${cue.text}` : cue.text;
    onExtractQuoteToNote(quotedText, cue.startTime);
    setSavedQuoteCueId(cue.id);
    setTranscriptStatusMsg('Saved quote to Vault note.');
    setTimeout(() => {
      setSavedQuoteCueId(prev => (prev === cue.id ? null : prev));
    }, 1800);
  };

  const stopAiTranscription = useCallback(() => {
    transcribeAbortRef.current?.abort();
    transcribeAbortRef.current = null;
    setIsAiTranscribing(false);
    setTranscriptStatusMsg('AI transcription paused. Completed segments are saved.');
  }, []);

  const startAiTranscription = useCallback(
    async (includeEarlierSegments = false) => {
      transcribeAbortRef.current?.abort();
      const abortController = new AbortController();
      transcribeAbortRef.current = abortController;

      setRightTab('transcript');
      setTranscribeError(null);
      setIsAiTranscribing(true);
      setTranscriptStatusMsg('Starting Gemini AI audio transcription from current position...');

      try {
        const result = await transcribeAudioProgressive({
          bookId: book.id,
          bookTitle: book.title,
          audioBlobUrl,
          startFromSeconds: latestTimeRef.current || 0,
          existingCues: transcript?.cues || [],
          includeEarlierSegments,
          signal: abortController.signal,
          onProgress: p => setTranscribeProgress(p),
          onChunkReady: cues => {
            if (onMergeCuesRef.current) {
              onMergeCuesRef.current(cues);
            } else if (onAppendCueRef.current) {
              cues.forEach(c => onAppendCueRef.current?.(c));
            }
          },
        });

        if (!abortController.signal.aborted) {
          setTranscriptStatusMsg(
            result.totalAdded > 0
              ? `AI transcribed ${result.totalAdded} synced transcript cues.`
              : 'All audio segments are already transcribed and cached.'
          );
        }
      } catch (err: unknown) {
        if (!abortController.signal.aborted) {
          const msg = err instanceof Error ? err.message : 'AI transcription failed.';
          setTranscribeError(msg);
          setTranscriptStatusMsg(`Transcription error: ${msg}`);
        }
      } finally {
        if (transcribeAbortRef.current === abortController) {
          transcribeAbortRef.current = null;
        }
        setIsAiTranscribing(false);
      }
    },
    [audioBlobUrl, book.id, book.title, transcript?.cues]
  );

  const handleExportTranscript = (format: 'vtt' | 'md') => {
    const cues = transcript?.cues || [];
    if (cues.length === 0) return;
    const safeTitle = book.title.replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '-') || 'transcript';
    const content =
      format === 'vtt'
        ? formatTranscriptAsVtt(cues)
        : formatTranscriptAsMarkdown(book.title, cues);
    const mime = format === 'vtt' ? 'text/vtt;charset=utf-8' : 'text/markdown;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeTitle}.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setTranscriptStatusMsg(`Exported transcript as .${format.toUpperCase()}.`);
  };

  const filteredCues = useMemo(() => {
    const cues = transcript?.cues || [];
    const q = transcriptSearch.trim().toLowerCase();
    if (!q) return cues;
    return cues.filter(
      c =>
        c.text.toLowerCase().includes(q) ||
        (c.speaker && c.speaker.toLowerCase().includes(q))
    );
  }, [transcript?.cues, transcriptSearch]);

  // Unified multi-part audiobook progress computation
  const seriesStats = useMemo(() => {
    if (seriesParts.length <= 1) return null;
    let totalDur = 0;
    let elapsedDur = 0;
    let currentPartIndex = 0;

    seriesParts.forEach((p, idx) => {
      const partDur = p.id === book.id ? duration : (p.totalAudioDuration || 300);
      totalDur += partDur;
      if (p.id === book.id) {
        currentPartIndex = idx;
        elapsedDur += Math.min(partDur, currentTime);
      } else {
        elapsedDur += Math.min(partDur, p.currentAudioTime || (p.progress || 0) * partDur);
      }
    });

    return {
      currentPartNumber: currentPartIndex + 1,
      totalParts: seriesParts.length,
      totalDuration: totalDur,
      elapsedDuration: elapsedDur,
      percent: totalDur > 0 ? Math.min(100, Math.round((elapsedDur / totalDur) * 100)) : 0
    };
  }, [seriesParts, book.id, currentTime, duration]);

  return (
    <div className="flex flex-col h-full bg-[var(--surface-pane)] text-[var(--text-normal)] select-none">
      {/* Real HTML5 Audio Element (preload="metadata", no loading="lazy" since hidden) */}
      {audioBlobUrl && (
        <audio
          key={book.id}
          ref={audioRef}
          src={audioBlobUrl}
          preload="metadata"
          onLoadedMetadata={() => {
            const el = audioRef.current;
            if (!el) return;
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setDuration(el.duration);
              latestDurationRef.current = el.duration;
              // Restore saved timestamp if not finished
              const resumeAt = book.currentAudioTime && book.currentAudioTime < el.duration - 3
                ? book.currentAudioTime
                : 0;
              if (resumeAt > 0 && Math.abs(el.currentTime - resumeAt) > 1) {
                el.currentTime = resumeAt;
                setCurrentTime(resumeAt);
              }
              el.playbackRate = playbackSpeed;
              el.muted = isMuted;
              reportProgressThrottled(el.currentTime, el.duration, true);
              if (pendingAutoPlayRef.current) {
                pendingAutoPlayRef.current = false;
                el.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
              }
            }
          }}
          onTimeUpdate={() => {
            const el = audioRef.current;
            if (!el) return;
            setCurrentTime(el.currentTime);
            reportProgressThrottled(el.currentTime, el.duration || duration, false);
          }}
          onPause={() => {
            if (audioRef.current) {
              reportProgressThrottled(audioRef.current.currentTime, audioRef.current.duration || duration, true);
            }
          }}
          onEnded={() => {
            const dur = audioRef.current?.duration || duration;
            reportProgressThrottled(dur, dur, true);
            if (book.nextEpisodeId && onNextEpisodeRef.current) {
              // Keep continuous playback into the next connected part!
              onNextEpisodeRef.current();
            } else {
              setIsPlaying(false);
            }
          }}
        />
      )}

      {/* Top Header */}
      <div className="px-3.5 sm:px-6 py-2.5 sm:py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-secondary)] gap-2 sm:gap-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-950/60 text-amber-400 border border-amber-800/40 uppercase">
              Audiobook
            </span>
            {seriesStats && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-950/70 text-purple-300 border border-purple-700/40 font-semibold">
                Part {seriesStats.currentPartNumber}/{seriesStats.totalParts} • {seriesStats.percent}%
              </span>
            )}
            {audioBlobUrl && (
              <span className="hidden sm:inline text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/60 text-emerald-300 border border-emerald-800/40 font-semibold">
                NATIVE AUDIO
              </span>
            )}
          </div>
          <h1 className="text-sm sm:text-base font-bold text-[var(--text-normal)] mt-0.5 truncate">{book.title}</h1>
          <p className="text-[11px] sm:text-xs text-[var(--text-muted)] truncate">
            {book.author}
            {book.seriesTitle ? ` • ${book.seriesTitle}` : ''}
          </p>
        </div>

        {/* Action Controls: Pure AI Transcribe (directly from audio file, no microphone needed) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {isAiTranscribing ? (
            <button
              type="button"
              onClick={stopAiTranscription}
              title="Pause Gemini AI transcription (already finished segments stay saved)"
              aria-label="Stop AI Transcription"
              className="touch-target px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 border bg-rose-600 hover:bg-rose-500 text-white border-rose-400 shadow-md transition-all"
            >
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Stop AI</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startAiTranscription(false)}
              title="Transcribe audiobook directly from audio file with Gemini AI starting at your current playback position"
              aria-label="AI Transcribe Audio"
              className="touch-target px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 border bg-purple-950/70 hover:bg-purple-900/70 text-purple-200 border-purple-600/60 shadow-xs transition-all"
            >
              <Sparkles className="w-3.5 h-3.5 text-purple-300" aria-hidden="true" />
              <span className="hidden sm:inline">AI Transcribe</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content: Responsive Mobile Stack -> Desktop Side-by-Side */}
      <div className="flex-1 flex flex-col md:flex-row overflow-y-auto md:overflow-hidden">
        {/* Left Player Card */}
        <div className="w-full md:w-80 border-b md:border-b-0 md:border-r border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5 md:p-5 flex flex-col justify-between shrink-0 md:overflow-y-auto">
          <div className="space-y-3 md:space-y-4">
            {/* Cover & Visualizer (Compact banner on mobile, square card on desktop) */}
            <div className="w-full h-28 md:h-auto md:aspect-square rounded-2xl bg-gradient-to-br from-purple-900/60 to-indigo-950/80 border border-purple-500/20 shadow-xl flex flex-row md:flex-col items-center justify-start md:justify-center gap-3 md:gap-0 p-3 md:p-6 text-left md:text-center relative overflow-hidden">
              {book.coverUrl && !book.coverUrl.startsWith('blob:') ? (
                <>
                  <img
                    src={book.coverUrl}
                    alt={book.title}
                    className="w-20 h-20 md:w-full md:h-full rounded-xl md:rounded-none object-cover md:absolute md:inset-0 shrink-0 shadow-md"
                  />
                  <div className="md:hidden min-w-0 flex-1 pr-1">
                    <div className="font-bold text-xs text-white line-clamp-2">{book.title}</div>
                    <div className="text-[11px] text-purple-200/80 truncate mt-0.5">{book.author}</div>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-16 h-16 md:w-20 md:h-20 rounded-full bg-purple-500/20 border border-purple-400/30 flex items-center justify-center md:mb-3 shrink-0">
                    <span className="text-2xl md:text-3xl text-purple-300">🎧</span>
                  </div>
                  <div className="min-w-0 flex-1 md:flex-none">
                    <div className="font-semibold text-xs md:text-sm text-[var(--text-normal)] line-clamp-2">{book.title}</div>
                    <div className="text-[11px] md:text-xs text-[var(--text-faint)] mt-0.5 truncate">{book.author}</div>
                  </div>
                </>
              )}

              {/* Encrypted Turso Cloud Download Overlay */}
              {cloudDownloadPercent !== null && (
                <div className="absolute inset-0 bg-black/85 backdrop-blur-xs flex flex-col items-center justify-center p-3 text-center space-y-1.5 z-20">
                  <CloudDownload className="w-6 h-6 text-cyan-400 animate-bounce" />
                  <span className="text-xs font-semibold text-white">Decrypting from Turso • {cloudDownloadPercent}%</span>
                  <progress
                    value={cloudDownloadPercent}
                    max={100}
                    className="w-36 h-1.5 rounded-full overflow-clip bg-zinc-800 accent-cyan-400"
                  />
                </div>
              )}

              {/* Animated waveform bars */}
              <div className="hidden md:flex absolute bottom-3 left-4 right-4 items-end justify-center gap-1 h-6 bg-black/55 backdrop-blur-xs py-1 px-3 rounded-xl border border-white/10">
                {[12, 24, 18, 30, 16, 28, 22, 14, 26, 20].map((h, i) => (
                  <div
                    key={i}
                    className="w-1.5 bg-purple-400/90 rounded-full transition-all duration-300"
                    style={{
                      height: isPlaying ? `${Math.max(4, Math.abs(h * Math.sin(currentTime * 3 + i)))}px` : '4px'
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Unified Multi-Part Series Status & Prev/Next Bar */}
            {(book.seriesTitle || seriesStats) && (
              <div className="bg-amber-950/35 border border-amber-800/40 rounded-xl p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase font-mono text-amber-400 font-semibold tracking-wider">
                      {seriesStats
                        ? `Part ${seriesStats.currentPartNumber} of ${seriesStats.totalParts}`
                        : 'Audiobook Series'}
                    </div>
                    <div className="text-amber-100 font-medium truncate">
                      {book.seriesTitle || book.title}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => onPrevEpisode?.()}
                      disabled={!book.prevEpisodeId}
                      className="p-1.5 rounded-lg bg-amber-900/60 hover:bg-amber-800 disabled:opacity-30 disabled:pointer-events-none text-amber-100 transition-colors"
                      title="Previous Part"
                      aria-label="Previous Part"
                    >
                      <SkipBack className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onNextEpisode?.()}
                      disabled={!book.nextEpisodeId}
                      className="p-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-30 disabled:pointer-events-none text-white transition-colors"
                      title="Next Part"
                      aria-label="Next Part"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {seriesStats && (
                  <div className="space-y-1">
                    <div className="w-full h-1.5 rounded-full bg-black/40 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-500 to-purple-500 transition-all"
                        style={{ width: `${seriesStats.percent}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] font-mono text-amber-300/80">
                      <span>Book Total: {formatTime(seriesStats.elapsedDuration)}</span>
                      <span>{formatTime(seriesStats.totalDuration)} ({seriesStats.percent}%)</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Embedded Chapters inside current file */}
            {book.chapters && book.chapters.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-[var(--text-faint)] uppercase tracking-wider">
                  Chapters
                </div>
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {book.chapters.map(ch => {
                    const isCurrentChapter = currentTime >= ch.startTime && currentTime <= ch.endTime;
                    return (
                      <div
                        key={ch.id}
                        onClick={() => handleSeek(ch.startTime)}
                        className={`px-2.5 py-1.5 rounded cursor-pointer text-xs flex items-center justify-between transition-colors ${
                          isCurrentChapter
                            ? 'bg-[var(--accent)] text-white font-medium'
                            : 'text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-normal)]'
                        }`}
                      >
                        <span className="truncate">{ch.title}</span>
                        <span className="text-[10px] opacity-70 font-mono">{formatTime(ch.startTime)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Controls Footer */}
          <div className="space-y-4 pt-4 border-t border-[var(--border-subtle)] mt-4">
            {/* Scrubber */}
            <div className="space-y-1">
              <input
                type="range"
                min="0"
                max={Math.max(1, duration)}
                value={Math.min(currentTime, Math.max(1, duration))}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="Audio seek position"
                className="w-full h-1.5 bg-[var(--bg-tertiary)] accent-[var(--accent)] rounded-lg cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-mono text-[var(--text-faint)]">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            {/* Primary Transport Buttons */}
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={() => onPrevEpisode?.()}
                disabled={!book.prevEpisodeId}
                title="Previous Part"
                className="p-2 text-[var(--text-muted)] hover:text-white disabled:opacity-25 hover:bg-[var(--bg-tertiary)] rounded-full transition-colors"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                onClick={() => handleSeek(Math.max(0, currentTime - 15))}
                title="Rewind 15 seconds"
                className="p-2 text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] rounded-full transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                onClick={() => setIsPlaying(prev => !prev)}
                disabled={isLoadingAudio}
                title={isPlaying ? 'Pause' : 'Play'}
                className="w-12 h-12 rounded-full bg-[var(--accent)] hover:opacity-90 disabled:opacity-40 text-white flex items-center justify-center shadow-lg shadow-purple-900/40 transition-transform active:scale-95"
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
              </button>

              <button
                onClick={() => handleSeek(Math.min(duration, currentTime + 15))}
                title="Forward 15 seconds"
                className="p-2 text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] rounded-full transition-colors"
              >
                <RotateCw className="w-4 h-4" />
              </button>

              <button
                onClick={() => onNextEpisode?.()}
                disabled={!book.nextEpisodeId}
                title="Next Part"
                className="p-2 text-[var(--text-muted)] hover:text-white disabled:opacity-25 hover:bg-[var(--bg-tertiary)] rounded-full transition-colors"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            {/* Speed, Mute & Sleep Timer */}
            <div className="flex items-center justify-between text-xs pt-2 gap-1">
              <div className="flex items-center gap-0.5">
                {[0.75, 1.0, 1.25, 1.5, 2.0].map(s => (
                  <button
                    key={s}
                    onClick={() => setPlaybackSpeed(s)}
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] transition-colors ${
                      playbackSpeed === s
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-faint)] hover:text-[var(--text-normal)]'
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => setIsMuted(m => !m)}
                  className="p-1 rounded text-[var(--text-faint)] hover:text-white"
                  title={isMuted ? 'Unmute' : 'Mute'}
                >
                  {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  onClick={() => {
                    const options = [null, 15, 30, 45, 60];
                    const nextIdx = (options.indexOf(sleepTimerMinutes) + 1) % options.length;
                    setSleepTimerMinutes(options[nextIdx]);
                  }}
                  className={`flex items-center gap-1 text-[11px] px-2 py-1 rounded transition-colors ${
                    sleepTimerMinutes
                      ? 'bg-purple-950/60 text-purple-300 border border-purple-800/40'
                      : 'text-[var(--text-faint)] hover:text-[var(--text-normal)]'
                  }`}
                  title="Sleep Timer"
                >
                  <Moon className="w-3 h-3" />
                  <span>{sleepTimerMinutes ? `${sleepTimerMinutes}m` : 'Off'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Pane: Connected Parts Playlist & Synced Transcript */}
        <div className="min-h-[300px] md:min-h-0 flex-1 flex flex-col bg-[var(--surface-pane)] md:overflow-hidden">
          {/* Subheader Tabs */}
          <div className="px-3.5 sm:px-5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between text-xs gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setRightTab('parts')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  rightTab === 'parts'
                    ? 'bg-[var(--accent)] text-white shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-white hover:bg-[var(--bg-tertiary)]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Parts ({Math.max(1, seriesParts.length)})</span>
              </button>
              <button
                onClick={() => setRightTab('transcript')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  rightTab === 'transcript'
                    ? 'bg-[var(--accent)] text-white shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-white hover:bg-[var(--bg-tertiary)]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Transcript</span>
              </button>
            </div>

            {rightTab === 'parts' && onManageSeries && (
              <button
                type="button"
                onClick={onManageSeries}
                className="px-2.5 py-1 rounded-lg bg-[var(--bg-tertiary)] hover:bg-cyan-950/50 border border-[var(--border-subtle)] text-cyan-300 text-[11px] font-medium flex items-center gap-1 transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Manage / Link Parts</span>
              </button>
            )}

            {rightTab === 'transcript' && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  aria-pressed={autoFollow}
                  onClick={() => setAutoFollow(prev => !prev)}
                  className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition-colors ${
                    autoFollow
                      ? 'bg-purple-950/50 border-purple-600/60 text-purple-200'
                      : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                  }`}
                  title={autoFollow ? 'Auto-following active spoken cue' : 'Auto-follow paused — click to resume'}
                >
                  {autoFollow ? (
                    <Lock className="w-3 h-3" aria-hidden="true" />
                  ) : (
                    <Unlock className="w-3 h-3" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">Auto-Follow</span>
                </button>

                {transcript && transcript.cues.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleExportTranscript('vtt')}
                      className="px-2 py-1 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-muted)] hover:text-[var(--text-normal)] text-[11px] font-mono flex items-center gap-1 transition-colors"
                      title="Export synced captions as WebVTT (.vtt)"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      <span>.VTT</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportTranscript('md')}
                      className="px-2 py-1 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-muted)] hover:text-[var(--text-normal)] text-[11px] font-mono flex items-center gap-1 transition-colors"
                      title="Export transcript as Markdown (.md)"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      <span>.MD</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Live status announcements for screen readers */}
          <p role="status" className="sr-only">
            {transcriptStatusMsg}
          </p>

          {/* Tab 1: Connected Audiobook Parts Playlist */}
          {rightTab === 'parts' ? (
            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {seriesParts.length <= 1 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-8 text-[var(--text-muted)] space-y-3">
                  <Layers className="w-10 h-10 text-amber-400/60" />
                  <p className="font-semibold text-sm text-[var(--text-normal)]">Single Audio File</p>
                  <p className="text-xs max-w-sm">
                    Upload multiple parts together or click &ldquo;Manage / Link Parts&rdquo; above to connect other audiobook files into one seamless multi-part book.
                  </p>
                </div>
              ) : (
                seriesParts.map((part, idx) => {
                  const isCurrent = part.id === book.id;
                  const partDur = isCurrent ? duration : (part.totalAudioDuration || 300);
                  const partTime = isCurrent ? currentTime : (part.currentAudioTime || 0);
                  const partPct = partDur > 0 ? Math.min(100, Math.round((partTime / partDur) * 100)) : Math.round((part.progress || 0) * 100);
                  const isFinished = partPct >= 97;

                  return (
                    <button
                      key={part.id}
                      type="button"
                      onClick={() => {
                        if (isCurrent) {
                          setIsPlaying(p => !p);
                        } else if (onSelectPart) {
                          onSelectPart(part, true);
                        }
                      }}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-center gap-3 ${
                        isCurrent
                          ? 'bg-purple-950/40 border-purple-500/60 shadow-md'
                          : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] hover:border-amber-500/50 hover:bg-[var(--bg-tertiary)]'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center font-mono text-xs font-bold shrink-0 ${
                          isCurrent
                            ? 'bg-[var(--accent)] text-white'
                            : isFinished
                            ? 'bg-emerald-950/70 text-emerald-400 border border-emerald-700/40'
                            : 'bg-[var(--bg-primary)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                        }`}
                      >
                        {isCurrent && isPlaying ? (
                          <Pause className="w-4 h-4" />
                        ) : isFinished ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          `#${part.episodeNumber ?? idx + 1}`
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-semibold truncate ${isCurrent ? 'text-white' : 'text-[var(--text-normal)]'}`}>
                            {part.title}
                          </span>
                          <span className="text-[10px] font-mono text-[var(--text-faint)] shrink-0">
                            {formatTime(partDur)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1 rounded-full bg-[var(--bg-primary)] overflow-hidden">
                            <div
                              className={`h-full transition-all ${isFinished ? 'bg-emerald-500' : 'bg-[var(--accent)]'}`}
                              style={{ width: `${partPct}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-mono text-[var(--text-muted)] w-8 text-right">
                            {partPct}%
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          ) : (
            /* Tab 2: Pure AI Transcript Studio */
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {/* Progressive AI Transcription Banner */}
              {isAiTranscribing && transcribeProgress && (
                <div className="px-4 py-2.5 bg-purple-950/40 border-b border-purple-700/40 flex items-center justify-between gap-3 text-xs shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <Loader2 className="w-4 h-4 animate-spin text-purple-300 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-purple-100 truncate">
                          {transcribeProgress.phase === 'decoding'
                            ? 'Decoding audio track locally...'
                            : `AI Transcribing ${formatTime(transcribeProgress.currentWindowStart)} – ${formatTime(
                                transcribeProgress.currentWindowEnd
                              )}`}
                        </span>
                        <span className="font-mono text-[10px] text-purple-300 shrink-0">
                          {transcribeProgress.completedChunks}/{transcribeProgress.totalChunks}
                        </span>
                      </div>
                      <progress
                        value={transcribeProgress.completedChunks}
                        max={Math.max(1, transcribeProgress.totalChunks)}
                        className="w-full h-1.5 rounded-full overflow-clip bg-purple-950 accent-purple-400"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={stopAiTranscription}
                    className="px-2.5 py-1 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white text-[11px] font-medium shrink-0"
                  >
                    Pause
                  </button>
                </div>
              )}

              {/* Error Banner */}
              {transcribeError && (
                <div className="px-4 py-2 bg-rose-950/40 border-b border-rose-800/50 flex items-center justify-between gap-2 text-xs text-rose-200 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">{transcribeError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTranscribeError(null)}
                    className="p-1 rounded hover:bg-rose-900/50"
                    aria-label="Dismiss transcription error"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Search & Continue-Transcribing Strip (when cues exist) */}
              {transcript && transcript.cues.length > 0 && (
                <div className="px-3.5 sm:px-5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]/60 flex items-center gap-2 text-xs shrink-0 flex-wrap">
                  <div className="relative flex-1 min-w-[160px]">
                    <Search
                      className="w-3.5 h-3.5 text-[var(--text-faint)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={transcriptSearch}
                      onChange={e => setTranscriptSearch(e.target.value)}
                      placeholder={`Search ${transcript.cues.length} transcript cues...`}
                      aria-label="Search transcript"
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-base sm:text-xs text-[var(--text-normal)] placeholder:text-[var(--text-faint)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  {!isAiTranscribing && audioBlobUrl && (
                    <button
                      type="button"
                      onClick={() => void startAiTranscription(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-purple-950/60 hover:bg-purple-900/60 border border-purple-700/50 text-purple-200 text-[11px] font-medium flex items-center gap-1 shrink-0 transition-colors"
                      title="Fill in any remaining untranscribed audio segments (skips already cached parts)"
                    >
                      <Sparkles className="w-3 h-3 text-purple-300" aria-hidden="true" />
                      <span>Transcribe Rest</span>
                    </button>
                  )}
                </div>
              )}

              {/* Scrollable Synced Transcript Cue List */}
              <div
                ref={transcriptContainerRef}
                className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 font-serif text-sm leading-relaxed"
              >
                {!transcript || transcript.cues.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-6 text-[var(--text-muted)]">
                    <div className="w-14 h-14 rounded-2xl bg-purple-950/60 border border-purple-700/40 text-purple-300 flex items-center justify-center mb-3 shadow-inner">
                      <Sparkles className="w-7 h-7" aria-hidden="true" />
                    </div>
                    <p className="font-sans font-semibold text-sm text-[var(--text-normal)]">
                      AI Audio Transcript Studio
                    </p>
                    <p className="font-sans text-xs text-[var(--text-faint)] mt-1.5 max-w-sm leading-relaxed">
                      Gemini AI transcribes directly from your audiobook audio file — works with headphones, offline-cached audio, and detects speakers automatically.
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2 font-sans">
                      <button
                        type="button"
                        disabled={isAiTranscribing}
                        onClick={() => void startAiTranscription(false)}
                        className="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 bg-[var(--accent)] hover:opacity-90 disabled:opacity-50 text-white shadow-lg transition-all"
                      >
                        {isAiTranscribing ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="w-4 h-4" aria-hidden="true" />
                        )}
                        <span>
                          {isAiTranscribing
                            ? 'Transcribing...'
                            : currentTime > 30
                              ? `Transcribe from ${formatTime(currentTime)}`
                              : 'AI Transcribe Audio'}
                        </span>
                      </button>
                      {currentTime > 30 && !isAiTranscribing && (
                        <button
                          type="button"
                          onClick={() => void startAiTranscription(true)}
                          className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-normal)] transition-colors"
                        >
                          Transcribe Full File
                        </button>
                      )}
                    </div>
                    <p className="font-sans text-[11px] text-[var(--text-faint)] mt-3">
                      Or upload a sidecar <span className="font-mono">.VTT</span> /{' '}
                      <span className="font-mono">.SRT</span> file via Upload.
                    </p>
                  </div>
                ) : filteredCues.length === 0 ? (
                  <div className="py-12 text-center font-sans text-xs text-[var(--text-muted)] space-y-2">
                    <FileText className="w-8 h-8 text-[var(--text-faint)] mx-auto" />
                    <p>No transcript cues match &ldquo;{transcriptSearch}&rdquo;.</p>
                  </div>
                ) : (
                  filteredCues.map(cue => {
                    const isActive = cue.id === activeCueId;
                    const justSaved = savedQuoteCueId === cue.id;
                    return (
                      <div
                        key={cue.id}
                        id={cue.id}
                        onClick={() => handleSeekCue(cue)}
                        className={`p-3 rounded-xl transition-all duration-200 cursor-pointer border group ${
                          isActive
                            ? 'bg-purple-950/35 border-purple-500/50 shadow-sm'
                            : 'border-transparent hover:bg-[var(--bg-tertiary)]/70 hover:border-[var(--border-subtle)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--text-faint)] mb-1.5 select-none">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded ${
                                isActive
                                  ? 'bg-purple-600/30 text-purple-300 font-semibold'
                                  : 'bg-[var(--bg-primary)] text-[var(--text-muted)]'
                              }`}
                            >
                              {formatTime(cue.startTime)}
                            </span>
                            {cue.speaker && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-950/50 border border-amber-800/40 text-amber-300 font-sans text-[10px] font-medium truncate">
                                {cue.speaker}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0 font-sans">
                            {onOpenAskAi && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  onOpenAskAi(`[${formatTime(cue.startTime)}] ${cue.text}`);
                                }}
                                className="px-2 py-0.5 rounded-md bg-purple-950/50 hover:bg-purple-800/60 text-purple-300 text-[10px] font-medium flex items-center gap-1 transition-colors"
                                title="Ask Gemini AI about this spoken passage"
                              >
                                <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                                <span>Ask AI</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={e => handleQuoteCue(cue, e)}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-medium flex items-center gap-1 transition-colors ${
                                justSaved
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[var(--text-muted)] hover:text-[var(--text-normal)]'
                              }`}
                              title="Save spoken quote with timestamp to Vault Note"
                            >
                              {justSaved ? (
                                <>
                                  <Check className="w-2.5 h-2.5" aria-hidden="true" />
                                  <span>Saved</span>
                                </>
                              ) : (
                                  <>
                                    <Plus className="w-2.5 h-2.5" aria-hidden="true" />
                                    <span>Quote</span>
                                  </>
                                )}
                              </button>
                              {onReflectInSolis && (
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    onReflectInSolis({
                                      bookId: book.id,
                                      bookTitle: book.title,
                                      bookAuthor: book.author,
                                      resumeSpot: formatTime(cue.startTime),
                                      progressPct: duration > 0 ? Math.round((currentTime / duration) * 100) : undefined,
                                      quoteText: cue.text,
                                      quoteLocation: formatTime(cue.startTime),
                                      source: 'selection',
                                    });
                                  }}
                                  className="px-2 py-0.5 rounded-md bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700/40 text-amber-300 text-[10px] font-semibold flex items-center gap-1 transition-colors"
                                  title="Reflect on this spoken passage in Solis"
                                >
                                  <Feather className="w-2.5 h-2.5" aria-hidden="true" />
                                  <span>Solis</span>
                                </button>
                              )}
                            </div>
                        </div>

                        <p
                          className={`text-[15px] leading-relaxed select-text ${
                            isActive ? 'text-[var(--text-normal)] font-medium' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {cue.words ? (
                            cue.words.map((w, wIdx) => {
                              const isWordActive = currentTime >= w.start && currentTime <= w.end;
                              return (
                                <span
                                  key={wIdx}
                                  onClick={e => handleSeekWord(w.start, e)}
                                  className={`transition-colors duration-150 inline-block mr-1 rounded px-0.5 ${
                                    isWordActive
                                      ? 'bg-purple-500/40 text-purple-200 font-bold'
                                      : 'hover:text-purple-300 hover:bg-purple-950/20'
                                  }`}
                                >
                                  {w.word}
                                </span>
                              );
                            })
                          ) : (
                            cue.text
                          )}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
