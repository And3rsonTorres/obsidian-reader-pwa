export type ActiveView = 
  | 'library' 
  | 'reader' 
  | 'note-editor' 
  | 'highlights'
  | 'split-reader-note' 
  | 'audio-transcripts' 
  | 'habits' 
  | 'flashcards' 
  | 'inspirations' 
  | 'briefings'
  | 'writing-studio';

export type PrimaryHub = 'reader' | 'vault' | 'writing' | 'growth';

export type SidebarTab = 'books' | 'explorer' | 'search' | 'bookmarks' | 'tags' | 'outline';

export type WorkspaceTheme =
  | 'lunaris-dark'
  | 'solis-light'
  | 'midnight-slate'
  | 'eclipse-oled'
  | 'nord'
  | 'dracula'
  | 'paper'
  | 'light';

export const LEGACY_THEME_MAP: Readonly<Record<string, WorkspaceTheme>> = {
  'obsidian-dark': 'midnight-slate',
  'obsidian-oled': 'eclipse-oled',
};

const VALID_WORKSPACE_THEMES: ReadonlySet<string> = new Set<WorkspaceTheme>([
  'lunaris-dark',
  'solis-light',
  'midnight-slate',
  'eclipse-oled',
  'nord',
  'dracula',
  'paper',
  'light',
]);

/**
 * Normalizes persisted theme IDs from localStorage or IndexedDB, seamlessly
 * migrating legacy `obsidian-*` IDs to the celestial palette without resetting users.
 */
export function normalizeWorkspaceTheme(
  raw: unknown,
  fallback: WorkspaceTheme = 'lunaris-dark'
): WorkspaceTheme {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (trimmed in LEGACY_THEME_MAP) {
    return LEGACY_THEME_MAP[trimmed];
  }
  if (VALID_WORKSPACE_THEMES.has(trimmed)) {
    return trimmed as WorkspaceTheme;
  }
  return fallback;
}

export interface NotificationPreferences {
  enabled: boolean;
  osNotificationsEnabled: boolean;
  dailyDigest: boolean;
  streakNudge: boolean;
  flashcardsDue: boolean;
  timerCompletions: boolean;
  reminderTime: string; // HH:MM (24-hour local time)
  eveningStreakTime: string; // HH:MM (24-hour local time)
  quietHoursEnabled: boolean;
  quietStart: string; // HH:MM
  quietEnd: string; // HH:MM
}

export interface WorkspaceSettings {
  theme: WorkspaceTheme;
  accentColor: string;
  fontSize: number;
  fontFamily: string;
  lineHeight: number;
  ttsVoiceIndex: number;
  ttsRate: number;
  ttsPitch: number;
  autoScrollTranscript: boolean;
  graphForces: {
    repulsion: number;
    linkDistance: number;
    gravity: number;
  };
  // Turso Edge Database & Client-Side Encryption
  tursoUrl?: string;
  tursoAuthToken?: string;
  encryptionPassphrase?: string;
  lastTursoSync?: number;
  // AI & Summarization Engine
  geminiApiKey?: string;
  // Local-first gentle reminders & notification preferences
  notifications?: NotificationPreferences;
  // Privacy: when true, book titles/authors are sent to iTunes / Open Library to fetch covers & metadata.
  // Default false (opt-in).
  allowExternalMetadataLookup?: boolean;
}
