'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  RotateCw, 
  Volume2, 
  VolumeX, 
  Clock, 
  Moon, 
  FileText, 
  Plus, 
  Check, 
  Highlighter,
  ChevronRight,
  List,
  Sparkles,
  Mic,
  MicOff
} from 'lucide-react';
import { Book } from '@/types/book';
import { AudiobookTranscript, TranscriptCue } from '@/types/transcript';
import { formatTime } from '@/lib/parsers/audioParser';

interface AudioBookPlayerProps {
  book: Book;
  audioBlobUrl?: string | null;
  transcript: AudiobookTranscript | null;
  onExtractQuoteToNote: (quote: string, timestamp: number) => void;
  onUpdateProgress: (time: number, duration: number) => void;
  onAppendTranscriptCue?: (cue: TranscriptCue) => void;
  onNextEpisode?: () => void;
  onPrevEpisode?: () => void;
}

export const AudioBookPlayer: React.FC<AudioBookPlayerProps> = ({
  book,
  audioBlobUrl,
  transcript,
  onExtractQuoteToNote,
  onUpdateProgress,
  onAppendTranscriptCue,
  onNextEpisode,
  onPrevEpisode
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

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);
  const sleepTimerRef = useRef<NodeJS.Timeout | null>(null);
  const recognitionRef = useRef<any>(null);
  const isLiveTranscribingRef = useRef(false);

  // Real audio element playback control
  useEffect(() => {
    if (!audioBlobUrl || !audioRef.current) return;
    if (isPlaying) {
      audioRef.current.play().catch(err => {
        console.warn('Playback interrupted:', err);
      });
    } else {
      audioRef.current.pause();
    }
  }, [isPlaying, audioBlobUrl]);

  // Synchronize playback speed
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed]);

  // Synchronize mute
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
    }
  }, [isMuted]);

  // Fallback simulated audio timer when NO real audio blob exists (e.g. demo audiobook)
  useEffect(() => {
    if (audioBlobUrl) return; // Real audio utilizes onTimeUpdate
    let interval: NodeJS.Timeout;
    if (isPlaying) {
      interval = setInterval(() => {
        setCurrentTime(prev => {
          const next = prev + 0.25 * playbackSpeed;
          if (next >= duration) {
            setIsPlaying(false);
            if (onNextEpisode) {
              setTimeout(() => onNextEpisode(), 500);
            }
            return duration;
          }
          return next;
        });
      }, 250);
    }
    return () => clearInterval(interval);
  }, [isPlaying, playbackSpeed, duration, audioBlobUrl, onNextEpisode]);

  // Report progress
  useEffect(() => {
    onUpdateProgress(currentTime, duration);
  }, [currentTime, duration, onUpdateProgress]);

  // Seek handler for both real audio and state
  const handleSeek = (newTime: number) => {
    setCurrentTime(newTime);
    if (audioRef.current) {
      audioRef.current.currentTime = newTime;
    }
  };

  // Track active transcript cue
  useEffect(() => {
    if (!transcript) return;
    const current = transcript.cues.find(
      c => currentTime >= c.startTime && currentTime <= c.endTime
    );
    if (current && current.id !== activeCueId) {
      setActiveCueId(current.id);
      // Auto-scroll transcript into view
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
      }, sleepTimerMinutes * 60 * 1000);
    }
    return () => {
      if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    };
  }, [sleepTimerMinutes]);

  // Jump audio to specific cue
  const handleSeekCue = (cue: TranscriptCue) => {
    handleSeek(cue.startTime);
    if (!isPlaying) setIsPlaying(true);
  };

  // Jump audio to specific word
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

  // Web Speech TTS reading aloud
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

  // Web Speech API: in-browser live speech recognition
  const handleToggleLiveTranscribe = () => {
    const SpeechRecognition = typeof window !== 'undefined' && 
      ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

    if (!SpeechRecognition) {
      alert("Web Speech Recognition is not supported in this browser engine. Please test in Google Chrome, Chromium, or Safari.");
      return;
    }

    if (isLiveTranscribing) {
      isLiveTranscribingRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (e) {
          // ignore
        }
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
            if (transcriptText) {
              const startT = Math.max(0, Math.floor(currentTime - 2));
              const endT = Math.ceil(currentTime + 2);
              const newCue: TranscriptCue = {
                id: `cue-${Date.now()}`,
                startTime: startT,
                endTime: endT,
                text: transcriptText,
              };
              if (onAppendTranscriptCue) {
                onAppendTranscriptCue(newCue);
              }
            }
          }
        };

        recognition.onend = () => {
          if (isLiveTranscribingRef.current) {
            try {
              recognition.start();
            } catch (err) {
              console.warn("Speech recognition restart notice:", err);
            }
          }
        };

        recognition.onerror = (e: any) => {
          console.warn("Speech recognition error:", e);
        };

        recognition.start();
        recognitionRef.current = recognition;
        isLiveTranscribingRef.current = true;
        setIsLiveTranscribing(true);
      } catch (err) {
        console.error("Failed to start speech recognition:", err);
      }
    }
  };

  useEffect(() => {
    return () => {
      isLiveTranscribingRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (e) {}
      }
    };
  }, []);

  return (
    <div className="flex flex-col h-full bg-[var(--surface-pane)] text-[var(--text-normal)] select-none">
      {/* Real HTML5 Audio Element */}
      {audioBlobUrl && (
        <audio
          ref={audioRef}
          src={audioBlobUrl}
          preload="auto"
          onLoadedMetadata={() => {
            if (audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0) {
              setDuration(audioRef.current.duration);
            }
          }}
          onTimeUpdate={() => {
            if (audioRef.current) {
              setCurrentTime(audioRef.current.currentTime);
            }
          }}
          onEnded={() => {
            setIsPlaying(false);
            if (onNextEpisode) onNextEpisode();
          }}
        />
      )}

      {/* Top Header */}
      <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-secondary)]">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-950/60 text-amber-400 border border-amber-800/40 uppercase">
              Audiobook & Transcripts
            </span>
            {audioBlobUrl && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/60 text-emerald-300 border border-emerald-800/40 font-semibold">
                NATIVE AUDIO STREAM
              </span>
            )}
            {transcript && (
              <span className="text-[10px] font-mono text-[var(--text-faint)]">
                {transcript.cues.length} Interactive Cues
              </span>
            )}
          </div>
          <h1 className="text-lg font-bold text-[var(--text-normal)] mt-1">{book.title}</h1>
          <p className="text-xs text-[var(--text-muted)]">{book.author}</p>
        </div>

        {/* Action Controls: TTS and Live Speech Recognition */}
        <div className="flex items-center gap-2">
          {/* Live Speech Recognition Auto-Transcribe */}
          <button
            onClick={handleToggleLiveTranscribe}
            title="Toggle Web Speech live auto-transcription engine"
            className={`px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 border transition-all ${
              isLiveTranscribing
                ? 'bg-rose-600 text-white border-rose-400 animate-pulse shadow-lg shadow-rose-950/50'
                : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-normal)]'
            }`}
          >
            {isLiveTranscribing ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            <span>{isLiveTranscribing ? "Transcribing (Live)" : "Live Transcribe"}</span>
          </button>

          {/* TTS Toggle */}
          <button
            onClick={handleToggleTts}
            title="Toggle browser Speech Synthesis voice reading"
            className={`px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 border transition-colors ${
              isTtsActive
                ? 'bg-amber-600 text-white border-amber-500'
                : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-normal)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isTtsActive ? "Speaking (TTS)" : "Read with TTS"}</span>
          </button>
        </div>
      </div>

      {/* Main Content: Split between Waves/Chapters and Interactive Synced Transcript */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Left Player Card */}
        <div className="w-full md:w-80 border-r border-[var(--border-subtle)] bg-[var(--bg-primary)] p-6 flex flex-col justify-between shrink-0">
          <div className="space-y-4">
            {/* Cover & Visualizer */}
            <div className="w-full aspect-square rounded-2xl bg-gradient-to-br from-purple-900/60 to-indigo-950/80 border border-purple-500/20 shadow-xl flex flex-col items-center justify-center p-6 text-center relative overflow-hidden group">
              {book.coverUrl ? (
                <img
                  src={book.coverUrl}
                  alt={book.title}
                  loading="lazy"
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : (
                <>
                  <div className="w-20 h-20 rounded-full bg-purple-500/20 border border-purple-400/30 flex items-center justify-center mb-3">
                    <span className="text-3xl text-purple-300">🎧</span>
                  </div>
                  <div className="font-semibold text-sm text-[var(--text-normal)] line-clamp-2">{book.title}</div>
                  <div className="text-xs text-[var(--text-faint)] mt-1">{book.author}</div>
                </>
              )}

              {/* Animated waveform bars when playing */}
              <div className="absolute bottom-3 left-4 right-4 flex items-end justify-center gap-1 h-6 bg-black/50 backdrop-blur-xs py-1 px-3 rounded-xl border border-white/10">
                {[12, 24, 18, 30, 16, 28, 22, 14, 26, 20].map((h, i) => (
                  <div
                    key={i}
                    className="w-1.5 bg-purple-400/90 rounded-full transition-all duration-300"
                    style={{
                      height: isPlaying ? `${Math.max(4, (h * Math.sin(currentTime * 3 + i)))}px` : '4px'
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Connected Series info if applicable */}
            {book.seriesTitle && (
              <div className="bg-amber-950/40 border border-amber-800/40 rounded-xl p-2.5 flex items-center justify-between text-xs">
                <div className="min-w-0 pr-2">
                  <div className="text-[10px] uppercase font-mono text-amber-400 font-semibold tracking-wider">Series Episode</div>
                  <div className="text-amber-200 font-medium truncate">{book.seriesTitle} {book.episodeNumber ? `• Ep ${book.episodeNumber}` : ''}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onPrevEpisode && (
                    <button
                      onClick={onPrevEpisode}
                      className="p-1 rounded bg-amber-900/60 hover:bg-amber-800 text-amber-200 text-xs transition-colors"
                      title="Previous Episode"
                    >
                      ⏮
                    </button>
                  )}
                  {onNextEpisode && (
                    <button
                      onClick={onNextEpisode}
                      className="p-1 rounded bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-colors"
                      title="Next Episode"
                    >
                      ⏭
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Chapters list */}
            {book.chapters && (
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-[var(--text-faint)] uppercase tracking-wider">
                  Chapters
                </div>
                <div className="space-y-1 max-h-36 overflow-y-auto">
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
          <div className="space-y-4 pt-4 border-t border-[var(--border-subtle)]">
            {/* Scrubber */}
            <div className="space-y-1">
              <input
                type="range"
                min="0"
                max={duration}
                value={currentTime}
                onChange={(e) => handleSeek(Number(e.target.value))}
                className="w-full h-1.5 bg-[var(--bg-tertiary)] accent-[var(--accent)] rounded-lg cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-mono text-[var(--text-faint)]">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            {/* Primary Buttons */}
            <div className="flex items-center justify-center gap-4">
              <button
                onClick={() => handleSeek(Math.max(0, currentTime - 15))}
                title="Rewind 15 seconds"
                className="p-2 text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] rounded-full transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                onClick={() => setIsPlaying(!isPlaying)}
                title={isPlaying ? "Pause" : "Play"}
                className="w-12 h-12 rounded-full bg-[var(--accent)] hover:opacity-90 text-white flex items-center justify-center shadow-lg shadow-purple-900/40 transition-transform active:scale-95"
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-1" />}
              </button>

              <button
                onClick={() => handleSeek(Math.min(duration, currentTime + 15))}
                title="Forward 15 seconds"
                className="p-2 text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] rounded-full transition-colors"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>

            {/* Speed & Sleep Timer */}
            <div className="flex items-center justify-between text-xs pt-2">
              {/* Speed */}
              <div className="flex items-center gap-1">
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

              {/* Sleep timer */}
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
                <span>{sleepTimerMinutes ? `${sleepTimerMinutes}m` : "Off"}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Synced Transcript */}
        <div className="flex-1 flex flex-col bg-[var(--surface-pane)] overflow-hidden">
          {/* Transcript Subheader */}
          <div className="px-6 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-muted)]">
              Interactive Synced Transcript (Click any sentence to seek)
            </span>

            {/* Quote Action Banner */}
            {selectedQuote && (
              <div className="flex items-center gap-2 animate-in fade-in">
                <span className="text-[11px] text-purple-300 italic max-w-xs truncate">
                  "{selectedQuote.text}"
                </span>
                <button
                  onClick={handleExtractQuote}
                  className="px-2.5 py-1 rounded-md bg-[var(--accent)] text-white text-xs flex items-center gap-1 hover:opacity-90"
                >
                  {copiedSuccess ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Copied to Obsidian!</span>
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

          {/* Transcript Scroll Area */}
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
                  <span>{isLiveTranscribing ? "Listening & Transcribing Live..." : "Start Live In-Browser Transcription"}</span>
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
                    className={`p-3 rounded-xl transition-all duration-200 cursor-pointer border ${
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
        </div>
      </div>
    </div>
  );
};
