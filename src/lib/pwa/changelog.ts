export interface ChangelogRelease {
  version: string;
  date: string;
  headline: string;
  highlights: Array<{
    badge: 'New' | 'Security' | 'Improved';
    title: string;
    detail: string;
  }>;
}

export const CURRENT_APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || '0.7.0';
export const CURRENT_SW_CACHE = process.env.NEXT_PUBLIC_SW_CACHE || 'lunaris-solis-v0.7.0';
export const LAST_SEEN_VERSION_KEY = 'lunaris_last_seen_version_v1';

export const APP_CHANGELOG: readonly ChangelogRelease[] = [
  {
    version: '0.7.0',
    date: 'December 2026',
    headline: 'RSS Podcasts, Website Feed Auto-Retrieve & Offline Listening',
    highlights: [
      {
        badge: 'New',
        title: 'Follow Any Podcast RSS or Website Feed (Auto-Discover + OPML)',
        detail:
          'New "Feeds" tab inside Lunaris Briefings and Solis Podcasts lets you follow native podcast RSS feeds (Omny Studio, Apple, Substack, Libsyn) or paste any website URL for automatic RSS/Atom discovery, with OPML 2.0 import/export and stale-feed auto-retrieve.',
      },
      {
        badge: 'New',
        title: 'Dual-Mode Playback, Synced Transcripts & Text-to-AI-Podcast',
        detail:
          'Stream MP3 enclosures directly or download episodes into IndexedDB for full offline listening (speed, ±15s skip, resume timestamp, sleep timer, MediaSession), read clickable <podcast:transcript> VTT/SRT cues, generate BYOK Gemini 4 Hydrogen takeaways or Transcribe 1 transcripts, Reflect in Solis, Save to Vault, or turn text-only RSS articles into AI podcasts in 1 tap.',
      },
      {
        badge: 'Security',
        title: 'SSRF-Hardened /api/rss Proxy + Encrypted Turso Feed Sync',
        detail:
          'Server-side /api/rss enforces HTTPS-only, Fetch Metadata isolation, private/loopback/link-local/metadata IP blocking across redirects, and payload ceilings, while encrypted Turso sync keeps subscriptions, bookmarks, playback timestamps, and deletion tombstones aligned across devices.',
      },
    ],
  },
  {
    version: '0.6.0',
    date: 'December 2026',
    headline: 'Gemini 4 Hydrogen, Multi-Speaker 3.8 TTS & Transcribe 1 Upgrade',
    highlights: [
      {
        badge: 'Improved',
        title: 'Migrated to @google/genai Interactions API + Gemini 4 Hydrogen',
        detail:
          'Upgraded all BYOK AI routes from legacy :generateContent REST calls to @google/genai >= 3.12 Interactions API with gemini-4-hydrogen (1M unified context) and gemini-3.5-flash-lite fallback, store: false privacy, optional SSE streaming, and zero deprecated gemini-2.5-* models.',
      },
      {
        badge: 'New',
        title: 'Fast Multi-Speaker Podcast TTS (Gemini 3.8 TTS)',
        detail:
          'Solis Deep Dives and Lunaris Book Club episodes now use native Gemini 3.8 speech_metadata multi-speaker dialogue synthesis (rendering in 1 expressive WAV call with per-turn fallback).',
      },
      {
        badge: 'Improved',
        title: 'Dedicated Gemini Transcribe 1 for Audiobooks + SW v0.6.0',
        detail:
          'Upgraded audiobook transcription to gemini-transcribe-1 (v1beta, 37% cheaper) with verbatim UTF-8 word timestamps and native speaker diarization, paired with version-matched SW cache lunaris-solis-v0.6.0.',
      },
    ],
  },
  {
    version: '0.5.0',
    date: 'December 2026',
    headline: 'Solis Podcast Studio & Lunaris Spoiler-Free Audio Briefings',
    highlights: [
      {
        badge: 'New',
        title: 'Solis Audio Reflections / Podcast Studio (Podcasts Tab)',
        detail:
          'Expand your active draft (or 1–5 selected archive reflections + optional Lunaris highlights) into a Two-Host Deep Dive, Solo Reflective Essay, or Socratic Critique—with editable turns, 10-voice BYOK WAV stitching + Web Speech fallback, Show Notes (Core Thesis, Insights & Blind Spots), .wav/.md export, and a 1-click "Start Follow-Up Draft" loop.',
      },
      {
        badge: 'New',
        title: 'Lunaris "Previously On…" & Two-Host Book Club Audio Briefings',
        detail:
          'Launch spoiler-free "Previously On…" catch-ups (strictly capped at your current page/chapter) from Continue Reading or Book Details, or turn 1–3 books & filtered Commonplace highlights into a 2-host Book Club discussion inside Growth → Briefings—with a persistent mini-player while browsing.',
      },
      {
        badge: 'Improved',
        title: 'User-Selectable Sources, Cross-App Episode Sync & SW v0.5.0',
        detail:
          'Compact checkbox pickers let you choose exact drafts, books, highlights, and follow-up angles without suggestion overload; scripts & show notes sync encrypted via Turso with an All / Lunaris / Solis filter pill and version-matched SW cache (lunaris-solis-v0.5.0).',
      },
    ],
  },
  {
    version: '0.4.1',
    date: 'December 2026',
    headline: 'Hardening Release: Strict Nonce CSP, Non-Destructive Jumps & Reliable Timers',
    highlights: [
      {
        badge: 'Security',
        title: 'Dynamic SSR Per-Request Nonce CSP, PBKDF2 v2 Chunks & OBSYNC1_ Retirement',
        detail:
          'Replaced unsafe-inline script-src with per-request cryptographic nonces via Next.js 16 proxy.ts + /boot-init.js, retired plaintext OBSYNC1_ handoffs, upgraded binary book chunks to PBKDF2 600k iterations (v2) with v1 decrypt compatibility, and made external cover/metadata lookups opt-in (with a manual "Get Cover Only" option).',
      },
      {
        badge: 'Improved',
        title: 'Wall-Clock Sprint & Sleep Timers, Non-Destructive Highlight Jumps & True Clean Slate',
        detail:
          'Fixed the Solis writing sprint timer freezing while typing and the audiobook sleep timer resetting on progress saves; jumping to a highlight from Commonplace now previews the page/chapter without overwriting saved progress; Clear All Data now wipes every book file, highlight, bookmark, transcript, and optionally saved credentials.',
      },
      {
        badge: 'Improved',
        title: 'Turso Deletion Tombstones, RFC 5545 .ics, LWW Wisdom Sync & SW v0.4.1',
        detail:
          'Deleted books and highlights now sync deletions to Turso without resurrecting on pull, .ics calendar exports fold lines cleanly with TZID and -PT0M alarms, Wisdom restores use LWW timestamps, and the Service Worker cache matches the app version (lunaris-solis-v0.4.1).',
      },
    ],
  },
  {
    version: '0.4.0',
    date: 'December 2026',
    headline: 'Commonplace Highlights Hub, AI Book Wisdom & Calm Local Notifications',
    highlights: [
      {
        badge: 'New',
        title: 'Commonplace Highlights Hub & Daily Quote Resurface',
        detail:
          'Browse, search, and filter highlights across every book inside Vault → Highlights—edit margin notes, recolor, tag, jump to the source page, convert to SM-2 flashcards, export Markdown, and revisit 3 daily quotes right on Library Home.',
      },
      {
        badge: 'New',
        title: 'AI Automatic Wisdom from Books You Read + Delete',
        detail:
          'Lunaris now distills personalized Wisdom cards from books you read or highlight (BYOK Gemini → on-device AI → offline book synthesis), lets you delete any AI or starter card with Undo, and syncs deletions encrypted via Turso.',
      },
      {
        badge: 'New',
        title: 'Local-First Notification Center & .ics Reminders',
        detail:
          'Calm opt-in reminders in both Lunaris and Solis for daily highlights/wisdom, streak protection, flashcards due, and live Sprint/Sleep timer completions—with Quiet Hours, a Test button, and 1-click .ics calendar export.',
      },
    ],
  },
  {
    version: '0.3.0',
    date: 'December 2026',
    headline: 'Encrypted QR Scanning, Linked Reflections & Controlled Updates',
    highlights: [
      {
        badge: 'New',
        title: 'AES-256-GCM Encrypted QR Pairing + In-App Scanner',
        detail:
          'Generate self-contained OBSYNC2_ QR codes and Magic Links locked with a 16-char CSPRNG code, custom 12+ char passphrase, or 6-digit quick PIN—plus optionally include your BYOK Gemini key and theme. Scan right inside the installed PWA via camera or QR screenshot upload.',
      },
      {
        badge: 'New',
        title: 'Linked Reflections Tab & Markdown Export',
        detail:
          'Open any book’s details in Lunaris to browse linked Solis reflections and [[wikilink]] vault notes, expand entries inline, jump straight back to edit, or download a combined Highlights & Reflections .md file.',
      },
      {
        badge: 'Improved',
        title: 'Non-Disruptive PWA Updates & What’s New',
        detail:
          'Service Worker updates wait until you click Refresh so active reading or writing sessions are never interrupted, paired with this release sheet (reopenable anytime from Settings).',
      },
      {
        badge: 'Security',
        title: 'Retired Ephemeral Relay & Open-Source Release Ready',
        detail:
          'Retired the single-instance /api/device-sync relay in favor of client-side encrypted QR bundles, scoped camera permission strictly to same-origin, and added MIT LICENSE & SECURITY.md.',
      },
    ],
  },
  {
    version: '0.2.0',
    date: 'December 2026',
    headline: 'Pure BYOK Security, Reflect in Solis & Reading Shelves',
    highlights: [
      {
        badge: 'Security',
        title: 'Pure BYOK Mode, Sanitizer API & PBKDF2 600k',
        detail:
          'Removed shared server Turso/Gemini fallbacks, hardened EPUB & Markdown rendering with native setHTML() + lazy DOMPurify, upgraded new vault encryption payloads to 600,000 PBKDF2 iterations, and enforced strict CSP/COOP/CORP headers.',
      },
      {
        badge: 'New',
        title: 'Reflect in Solis + 1-Tap Passage Swap',
        detail:
          'Highlight any line in EPUB, PDF, or Audiobook transcripts—or tap from Home or book completion—to smart-swap straight into a fresh linked Solis draft without overwriting existing WIPs.',
      },
      {
        badge: 'Improved',
        title: 'Reading Status Shelves, Favorites & Persistent Sorting',
        detail:
          'Filter by Reading Now, Want to Read, Finished, or ★ Favorites, override status per book, and sort by Recently Read, Title, Author, Progress, Recently Added, or Format.',
      },
    ],
  },
] as const;
