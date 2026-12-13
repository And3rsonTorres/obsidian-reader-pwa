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

export const CURRENT_APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || '0.4.0';
export const CURRENT_SW_CACHE = process.env.NEXT_PUBLIC_SW_CACHE || 'lunaris-solis-v16';
export const LAST_SEEN_VERSION_KEY = 'lunaris_last_seen_version_v1';

export const APP_CHANGELOG: readonly ChangelogRelease[] = [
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
