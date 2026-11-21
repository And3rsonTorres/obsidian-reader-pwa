export type AiEngineType = 'window.ai' | 'gemini' | 'heuristic';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  contextExcerpt?: string;
  engineUsed?: AiEngineType;
}

export interface AiQueryContext {
  bookTitle: string;
  bookAuthor: string;
  format: string;
  selectedText?: string;
  chapterTitle?: string;
  currentProgressPercent?: number;
}

export interface AiQuickPrompt {
  id: string;
  label: string;
  icon: string;
  prompt: (context: AiQueryContext) => string;
}

export interface AiResponseResult {
  text: string;
  engineUsed: AiEngineType;
  suggestedAction?: 'create_note' | 'create_flashcard';
}
