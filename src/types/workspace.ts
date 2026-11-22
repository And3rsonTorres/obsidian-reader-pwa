export type ActiveView = 
  | 'library' 
  | 'reader' 
  | 'note-editor' 
  | 'split-reader-note' 
  | 'graph' 
  | 'audio-transcripts' 
  | 'habits' 
  | 'flashcards' 
  | 'inspirations' 
  | 'writing-studio';

export type PrimaryHub = 'reader' | 'vault' | 'writing' | 'growth';

export type SidebarTab = 'books' | 'explorer' | 'search' | 'bookmarks' | 'tags' | 'outline';

export type WorkspaceTheme =
  | 'lunaris-dark'
  | 'solis-light'
  | 'obsidian-dark'
  | 'obsidian-oled'
  | 'nord'
  | 'dracula'
  | 'paper'
  | 'light';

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
}
