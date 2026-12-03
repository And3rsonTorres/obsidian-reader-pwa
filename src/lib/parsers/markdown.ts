import { escapeHtml } from '@/lib/security/htmlSanitizer';

export interface ParsedMarkdown {
  html: string;
  links: string[];
  tags: string[];
}

export function extractWikilinks(content: string): string[] {
  const matches = content.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g);
  const links: string[] = [];
  for (const m of matches) {
    const raw = m[1].trim();
    if (raw && !links.includes(raw)) {
      links.push(raw);
    }
  }
  return links;
}

export function extractTags(content: string): string[] {
  const matches = content.matchAll(/(?:^|\s)#([a-zA-Z0-9_\-\/]+)/g);
  const tags: string[] = [];
  for (const m of matches) {
    const raw = m[1].trim();
    if (raw && !tags.includes(raw)) {
      tags.push(raw);
    }
  }
  return tags;
}

export function renderMarkdownToHtml(markdown: string): string {
  if (!markdown) return '';

  // Escape HTML special chars including quotes (&, <, >, ", ') to prevent tag & attribute breakout
  let html = escapeHtml(markdown);

  // Obsidian Callouts: > [!NOTE] or > [!TIP] or > [!WARNING] or > [!QUOTE]
  html = html.replace(/^&gt; \[!([A-Z]+)\]\s*(.*)$/gm, (_match, type: string, title: string) => {
    const alertType = type.toLowerCase().replace(/[^a-z]/g, '');
    const heading = title.trim() || type;
    return `<div class="obsidian-callout callout-${alertType} my-3 p-3 rounded-md border-l-4 border-accent bg-[var(--surface-primary)]"><strong class="capitalize text-accent font-semibold block mb-1">${heading}</strong></div>`;
  });

  // Standard blockquotes: &gt; Quote
  html = html.replace(
    /^&gt; (.*)$/gm,
    '<blockquote class="border-l-2 border-purple-500/60 pl-3 my-2 text-[var(--text-muted)] italic">$1</blockquote>'
  );

  // Headings
  html = html.replace(/^### (.*$)/gim, '<h3 class="text-lg font-bold text-[var(--text-normal)] mt-4 mb-2">$1</h3>');
  html = html.replace(/^## (.*$)/gim, '<h2 class="text-xl font-bold text-[var(--text-normal)] mt-5 mb-2 pb-1 border-b border-[var(--border-subtle)]">$1</h2>');
  html = html.replace(/^# (.*$)/gim, '<h1 class="text-2xl font-bold text-[var(--text-normal)] mt-6 mb-3 pb-1 border-b border-[var(--border-subtle)]">$1</h1>');

  // Obsidian Task Lists: - [ ] and - [x]
  html = html.replace(
    /^- \[ \] (.*)$/gim,
    '<div class="flex items-center gap-2 my-1"><input type="checkbox" disabled class="accent-[var(--accent)] rounded" /> <span>$1</span></div>'
  );
  html = html.replace(
    /^- \[x\] (.*)$/gim,
    '<div class="flex items-center gap-2 my-1"><input type="checkbox" checked disabled class="accent-[var(--accent)] rounded" /> <span class="line-through text-[var(--text-muted)]">$1</span></div>'
  );

  // Unordered Lists: - item or * item
  html = html.replace(/^[*-] (.*)$/gim, '<li class="ml-4 list-disc text-[var(--text-normal)]">$1</li>');

  // Bold & Italic
  html = html.replace(/\*\*\*(.*?)\*\*\*/gim, '<strong><em>$1</em></strong>');
  html = html.replace(/\*\*(.*?)\*\*/gim, '<strong class="font-semibold text-[var(--text-normal)]">$1</strong>');
  html = html.replace(/\*(.*?)\*/gim, '<em class="italic">$1</em>');

  // Inline Code
  html = html.replace(
    /`([^`]+)`/gim,
    '<code class="bg-[var(--surface-secondary)] text-purple-300 px-1.5 py-0.5 rounded text-sm font-mono">$1</code>'
  );

  // Obsidian Wikilinks: [[Target|Alias]] or [[Target#Anchor]] or [[Target]]
  // Encode target strictly into #wikilink: fragment so zero data-* attributes are needed under Sanitizer API
  html = html.replace(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g, (_match, target: string, alias?: string) => {
    const label = alias ? alias : target;
    const rawTarget = target
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
    const encodedTarget = encodeURIComponent(rawTarget);
    return `<a href="#wikilink:${encodedTarget}" class="wikilink text-purple-400 hover:text-purple-300 underline underline-offset-2 decoration-purple-500/50 hover:decoration-purple-400 font-medium">[[${label}]]</a>`;
  });

  // Tags: #tagname
  html = html.replace(/(?:^|\s)#([a-zA-Z0-9_\-\/]+)/g, (_match, tag: string) => {
    return ` <span class="obsidian-tag inline-block text-xs bg-purple-900/40 text-purple-300 border border-purple-700/40 px-2 py-0.5 rounded-full font-mono cursor-pointer hover:bg-purple-800/50">#${tag}</span>`;
  });

  // Paragraphs
  html = html.replace(/\n\n/g, '<p class="my-2 leading-relaxed text-[var(--text-normal)]"></p>');
  html = html.replace(/\n/g, '<br />');

  return html;
}
