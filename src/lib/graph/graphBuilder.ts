import { Book } from '@/types/book';
import { VaultNote, GraphData, GraphNode, GraphLink } from '@/types/vault';

export function buildGraphData(books: Book[], notes: VaultNote[]): GraphData {
  const nodesMap = new Map<string, GraphNode>();
  const links: GraphLink[] = [];

  // 1. Add Book Nodes
  for (const book of books) {
    const nodeId = `book:${book.id}`;
    nodesMap.set(nodeId, {
      id: nodeId,
      label: book.title,
      type: 'book',
      color: '#38bdf8', // sky blue
      radius: 12,
      connections: 0,
      dataRef: book.id
    });
  }

  // 2. Add Note Nodes
  for (const note of notes) {
    const nodeId = `note:${note.title}`;
    nodesMap.set(nodeId, {
      id: nodeId,
      label: note.title,
      type: 'note',
      color: '#a855f7', // obsidian purple
      radius: 9,
      connections: 0,
      dataRef: note.id
    });
  }

  // 3. Add Tag Nodes & connect to notes
  const tagSet = new Set<string>();
  for (const note of notes) {
    for (const tag of note.tags) {
      tagSet.add(tag);
      const tagNodeId = `tag:${tag}`;
      if (!nodesMap.has(tagNodeId)) {
        nodesMap.set(tagNodeId, {
          id: tagNodeId,
          label: `#${tag}`,
          type: 'tag',
          color: '#22c55e', // green
          radius: 6,
          connections: 0,
          dataRef: tag
        });
      }

      links.push({
        source: `note:${note.title}`,
        target: tagNodeId,
        type: 'tag-note'
      });
    }
  }

  // 4. Wikilinks from notes to notes or books
  for (const note of notes) {
    const sourceNodeId = `note:${note.title}`;
    for (const targetName of note.links) {
      // Check if target is a note
      const targetNoteId = `note:${targetName}`;
      if (nodesMap.has(targetNoteId)) {
        links.push({
          source: sourceNodeId,
          target: targetNoteId,
          type: 'wikilink'
        });
      } else {
        // Check if target matches a book title
        const matchingBook = books.find(b => b.title.toLowerCase() === targetName.toLowerCase() || b.title.toLowerCase().startsWith(targetName.toLowerCase()));
        if (matchingBook) {
          links.push({
            source: sourceNodeId,
            target: `book:${matchingBook.id}`,
            type: 'book-note'
          });
        } else {
          // Virtual uncreated note node (gray ghost node, classic Obsidian feature!)
          const ghostNodeId = `note:${targetName}`;
          nodesMap.set(ghostNodeId, {
            id: ghostNodeId,
            label: targetName,
            type: 'note',
            color: '#64748b', // ghost slate
            radius: 5,
            connections: 0,
            dataRef: targetName
          });
          links.push({
            source: sourceNodeId,
            target: ghostNodeId,
            type: 'wikilink'
          });
        }
      }
    }
  }

  // 5. Connect multi-episode / series sequences
  for (const book of books) {
    if (book.nextEpisodeId && nodesMap.has(`book:${book.nextEpisodeId}`)) {
      links.push({
        source: `book:${book.id}`,
        target: `book:${book.nextEpisodeId}`,
        type: 'series-sequence'
      });
    }
  }

  // Count connections and size radius proportionally
  for (const link of links) {
    const src = nodesMap.get(link.source);
    const tgt = nodesMap.get(link.target);
    if (src) src.connections = (src.connections || 0) + 1;
    if (tgt) tgt.connections = (tgt.connections || 0) + 1;
  }

  for (const node of nodesMap.values()) {
    if (node.connections > 1) {
      node.radius = Math.min(20, node.radius + Math.min(node.connections * 1.5, 10));
    }
  }

  return {
    nodes: Array.from(nodesMap.values()),
    links
  };
}
