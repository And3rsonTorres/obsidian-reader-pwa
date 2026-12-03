'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { getSettings } from '@/lib/storage/idb';

export type ReadAloudEngineMode = 'gemini' | 'device';

export interface GeminiVoiceOption {
  id: string;
  label: string;
  tone: string;
}

export const GEMINI_TTS_VOICES: GeminiVoiceOption[] = [
  { id: 'Kore', label: 'Kore', tone: 'Clear, calm narrator' },
  { id: 'Puck', label: 'Puck', tone: 'Warm storyteller' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Bright, crisp voice' },
  { id: 'Charon', label: 'Charon', tone: 'Deep baritone' },
  { id: 'Aoede', label: 'Aoede', tone: 'Expressive literary' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Rich, resonant' },
];

export interface ReadAloudPrefs {
  engine: ReadAloudEngineMode;
  geminiVoice: string;
  deviceVoiceUri: string;
  rate: number;
  pitch: number;
  autoAdvance: boolean;
}

const READ_ALOUD_PREFS_KEY = 'lunaris_tts_prefs_v1';

export const DEFAULT_READ_ALOUD_PREFS: ReadAloudPrefs = {
  engine: 'gemini',
  geminiVoice: 'Kore',
  deviceVoiceUri: '',
  rate: 1.0,
  pitch: 1.0,
  autoAdvance: true,
};

export function loadReadAloudPrefs(): ReadAloudPrefs {
  if (typeof window === 'undefined') return DEFAULT_READ_ALOUD_PREFS;
  try {
    const raw = window.localStorage.getItem(READ_ALOUD_PREFS_KEY);
    if (!raw) return DEFAULT_READ_ALOUD_PREFS;
    const parsed = JSON.parse(raw) as Partial<ReadAloudPrefs>;
    return {
      engine: parsed.engine === 'device' ? 'device' : 'gemini',
      geminiVoice:
        typeof parsed.geminiVoice === 'string' &&
        GEMINI_TTS_VOICES.some(v => v.id === parsed.geminiVoice)
          ? parsed.geminiVoice
          : DEFAULT_READ_ALOUD_PREFS.geminiVoice,
      deviceVoiceUri: typeof parsed.deviceVoiceUri === 'string' ? parsed.deviceVoiceUri : '',
      rate:
        typeof parsed.rate === 'number' && parsed.rate >= 0.75 && parsed.rate <= 2.0
          ? parsed.rate
          : 1.0,
      pitch:
        typeof parsed.pitch === 'number' && parsed.pitch >= 0.8 && parsed.pitch <= 1.2
          ? parsed.pitch
          : 1.0,
      autoAdvance: typeof parsed.autoAdvance === 'boolean' ? parsed.autoAdvance : true,
    };
  } catch {
    return DEFAULT_READ_ALOUD_PREFS;
  }
}

export function saveReadAloudPrefs(prefs: ReadAloudPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(READ_ALOUD_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Split chapter HTML or extracted PDF plain text into natural, well-paced spoken segments
 * (~160–420 chars each) so Gemini 3.8 TTS latency stays snappy and follow-along highlighting feels fluid.
 */
export function segmentTextForReadAloud(rawText: string): string[] {
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n{2,}|\n/)
    .map(p => p.trim())
    .filter(p => p.length > 0);

  const segments: string[] = [];

  for (const para of paragraphs) {
    if (para.length <= 420) {
      segments.push(para);
      continue;
    }

    // Split long paragraphs on sentence boundaries and regroup into ~340-char chunks
    const sentences = para
      .split(/(?<=[.!?]["”']?)\s+/)
      .map(s => s.trim())
      .filter(Boolean);

    let bucket = '';
    for (const sentence of sentences) {
      if (!bucket) {
        bucket = sentence;
      } else if (bucket.length + 1 + sentence.length <= 380) {
        bucket = `${bucket} ${sentence}`;
      } else {
        segments.push(bucket);
        bucket = sentence;
      }
    }
    if (bucket) segments.push(bucket);
  }

  return segments.filter(s => /[a-zA-Z0-9\u00C0-\u024F\u4E00-\u9FFF]/.test(s));
}

export function extractTextFromHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|blockquote|br)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const TTS_HIGHLIGHT_NAME = 'lunaris-tts-active';

function clearFallbackTtsMarks(container: HTMLElement): void {
  const marks = container.querySelectorAll('mark.lunaris-tts-fallback');
  marks.forEach(mark => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  });
}

export function clearReadAloudHighlight(container?: HTMLElement | null): void {
  if (typeof CSS !== 'undefined' && 'highlights' in CSS && CSS.highlights) {
    CSS.highlights.delete(TTS_HIGHLIGHT_NAME);
  }
  if (container) clearFallbackTtsMarks(container);
}

/**
 * Highlight the actively spoken passage inside an EPUB or PDF Text Reflow container
 * using the CSS Custom Highlight API (`::highlight(lunaris-tts-active)`) with a safe `<mark>` fallback,
 * and smoothly scroll the spoken passage into center view.
 */
export function applyReadAloudHighlight(
  container: HTMLElement | null | undefined,
  segmentText: string
): void {
  if (!container) return;
  clearReadAloudHighlight(container);
  const needle = segmentText.trim().replace(/\s+/g, ' ').toLowerCase();
  if (needle.length < 4) return;

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const tag = node.parentElement?.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') return NodeFilter.FILTER_REJECT;
      return node.textContent && node.textContent.trim().length > 0
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP;
    },
  });

  const nodes: Text[] = [];
  let n = walker.nextNode();
  while (n) {
    nodes.push(n as Text);
    n = walker.nextNode();
  }
  if (nodes.length === 0) return;

  let flat = '';
  const charMap: { node: Text; offset: number }[] = [];
  let prevSpace = false;

  for (const node of nodes) {
    const content = node.textContent || '';
    for (let i = 0; i < content.length; i++) {
      const ch = content[i];
      if (/\s/.test(ch)) {
        if (!prevSpace && flat.length > 0) {
          flat += ' ';
          charMap.push({ node, offset: i });
        }
        prevSpace = true;
      } else {
        flat += ch.toLowerCase();
        charMap.push({ node, offset: i });
        prevSpace = false;
      }
    }
  }

  // Match full segment or its opening 70 chars (resilient against minor HTML formatting differences)
  let startIdx = flat.indexOf(needle);
  let matchLen = needle.length;
  if (startIdx === -1 && needle.length > 48) {
    const prefix = needle.slice(0, 64);
    startIdx = flat.indexOf(prefix);
    if (startIdx !== -1) matchLen = Math.min(needle.length, flat.length - startIdx);
  }
  if (startIdx === -1) return;

  const endIdx = Math.min(charMap.length - 1, startIdx + matchLen - 1);
  const startPos = charMap[startIdx];
  const endPos = charMap[endIdx];
  if (!startPos || !endPos) return;

  const supportsCustomHighlights =
    typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';

  if (supportsCustomHighlights) {
    try {
      const range = new Range();
      range.setStart(startPos.node, startPos.offset);
      range.setEnd(endPos.node, Math.min((endPos.node.textContent || '').length, endPos.offset + 1));
      const hl = new Highlight(range);
      hl.priority = 3;
      CSS.highlights.delete(TTS_HIGHLIGHT_NAME);
      CSS.highlights.set(TTS_HIGHLIGHT_NAME, hl);
      startPos.node.parentElement?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    } catch {
      // Fall through to <mark> fallback
    }
  }

  // Fallback for browsers without CSS Custom Highlight API
  const textNode = startPos.node;
  const raw = textNode.textContent || '';
  const endInNode = endPos.node === textNode ? Math.min(raw.length, endPos.offset + 1) : raw.length;
  if (endInNode <= startPos.offset) return;

  const frag = document.createDocumentFragment();
  if (startPos.offset > 0) frag.append(raw.slice(0, startPos.offset));
  const mark = document.createElement('mark');
  mark.className = 'lunaris-tts-fallback';
  mark.textContent = raw.slice(startPos.offset, endInNode);
  frag.append(mark);
  if (endInNode < raw.length) frag.append(raw.slice(endInNode));
  textNode.replaceWith(frag);
  mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

export interface UseReadAloudOptions {
  bookTitle: string;
  bookAuthor: string;
  bookCoverUrl?: string;
  sectionLabel: string;
  segments: string[];
  highlightContainerRef?: React.RefObject<HTMLElement | null>;
  canAdvanceSection: boolean;
  onAdvanceSection: () => void;
}

export interface ReadAloudController {
  isOpen: boolean;
  isPlaying: boolean;
  isSynthesizing: boolean;
  activeEngineUsed: ReadAloudEngineMode;
  activeSegmentIndex: number;
  totalSegments: number;
  currentSegmentText: string;
  statusMessage: string;
  prefs: ReadAloudPrefs;
  deviceVoices: SpeechSynthesisVoice[];
  sleepTimerMinutes: number | null;
  openAndPlay: (startIndex?: number) => void;
  togglePlayPause: () => void;
  stopAndClose: () => void;
  skipPrev: () => void;
  skipNext: () => void;
  jumpToSegment: (idx: number) => void;
  updatePrefs: (patch: Partial<ReadAloudPrefs>) => void;
  cycleSleepTimer: () => void;
}

export function useReadAloud(opts: UseReadAloudOptions): ReadAloudController {
  const {
    bookTitle,
    bookAuthor,
    bookCoverUrl,
    sectionLabel,
    segments,
    highlightContainerRef,
    canAdvanceSection,
    onAdvanceSection,
  } = opts;

  const [isOpen, setIsOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [activeEngineUsed, setActiveEngineUsed] = useState<ReadAloudEngineMode>('gemini');
  const [activeSegmentIndex, setActiveSegmentIndex] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [prefs, setPrefs] = useState<ReadAloudPrefs>(DEFAULT_READ_ALOUD_PREFS);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [deviceVoices, setDeviceVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<number | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const prefetchCacheRef = useRef<Map<string, Promise<string>>>(new Map());
  const createdUrlsRef = useRef<Set<string>>(new Set());
  const playbackRunIdRef = useRef(0);
  const isPlayingRef = useRef(false);
  const autoContinuePendingRef = useRef(false);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;
  const canAdvanceRef = useRef(canAdvanceSection);
  canAdvanceRef.current = canAdvanceSection;
  const onAdvanceRef = useRef(onAdvanceSection);
  onAdvanceRef.current = onAdvanceSection;
  const keepAliveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeIdxRef = useRef(activeSegmentIndex);
  activeIdxRef.current = activeSegmentIndex;

  // Hydrate persisted TTS preferences
  useEffect(() => {
    setPrefs(loadReadAloudPrefs());
    setPrefsLoaded(true);
  }, []);

  useEffect(() => {
    if (!prefsLoaded) return;
    saveReadAloudPrefs(prefs);
  }, [prefs, prefsLoaded]);

  // Load device Web Speech voices (handles async Chrome/Safari voiceschanged event)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refreshVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length > 0) {
        // Prioritize local & English voices near top while keeping all voices accessible
        const sorted = [...list].sort((a, b) => {
          const aEn = a.lang.toLowerCase().startsWith('en') ? 0 : 1;
          const bEn = b.lang.toLowerCase().startsWith('en') ? 0 : 1;
          if (aEn !== bEn) return aEn - bEn;
          const aLocal = a.localService ? 0 : 1;
          const bLocal = b.localService ? 0 : 1;
          return aLocal - bLocal;
        });
        setDeviceVoices(sorted);
      }
    };
    refreshVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoices);
    };
  }, []);

  const stopActiveAudio = useCallback(() => {
    playbackRunIdRef.current++;
    if (keepAliveTimerRef.current) {
      clearInterval(keepAliveTimerRef.current);
      keepAliveTimerRef.current = null;
    }
    if (audioElRef.current) {
      try {
        audioElRef.current.onended = null;
        audioElRef.current.onerror = null;
        audioElRef.current.pause();
        audioElRef.current.removeAttribute('src');
      } catch {
        // Ignore cleanup errors
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    setIsSynthesizing(false);
  }, []);

  const revokeCachedUrls = useCallback(() => {
    for (const url of createdUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
    }
    createdUrlsRef.current.clear();
    prefetchCacheRef.current.clear();
  }, []);

  // Fetch + cache a Gemini 3.8 TTS WAV Blob URL for a single segment
  const fetchGeminiSegmentUrl = useCallback(async (text: string, voice: string): Promise<string> => {
    const cacheKey = `${voice}::${text}`;
    const existing = prefetchCacheRef.current.get(cacheKey);
    if (existing) return existing;

    const promise = (async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15_000);
      try {
        const currentSettings = await getSettings().catch(() => null);
        const userApiKey = currentSettings?.geminiApiKey?.trim() || '';
        if (userApiKey.length < 20) {
          throw new Error('BYOK Gemini key not configured; switching to Device Voice.');
        }
        const res = await fetch('/api/gemini/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ text, voice, userApiKey }),
        });
        if (!res.ok) {
          let msg = `HTTP ${res.status}`;
          try {
            const err = await res.json();
            if (err?.error) msg = err.error;
          } catch {
            // Keep status
          }
          throw new Error(msg);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        createdUrlsRef.current.add(url);
        return url;
      } finally {
        clearTimeout(timeoutId);
      }
    })();

    prefetchCacheRef.current.set(cacheKey, promise);
    promise.catch(() => {
      if (prefetchCacheRef.current.get(cacheKey) === promise) {
        prefetchCacheRef.current.delete(cacheKey);
      }
    });
    return promise;
  }, []);

  // Core segment playback runner (Gemini 3.8 Neural TTS + 1-segment prefetch + automatic Device Voice fallback)
  const playSegmentAt = useCallback(
    async (index: number) => {
      const list = segmentsRef.current;
      if (list.length === 0) {
        setIsPlaying(false);
        isPlayingRef.current = false;
        setStatusMessage('No readable text found on this section.');
        return;
      }

      // Auto-advance to next chapter/page if past last segment
      if (index >= list.length) {
        if (prefsRef.current.autoAdvance && canAdvanceRef.current) {
          autoContinuePendingRef.current = true;
          setStatusMessage('Advancing to next section...');
          onAdvanceRef.current();
          return;
        }
        stopActiveAudio();
        setIsPlaying(false);
        isPlayingRef.current = false;
        clearReadAloudHighlight(highlightContainerRef?.current);
        setStatusMessage('Finished reading section.');
        return;
      }

      const safeIdx = Math.max(0, index);
      const text = list[safeIdx];
      stopActiveAudio();
      const runId = playbackRunIdRef.current;

      setActiveSegmentIndex(safeIdx);
      setIsPlaying(true);
      isPlayingRef.current = true;

      // Live follow-along highlight in EPUB / PDF Text Reflow container
      applyReadAloudHighlight(highlightContainerRef?.current, text);

      const currentPrefs = prefsRef.current;

      const speakWithDeviceVoice = (reason?: string) => {
        if (runId !== playbackRunIdRef.current) return;
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          setIsPlaying(false);
          isPlayingRef.current = false;
          setStatusMessage('Device speech synthesis is unavailable in this browser.');
          return;
        }

        setActiveEngineUsed('device');
        setIsSynthesizing(false);
        if (reason) setStatusMessage(reason);

        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(text);
          utter.rate = prefsRef.current.rate;
          utter.pitch = prefsRef.current.pitch;

          const voices = window.speechSynthesis.getVoices();
          if (prefsRef.current.deviceVoiceUri) {
            const matched = voices.find(v => v.voiceURI === prefsRef.current.deviceVoiceUri);
            if (matched) utter.voice = matched;
          }

          utter.onend = () => {
            if (keepAliveTimerRef.current) {
              clearInterval(keepAliveTimerRef.current);
              keepAliveTimerRef.current = null;
            }
            if (runId !== playbackRunIdRef.current || !isPlayingRef.current) return;
            void playSegmentAt(safeIdx + 1);
          };
          utter.onerror = () => {
            if (keepAliveTimerRef.current) {
              clearInterval(keepAliveTimerRef.current);
              keepAliveTimerRef.current = null;
            }
            if (runId !== playbackRunIdRef.current) return;
            setIsPlaying(false);
            isPlayingRef.current = false;
          };

          window.speechSynthesis.speak(utter);

          // Chrome desktop workaround for its 15-second SpeechSynthesis stall bug
          keepAliveTimerRef.current = setInterval(() => {
            if (runId !== playbackRunIdRef.current) return;
            if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
              window.speechSynthesis.pause();
              window.speechSynthesis.resume();
            }
          }, 12_000);
        } catch {
          setIsPlaying(false);
          isPlayingRef.current = false;
          setStatusMessage('Unable to start speech synthesis.');
        }
      };

      if (currentPrefs.engine === 'gemini') {
        setActiveEngineUsed('gemini');
        setIsSynthesizing(true);
        try {
          const wavUrl = await fetchGeminiSegmentUrl(text, currentPrefs.geminiVoice);
          if (runId !== playbackRunIdRef.current) return;

          // Pre-fetch the next segment in the background for near-gapless playback
          if (safeIdx + 1 < list.length) {
            void fetchGeminiSegmentUrl(list[safeIdx + 1], currentPrefs.geminiVoice).catch(() => {});
          }

          if (!audioElRef.current) {
            audioElRef.current = new Audio();
          }
          const audio = audioElRef.current;
          audio.src = wavUrl;
          audio.playbackRate = prefsRef.current.rate;
          audio.onended = () => {
            if (runId !== playbackRunIdRef.current || !isPlayingRef.current) return;
            void playSegmentAt(safeIdx + 1);
          };
          audio.onerror = () => {
            if (runId !== playbackRunIdRef.current) return;
            speakWithDeviceVoice('Switched to device voice for seamless playback.');
          };

          setIsSynthesizing(false);
          setStatusMessage(`Reading with Gemini ${currentPrefs.geminiVoice}`);
          await audio.play();
          return;
        } catch {
          if (runId !== playbackRunIdRef.current) return;
          speakWithDeviceVoice('Gemini voice unavailable — using device voice automatically.');
          return;
        }
      }

      speakWithDeviceVoice('Reading with device voice.');
    },
    [fetchGeminiSegmentUrl, highlightContainerRef, stopActiveAudio]
  );

  // Sync playbackRate live on active HTMLAudioElement when speed changes
  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.playbackRate = prefs.rate;
    }
  }, [prefs.rate]);

  // Reset segment index cleanly when chapter/page segments change (and auto-continue if auto-advanced!)
  const segmentsSignature = `${segments.length}::${segments[0]?.slice(0, 40) || ''}`;
  useEffect(() => {
    revokeCachedUrls();
    if (autoContinuePendingRef.current && segments.length > 0) {
      autoContinuePendingRef.current = false;
      setActiveSegmentIndex(0);
      const t = setTimeout(() => {
        void playSegmentAt(0);
      }, 180);
      return () => clearTimeout(t);
    }
    if (isPlayingRef.current) {
      stopActiveAudio();
      setIsPlaying(false);
      isPlayingRef.current = false;
    }
    setActiveSegmentIndex(0);
    clearReadAloudHighlight(highlightContainerRef?.current);
  }, [segmentsSignature]);

  // Sleep Timer countdown
  useEffect(() => {
    if (sleepTimerRef.current) {
      clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
    if (sleepTimerMinutes !== null && sleepTimerMinutes > 0) {
      sleepTimerRef.current = setTimeout(() => {
        stopActiveAudio();
        setIsPlaying(false);
        isPlayingRef.current = false;
        setSleepTimerMinutes(null);
        setStatusMessage('Sleep timer paused Read-Aloud.');
      }, sleepTimerMinutes * 60 * 1000);
    }
    return () => {
      if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    };
  }, [sleepTimerMinutes, stopActiveAudio]);

  // Mobile Lock-Screen & Headphone Media Session API integration
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !isOpen) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: sectionLabel ? `${bookTitle} — ${sectionLabel}` : bookTitle,
        artist: bookAuthor || 'Lunaris Read-Aloud',
        album: 'Lunaris Reader',
        ...(bookCoverUrl && !bookCoverUrl.startsWith('blob:')
          ? { artwork: [{ src: bookCoverUrl, sizes: '512x512', type: 'image/png' }] }
          : {}),
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => {
        void playSegmentAt(activeIdxRef.current);
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        stopActiveAudio();
        setIsPlaying(false);
        isPlayingRef.current = false;
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        void playSegmentAt(Math.max(0, activeIdxRef.current - 1));
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        void playSegmentAt(activeIdxRef.current + 1);
      });
      navigator.mediaSession.setActionHandler('stop', () => {
        stopActiveAudio();
        setIsPlaying(false);
        isPlayingRef.current = false;
      });
    } catch {
      // Ignore MediaSession restrictions in unsupported browsers
    }
  }, [
    isOpen,
    isPlaying,
    bookTitle,
    bookAuthor,
    bookCoverUrl,
    sectionLabel,
    playSegmentAt,
    stopActiveAudio,
  ]);

  // Cleanup on unmount (also release lock-screen MediaSession handlers so leaving PDF/EPUB never invokes stale closures)
  useEffect(() => {
    return () => {
      stopActiveAudio();
      revokeCachedUrls();
      clearReadAloudHighlight(highlightContainerRef?.current);
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'none';
          for (const action of ['play', 'pause', 'previoustrack', 'nexttrack', 'stop'] as const) {
            navigator.mediaSession.setActionHandler(action, null);
          }
        } catch {
          // Ignore MediaSession cleanup restrictions
        }
      }
    };
  }, [stopActiveAudio, revokeCachedUrls, highlightContainerRef]);

  const openAndPlay = useCallback(
    (startIndex?: number) => {
      setIsOpen(true);
      const target = typeof startIndex === 'number' ? startIndex : activeIdxRef.current;
      void playSegmentAt(Math.max(0, Math.min(target, Math.max(0, segmentsRef.current.length - 1))));
    },
    [playSegmentAt]
  );

  const togglePlayPause = useCallback(() => {
    if (isPlayingRef.current) {
      stopActiveAudio();
      setIsPlaying(false);
      isPlayingRef.current = false;
      setStatusMessage('Read-Aloud paused.');
    } else {
      setIsOpen(true);
      void playSegmentAt(activeIdxRef.current);
    }
  }, [playSegmentAt, stopActiveAudio]);

  const stopAndClose = useCallback(() => {
    autoContinuePendingRef.current = false;
    stopActiveAudio();
    setIsPlaying(false);
    isPlayingRef.current = false;
    setIsOpen(false);
    setSleepTimerMinutes(null);
    clearReadAloudHighlight(highlightContainerRef?.current);
  }, [stopActiveAudio, highlightContainerRef]);

  const skipPrev = useCallback(() => {
    const target = Math.max(0, activeIdxRef.current - 1);
    setActiveSegmentIndex(target);
    if (isPlayingRef.current) {
      void playSegmentAt(target);
    } else if (segmentsRef.current[target]) {
      applyReadAloudHighlight(highlightContainerRef?.current, segmentsRef.current[target]);
    }
  }, [playSegmentAt, highlightContainerRef]);

  const skipNext = useCallback(() => {
    const target = Math.min(Math.max(0, segmentsRef.current.length - 1), activeIdxRef.current + 1);
    setActiveSegmentIndex(target);
    if (isPlayingRef.current) {
      void playSegmentAt(target);
    } else if (segmentsRef.current[target]) {
      applyReadAloudHighlight(highlightContainerRef?.current, segmentsRef.current[target]);
    }
  }, [playSegmentAt, highlightContainerRef]);

  const jumpToSegment = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(idx, Math.max(0, segmentsRef.current.length - 1)));
      setIsOpen(true);
      void playSegmentAt(clamped);
    },
    [playSegmentAt]
  );

  const updatePrefs = useCallback(
    (patch: Partial<ReadAloudPrefs>) => {
      setPrefs(prev => {
        const next = { ...prev, ...patch };
        prefsRef.current = next;
        return next;
      });
      // If voice or engine switched mid-playback, restart current segment immediately with the new voice
      if (
        isPlayingRef.current &&
        (patch.engine !== undefined ||
          patch.geminiVoice !== undefined ||
          patch.deviceVoiceUri !== undefined ||
          patch.pitch !== undefined)
      ) {
        setTimeout(() => {
          void playSegmentAt(activeIdxRef.current);
        }, 20);
      }
    },
    [playSegmentAt]
  );

  const cycleSleepTimer = useCallback(() => {
    const options: Array<number | null> = [null, 15, 30, 45, 60];
    setSleepTimerMinutes(prev => {
      const next = options[(options.indexOf(prev) + 1) % options.length];
      setStatusMessage(next ? `Sleep timer set to ${next} minutes.` : 'Sleep timer off.');
      return next;
    });
  }, []);

  return {
    isOpen,
    isPlaying,
    isSynthesizing,
    activeEngineUsed,
    activeSegmentIndex,
    totalSegments: segments.length,
    currentSegmentText: segments[activeSegmentIndex] || '',
    statusMessage,
    prefs,
    deviceVoices,
    sleepTimerMinutes,
    openAndPlay,
    togglePlayPause,
    stopAndClose,
    skipPrev,
    skipNext,
    jumpToSegment,
    updatePrefs,
    cycleSleepTimer,
  };
}
