export type ActiveView = 
  | 'library' 
  | 'reader' 
  | 'note-editor' 
  | 'split-reader-note' 
  | 'graph' 
  | 'audio-transcripts'
  | 'habits'
  | 'flashcards'
  | 'inspirations';

export type PrimaryHub = 'reader' | 'vault' | 'growth';

export type SidebarTab = 'books' | 'explorer' | 'search' | 'bookmarks' | 'tags' | 'outline';

export interface WorkspaceSettings {
  theme: 'obsidian-dark' | 'obsidian-oled' | 'nord' | 'dracula' | 'paper' | 'light';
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
