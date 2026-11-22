'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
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
  Highlighter,
  List,
  Sparkles,
  Mic,
  MicOff,
  SkipBack,
  SkipForward,
  CheckCircle2,
  Layers,
  Settings2,
  CloudDownload
} from 'lucide-react';
import { Book } from '@/types/book';
import { AudiobookTranscript, TranscriptCue } from '@/types/transcript';
import { formatTime } from '@/lib/parsers/audioParser';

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
  onAppendTranscriptCue?: (cue: TranscriptCue) => void;
  onNextEpisode?: () => void;
  onPrevEpisode?: () => void;
  onSelectPart?: (partBook: Book, autoPlay?: boolean) => void;
  onManageSeries?: () => void;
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
  onAppendTranscriptCue,
  onNextEpisode,
  onPrevEpisode,
  onSelectPart,
  onManageSeries
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(book.currentAudioTime || 0);
  const [duration, setDuration] = useState(book.totalAudioDuration || 180);
  const [playbackSpeed, setPlaybackSpeed] = useState(book.playbackSpeed || 1.0);
  const [isMuted, setIsMuted] = useState(false);
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<number | null>(null);
  const [activeCueId, setActiveCueId] = useState<string | null>(null);
  const [selectedQuote, setSelectedQuote] = useState<{ text: string; time: number } | null>(null);
  const [isTtsActive, setIsTtsActive] = useState(false);
  const [isLiveTranscribing, setIsLiveTranscribing] = useState(false);
  const [copiedSuccess, setCopiedSuccess] = useState(false);
  const [rightTab, setRightTab] = useState<'parts' | 'transcript'>(
    seriesParts.length > 1 && (!transcript || transcript.cues.length === 0) ? 'parts' : 'transcript'
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);
  const sleepTimerRef = useRef<NodeJS.Timeout | null>(null);
  const recognitionRef = useRef<any>(null);
  const isLiveTranscribingRef = useRef(false);

  // Ref-stabilize callbacks to completely eliminate infinite render/IDB write loops
  const onUpdateProgressRef = useRef(onUpdateProgress);
  onUpdateProgressRef.current = onUpdateProgress;
  const onNextEpisodeRef = useRef(onNextEpisode);
  onNextEpisodeRef.current = onNextEpisode;
  const onPrevEpisodeRef = useRef(onPrevEpisode);
  onPrevEpisodeRef.current = onPrevEpisode;

  const lastPersistedMsRef = useRef<number>(0);
  const latestTimeRef = useRef<number>(book.currentAudioTime || 0);
  const latestDurationRef = useRef<number>(book.totalAudioDuration || 180);
  const pendingAutoPlayRef = useRef<boolean>(autoPlayOnLoad);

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

  // Track active transcript cue
  useEffect(() => {
    if (!transcript) return;
    const current = transcript.cues.find(
      c => currentTime >= c.startTime && currentTime <= c.endTime
    );
    if (current && current.id !== activeCueId) {
      setActiveCueId(current.id);
      const cueEl = document.getElementById(current.id);
      if (cueEl && transcriptContainerRef.current) {
        cueEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }, [currentTime, transcript, activeCueId]);

  // Sleep Timer countdown
  useEffect(() => {
    if (sleepTimerMinutes !== null && sleepTimerMinutes > 0) {
      sleepTimerRef.current = setTimeout(() => {
        setIsPlaying(false);
        setSleepTimerMinutes(null);
        reportProgressThrottled(latestTimeRef.current, latestDurationRef.current, true);
      }, sleepTimerMinutes * 60 * 1000);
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

  const handleExtractQuote = () => {
    if (!selectedQuote) return;
    onExtractQuoteToNote(selectedQuote.text, selectedQuote.time);
    setCopiedSuccess(true);
    setTimeout(() => {
      setCopiedSuccess(false);
      setSelectedQuote(null);
    }, 2000);
  };

  const handleToggleTts = () => {
    if (!('speechSynthesis' in window)) return;
    if (isTtsActive) {
      window.speechSynthesis.cancel();
      setIsTtsActive(false);
    } else {
      const activeCue = transcript?.cues.find(c => c.id === activeCueId) || transcript?.cues[0];
      if (!activeCue) return;
      const utter = new SpeechSynthesisUtterance(activeCue.text);
      utter.rate = playbackSpeed;
      utter.onend = () => setIsTtsActive(false);
      window.speechSynthesis.speak(utter);
      setIsTtsActive(true);
    }
  };

  const handleToggleLiveTranscribe = () => {
    const SpeechRecognition = typeof window !== 'undefined' &&
      ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

    if (!SpeechRecognition) {
      alert('Web Speech Recognition is not supported in this browser engine. Please test in Google Chrome, Chromium, or Safari.');
      return;
    }

    if (isLiveTranscribing) {
      isLiveTranscribingRef.current = false;
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
        recognitionRef.current = null;
      }
      setIsLiveTranscribing(false);
    } else {
      try {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.lang = 'en-US';

        recognition.onresult = (event: any) => {
          const lastIdx = event.results.length - 1;
          const result = event.results[lastIdx];
          if (result && result.isFinal) {
            const transcriptText = result[0]?.transcript?.trim();
            if (transcriptText && onAppendTranscriptCue) {
              const startT = Math.max(0, Math.floor(latestTimeRef.current - 2));
              const endT = Math.ceil(latestTimeRef.current + 2);
              onAppendTranscriptCue({
                id: `cue-${Date.now()}`,
                startTime: startT,
                endTime: endT,
                text: transcriptText
              });
            }
          }
        };

        recognition.onend = () => {
          if (isLiveTranscribingRef.current) {
            try { recognition.start(); } catch {}
          }
        };

        recognition.start();
        recognitionRef.current = recognition;
        isLiveTranscribingRef.current = true;
        setIsLiveTranscribing(true);
      } catch (err) {
        console.error('Failed to start speech recognition:', err);
      }
    }
  };

  useEffect(() => {
    return () => {
      isLiveTranscribingRef.current = false;
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
      }
    };
  }, []);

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

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            onClick={handleToggleLiveTranscribe}
            title="Toggle Web Speech live auto-transcription engine"
            aria-label="Toggle live transcription"
            className={`touch-target px-2.5 sm:px-3 py-1.5 rounded-lg text-xs flex items-center justify-center gap-1.5 border transition-all ${
              isLiveTranscribing
                ? 'bg-rose-600 text-white border-rose-400 animate-pulse shadow-lg shadow-rose-950/50'
                : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-normal)]'
            }`}
          >
            {isLiveTranscribing ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isLiveTranscribing ? 'Transcribing' : 'Live Transcribe'}</span>
          </button>

          <button
            onClick={handleToggleTts}
            title="Toggle browser Speech Synthesis voice reading"
            aria-label="Toggle text to speech"
            className={`touch-target px-2.5 sm:px-3 py-1.5 rounded-lg text-xs flex items-center justify-center gap-1.5 border transition-colors ${
              isTtsActive
                ? 'bg-amber-600 text-white border-amber-500'
                : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-normal)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isTtsActive ? 'Speaking' : 'TTS'}</span>
          </button>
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
                onClick={onManageSeries}
                className="px-2.5 py-1 rounded-lg bg-[var(--bg-tertiary)] hover:bg-cyan-950/50 border border-[var(--border-subtle)] text-cyan-300 text-[11px] font-medium flex items-center gap-1 transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Manage / Link Parts</span>
              </button>
            )}

            {rightTab === 'transcript' && selectedQuote && (
              <div className="flex items-center gap-2 animate-in fade-in">
                <span className="text-[11px] text-purple-300 italic max-w-xs truncate">
                  &ldquo;{selectedQuote.text}&rdquo;
                </span>
                <button
                  onClick={handleExtractQuote}
                  className="px-2.5 py-1 rounded-md bg-[var(--accent)] text-white text-xs flex items-center gap-1 hover:opacity-90"
                >
                  {copiedSuccess ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3 h-3" />
                      <span>Quote to Note</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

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
            /* Tab 2: Interactive Synced Transcript */
            <div
              ref={transcriptContainerRef}
              className="flex-1 overflow-y-auto p-6 space-y-4 font-serif text-sm leading-relaxed"
            >
              {!transcript || transcript.cues.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-8 text-[var(--text-muted)]">
                  <FileText className="w-10 h-10 text-[var(--text-faint)] mb-2" />
                  <p className="font-sans font-medium">No transcript available for this audio file.</p>
                  <p className="font-sans text-xs text-[var(--text-faint)] mt-1 max-w-sm">
                    Import a .VTT, .SRT, or .LRC sidecar transcript file, or start real-time speech-to-text recognition directly from the player!
                  </p>
                  <button
                    onClick={handleToggleLiveTranscribe}
                    className={`mt-4 px-4 py-2 rounded-lg text-xs font-sans font-medium flex items-center gap-2 border transition-all ${
                      isLiveTranscribing
                        ? 'bg-rose-600 text-white border-rose-400 animate-pulse'
                        : 'bg-purple-600 hover:bg-purple-500 text-white border-purple-400 shadow-md'
                    }`}
                  >
                    <Mic className="w-4 h-4" />
                    <span>{isLiveTranscribing ? 'Listening & Transcribing Live...' : 'Start Live In-Browser Transcription'}</span>
                  </button>
                </div>
              ) : (
                transcript.cues.map((cue) => {
                  const isActive = cue.id === activeCueId;
                  return (
                    <div
                      key={cue.id}
                      id={cue.id}
                      onClick={() => handleSeekCue(cue)}
                      className={`p-3 rounded-xl transition-all duration-200 cursor-pointer border group ${
                        isActive
                          ? 'bg-purple-950/30 border-purple-500/40 shadow-sm'
                          : 'border-transparent hover:bg-[var(--bg-tertiary)]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-faint)] mb-1 select-none">
                        <span className={isActive ? 'text-purple-400 font-semibold' : ''}>
                          {formatTime(cue.startTime)}
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedQuote({ text: cue.text, time: cue.startTime });
                          }}
                          className="opacity-0 group-hover:opacity-100 hover:text-purple-300 p-0.5"
                          title="Select quote to export"
                        >
                          <Highlighter className="w-3 h-3" />
                        </button>
                      </div>

                      <p className={`text-base select-text ${
                        isActive ? 'text-[var(--text-normal)] font-medium' : 'text-[var(--text-muted)]'
                      }`}>
                        {cue.words ? (
                          cue.words.map((w, wIdx) => {
                            const isWordActive = currentTime >= w.start && currentTime <= w.end;
                            return (
                              <span
                                key={wIdx}
                                onClick={(e) => handleSeekWord(w.start, e)}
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
          )}
        </div>
      </div>
    </div>
  );
};
