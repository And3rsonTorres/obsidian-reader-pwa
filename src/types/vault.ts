export interface VaultNote {
  id: string; // e.g., 'notes/Atomic Habits.md'
  title: string;
  path: string;
  content: string;
  tags: string[];
  links: string[]; // outbound wikilinks extracted e.g. ['Habit Loops', 'Deep Work']
  backlinks: string[]; // incoming links from other notes
  bookId?: string; // linked book if this is a literature note
  createdAt: number;
  updatedAt: number;
}

export type GraphNodeType = 'book' | 'note' | 'tag' | 'highlight' | 'chapter';

export interface GraphNode {
  id: string;
  label: string;
  type: GraphNodeType;
  color?: string;
  radius: number;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  connections: number;
  dataRef?: string; // note ID or book ID
}

export interface GraphLink {
  source: string; // node id
  target: string; // node id
  type: 'wikilink' | 'book-note' | 'tag-note' | 'highlight-note' | 'chapter-link' | 'series-sequence';
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}
