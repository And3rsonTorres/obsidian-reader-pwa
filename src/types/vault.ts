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
