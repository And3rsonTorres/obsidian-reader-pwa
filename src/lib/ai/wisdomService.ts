import { Book, BookHighlight } from '@/types/book';
import { HeadwayInspiration, WisdomCategory, WisdomState } from '@/types/flashcard';
import { WritingEntry } from '@/types/writing';
import { callGeminiProxy } from '@/lib/ai/geminiClient';
import { getEffectiveReadingStatus } from '@/lib/readers/bookStatus';

const WISDOM_GRADIENTS: readonly string[] = [
  'from-violet-700 via-purple-800 to-slate-950',
  'from-amber-600 via-orange-700 to-slate-950',
  'from-emerald-700 via-teal-800 to-slate-950',
  'from-indigo-700 via-blue-900 to-slate-950',
  'from-rose-700 via-purple-900 to-slate-950',
  'from-cyan-700 via-slate-800 to-slate-950',
];

const VALID_CATEGORIES: readonly WisdomCategory[] = [
  'Productivity',
  'Philosophy',
  'Mindset',
  'Systems',
  'Focus',
  'Literature',
  'Craft',
  'Insight',
];

export function createEmptyWisdomState(): WisdomState {
  return {
    items: [],
    deletedIds: [],
    suppressedBookIds: [],
    generatedBookIds: [],
    showStarters: false,
  };
}

function normalizeCategory(raw: unknown): WisdomCategory {
  const candidate = String(raw || '').trim();
  const found = VALID_CATEGORIES.find((c) => c.toLowerCase() === candidate.toLowerCase());
  return found || 'Insight';
}

function pickGradient(seed: string, offset = 0): string {
  let sum = offset;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return WISDOM_GRADIENTS[sum % WISDOM_GRADIENTS.length];
}

function cleanSnippet(text: string, maxLen = 220): string {
  const single = text.replace(/\s+/g, ' ').replace(/^["“”]+|["“”]+$/g, '').trim();
  if (single.length <= maxLen) return single;
  return `${single.slice(0, maxLen).trimEnd()}…`;
}

function inferCategoryFromBook(book: Book): WisdomCategory {
  const haystack = `${book.title} ${book.author} ${(book.tags || []).join(' ')} ${book.description || ''}`.toLowerCase();
  if (/habit|focus|deep work|attention|productivity|time/.test(haystack)) return 'Focus';
  if (/system|architecture|design|code|engineer|algorithm/.test(haystack)) return 'Systems';
  if (/write|story|craft|essay|poetry|novel|classic|fiction/.test(haystack)) return 'Literature';
  if (/mind|stoic|philosophy|meaning|soul|ethics|meditation/.test(haystack)) return 'Philosophy';
  if (/psychology|mindset|growth|learn|memory/.test(haystack)) return 'Mindset';
  return 'Insight';
}

export interface SynthesizeWisdomOptions {
  apiKey?: string;
  highlights?: BookHighlight[];
  reflections?: WritingEntry[];
  count?: number;
  existingHeadlines?: string[];
}

/**
 * Selects books the user has meaningfully engaged with (≥10% read, finished, or highlighted)
 * that haven't yet generated auto-wisdom and haven't been suppressed by deleting a book's card.
 */
export function selectBooksEligibleForAutoWisdom(
  books: Book[],
  allHighlights: BookHighlight[],
  state: WisdomState,
  maxPerRun = 2
): Book[] {
  const generatedSet = new Set(state.generatedBookIds);
  const suppressedSet = new Set(state.suppressedBookIds);
  const highlightedBookIds = new Set(allHighlights.map((h) => h.bookId));

  const eligible = books.filter((book) => {
    if (!book.id || !book.title?.trim()) return false;
    if (generatedSet.has(book.id) || suppressedSet.has(book.id)) return false;
    const status = getEffectiveReadingStatus(book);
    return (
      status === 'finished' ||
      (book.progress || 0) >= 0.1 ||
      highlightedBookIds.has(book.id)
    );
  });

  // Prioritize Finished books and most recently read books first
  return eligible
    .sort((a, b) => {
      const aFin = getEffectiveReadingStatus(a) === 'finished' ? 1 : 0;
      const bFin = getEffectiveReadingStatus(b) === 'finished' ? 1 : 0;
      if (aFin !== bFin) return bFin - aFin;
      return (b.lastReadAt || 0) - (a.lastReadAt || 0);
    })
    .slice(0, maxPerRun);
}

/**
 * 3-tier Pure BYOK Wisdom Synthesizer:
 * 1. BYOK Cloud Gemini Flash (only called when user has supplied a personal Gemini API key)
 * 2. Chrome On-Device Built-in AI (window.ai / LanguageModel)
 * 3. Rich offline heuristic synthesis grounded in the book's actual highlights, takeaways & quotes
 */
export async function synthesizeBookWisdoms(
  book: Book,
  options: SynthesizeWisdomOptions = {}
): Promise<HeadwayInspiration[]> {
  const targetCount = Math.min(3, Math.max(1, options.count ?? 2));
  const bookHighlights = (options.highlights || [])
    .filter((h) => h.bookId === book.id && h.text?.trim())
    .slice(0, 6);
  const bookReflections = (options.reflections || [])
    .filter(
      (r) =>
        r.linkedEntities?.some((e) => e.toLowerCase() === book.title.toLowerCase()) ||
        (r.content || '').toLowerCase().includes(`[[${book.title.toLowerCase()}`)
    )
    .slice(0, 2);

  const contextLines: string[] = [
    `Book: "${book.title}" by ${book.author || 'Unknown Author'}`,
    `Progress: ${Math.round((book.progress || 0) * 100)}%`,
  ];
  if (book.description?.trim()) contextLines.push(`Description: ${cleanSnippet(book.description, 320)}`);
  if (book.summary?.trim()) contextLines.push(`Summary: ${cleanSnippet(book.summary, 320)}`);
  if (book.keyTakeaways && book.keyTakeaways.length > 0) {
    contextLines.push(`Key Takeaways: ${book.keyTakeaways.slice(0, 4).join(' | ')}`);
  }
  if (bookHighlights.length > 0) {
    contextLines.push(
      `Reader Highlights: ${bookHighlights
        .map((h) => `"${cleanSnippet(h.text, 160)}"${h.note ? ` (Note: ${cleanSnippet(h.note, 80)})` : ''}`)
        .join(' | ')}`
    );
  }
  if (book.recentQuotes && book.recentQuotes.length > 0) {
    contextLines.push(`Recent Passages: ${book.recentQuotes.slice(0, 2).map((q) => cleanSnippet(q.text, 140)).join(' | ')}`);
  }
  if (bookReflections.length > 0) {
    contextLines.push(`Reader Reflections: ${bookReflections.map((r) => cleanSnippet(r.content, 160)).join(' | ')}`);
  }
  if (options.existingHeadlines && options.existingHeadlines.length > 0) {
    contextLines.push(`Avoid repeating these headlines: ${options.existingHeadlines.join('; ')}`);
  }

  const prompt = `Distill ${targetCount} bite-sized, deeply memorable "Daily Wisdom" cards tailored specifically to what the reader has been reading in this book.
${contextLines.join('\n')}

Return STRICT JSON array of ${targetCount} objects:
[
  {
    "category": "Productivity | Philosophy | Mindset | Systems | Focus | Literature | Craft | Insight",
    "headline": "Short vivid title (4-8 words)",
    "insight": "2 concise sentences explaining the core mental model or emotional truth from this book.",
    "quote": "A grounded quote from the reader's highlights/passages above or a faithful distillation of the book's central idea.",
    "actionableStep": "One calm, concrete 1-sentence practice or reflection prompt for today."
  }
]`;

  const parseAiCards = (
    rawText: string,
    source: 'ai-gemini' | 'ai-local'
  ): HeadwayInspiration[] | null => {
    try {
      const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
      let parsed: unknown;
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        const match = cleaned.match(/\[[\s\S]*\]|\{[\s\S]*\}/);
        if (!match) return null;
        parsed = JSON.parse(match[0]);
      }
      const arr = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)
          ? (parsed as { items: unknown[] }).items
          : null;
      if (!arr || arr.length === 0) return null;
      const now = Date.now();
      const cards: HeadwayInspiration[] = [];
      arr.slice(0, targetCount).forEach((item: Record<string, unknown>, idx: number) => {
        const headline = cleanSnippet(String(item.headline || ''), 90);
        const insight = cleanSnippet(String(item.insight || ''), 360);
        const quote = cleanSnippet(String(item.quote || ''), 260);
        const actionableStep = cleanSnippet(String(item.actionableStep || ''), 220);
        if (!headline || !insight) return;
        cards.push({
          id: `wisdom-${book.id}-${now}-${idx}`,
          bookId: book.id,
          bookTitle: book.title,
          author: book.author || 'Unknown Author',
          category: normalizeCategory(item.category),
          headline,
          insight,
          quote: quote || bookHighlights[idx]?.text || book.recentQuotes?.[0]?.text || insight,
          actionableStep:
            actionableStep ||
            `Spend 3 quiet minutes in Solis reflecting on how "${headline}" applies to your week.`,
          gradient: pickGradient(`${book.id}:${headline}`, idx),
          source,
          createdAt: now + idx,
        });
      });
      return cards.length > 0 ? cards : null;
    } catch {
      return null;
    }
  };

  // 1. BYOK Cloud Gemini Flash (strictly only when personal API key is configured)
  const cleanKey = options.apiKey?.trim();
  if (cleanKey) {
    try {
      const res = await callGeminiProxy({
        prompt,
        temperature: 0.65,
        maxOutputTokens: 1200,
        responseMimeType: 'application/json',
        userApiKey: cleanKey,
      });
      if (res?.text) {
        const cards = parseAiCards(res.text, 'ai-gemini');
        if (cards) return cards;
      }
    } catch (err) {
      console.warn('BYOK Gemini wisdom synthesis fell back to local engine:', err);
    }
  }

  // 2. Chrome On-Device Built-in AI (window.ai / LanguageModel)
  if (typeof window !== 'undefined') {
    try {
      const win = window as unknown as {
        LanguageModel?: {
          availability?: () => Promise<string>;
          create?: (opts?: Record<string, unknown>) => Promise<{ prompt: (q: string) => Promise<string>; destroy?: () => void }>;
        };
        ai?: {
          languageModel?: {
            create?: (opts?: Record<string, unknown>) => Promise<{ prompt: (q: string) => Promise<string>; destroy?: () => void }>;
          };
        };
      };
      if (win.LanguageModel?.create) {
        const avail = win.LanguageModel.availability ? await win.LanguageModel.availability() : 'available';
        if (avail === 'available' || avail === 'readily') {
          const session = await win.LanguageModel.create();
          try {
            const raw = await session.prompt(prompt);
            const cards = parseAiCards(raw, 'ai-local');
            if (cards) return cards;
          } finally {
            session.destroy?.();
          }
        }
      } else if (win.ai?.languageModel?.create) {
        const session = await win.ai.languageModel.create();
        try {
          const raw = await session.prompt(prompt);
          const cards = parseAiCards(raw, 'ai-local');
          if (cards) return cards;
        } finally {
          session.destroy?.();
        }
      }
    } catch {
      // Fall through silently to local heuristic synthesis
    }
  }

  // 3. Offline Heuristic Book Synthesizer (grounded in user's real highlights, takeaways & quotes)
  return buildHeuristicWisdomCards(book, bookHighlights, bookReflections, targetCount, options.existingHeadlines || []);
}

function buildHeuristicWisdomCards(
  book: Book,
  highlights: BookHighlight[],
  reflections: WritingEntry[],
  count: number,
  existingHeadlines: string[]
): HeadwayInspiration[] {
  const category = inferCategoryFromBook(book);
  const now = Date.now();
  const existingLower = new Set(existingHeadlines.map((h) => h.toLowerCase()));
  const cards: HeadwayInspiration[] = [];

  // Card source 1: User's own highlights (highest personal signal)
  for (let i = 0; i < highlights.length && cards.length < count; i++) {
    const h = highlights[i];
    const headline = h.note?.trim()
      ? cleanSnippet(h.note, 64)
      : `Lesson from ${cleanSnippet(book.title, 42)}${i > 0 ? ` #${i + 1}` : ''}`;
    if (existingLower.has(headline.toLowerCase())) continue;
    existingLower.add(headline.toLowerCase());
    cards.push({
      id: `wisdom-${book.id}-${now}-hl-${i}`,
      bookId: book.id,
      bookTitle: book.title,
      author: book.author || 'Unknown Author',
      category,
      headline,
      insight: h.note?.trim()
        ? `You annotated this passage while reading ${book.title}: "${cleanSnippet(h.note, 220)}". Revisiting your own margin notes turns passive reading into durable personal wisdom.`
        : `This passage stood out enough for you to highlight while reading ${book.title} by ${book.author || 'its author'}. Re-reading a resonant sentence out of context often reveals a fresh practical angle.`,
      quote: cleanSnippet(h.text, 240),
      actionableStep: `Write 2–3 sentences in Solis connecting this highlight from [[${book.title}]] to something happening in your life today.`,
      gradient: pickGradient(`${book.id}:hl:${i}`, i),
      source: 'heuristic',
      createdAt: now + cards.length,
    });
  }

  // Card source 2: Book keyTakeaways / summary / recentQuotes
  const takeaways = book.keyTakeaways || [];
  for (let i = 0; i < takeaways.length && cards.length < count; i++) {
    const tk = cleanSnippet(takeaways[i], 240);
    const headline = `Core Principle from ${cleanSnippet(book.title, 36)}${cards.length > 0 ? ' (Part 2)' : ''}`;
    if (existingLower.has(headline.toLowerCase())) continue;
    existingLower.add(headline.toLowerCase());
    cards.push({
      id: `wisdom-${book.id}-${now}-tk-${i}`,
      bookId: book.id,
      bookTitle: book.title,
      author: book.author || 'Unknown Author',
      category,
      headline,
      insight: book.summary
        ? cleanSnippet(book.summary, 280)
        : `Distilled from your reading of ${book.title} (${Math.round((book.progress || 0) * 100)}% read). Turning big ideas into one small daily experiment locks in recall.`,
      quote: book.recentQuotes?.[i]?.text ? cleanSnippet(book.recentQuotes[i].text, 220) : tk,
      actionableStep: `Pick one concrete way to test this principle from ${book.title} before the end of today.`,
      gradient: pickGradient(`${book.id}:tk:${i}`, cards.length + 1),
      source: 'heuristic',
      createdAt: now + cards.length,
    });
  }

  // Card source 3: Fallback from reflection, recent quote, description, or reading progress
  if (cards.length < count) {
    const fallbackQuote =
      book.recentQuotes?.[0]?.text ||
      reflections[0]?.content ||
      book.description ||
      `Every chapter of ${book.title} adds another lens to how you notice the world.`;
    const pct = Math.round((book.progress || 0) * 100);
    const isFinished = getEffectiveReadingStatus(book) === 'finished';
    const headline = isFinished
      ? `What Stays After ${cleanSnippet(book.title, 38)}`
      : `Mid-Read Pause: ${cleanSnippet(book.title, 40)}`;
    if (!existingLower.has(headline.toLowerCase())) {
      cards.push({
        id: `wisdom-${book.id}-${now}-base`,
        bookId: book.id,
        bookTitle: book.title,
        author: book.author || 'Unknown Author',
        category,
        headline,
        insight: isFinished
          ? `You finished ${book.title} by ${book.author || 'its author'}. The highest-leverage moment of any book is capturing the single idea you want to carry forward six months from now.`
          : `You are ${pct}% through ${book.title}. Pausing mid-book to articulate one pattern or tension sharpens both comprehension and creative recall.`,
        quote: cleanSnippet(fallbackQuote, 230),
        actionableStep: isFinished
          ? `Open Solis and capture your 3-sentence takeaway from [[${book.title}]] while the book is still vivid.`
          : `During your next reading session in ${book.title}, highlight one sentence that challenges an assumption you hold.`,
        gradient: pickGradient(`${book.id}:base`, cards.length + 2),
        source: 'heuristic',
        createdAt: now + cards.length,
      });
    }
  }

  return cards;
}

/**
 * Merges local and remote Turso WisdomState using last-write-wins (LWW) timestamps
 * so deletions stay deleted AND explicit restores/re-generations survive pulls.
 */
export function mergeWisdomStates(local: WisdomState, remote: WisdomState | null): WisdomState {
  if (!remote) return local;

  const mergeMaxMap = (
    a?: Record<string, number>,
    b?: Record<string, number>
  ): Record<string, number> => {
    const out: Record<string, number> = { ...(a || {}) };
    for (const [k, v] of Object.entries(b || {})) {
      if (typeof v === 'number' && v > (out[k] ?? 0)) out[k] = v;
    }
    return out;
  };

  const deletedAt = mergeMaxMap(local.deletedAt, remote.deletedAt);
  const restoredAt = mergeMaxMap(local.restoredAt, remote.restoredAt);
  const suppressedBookAt = mergeMaxMap(local.suppressedBookAt, remote.suppressedBookAt);
  const unsuppressedBookAt = mergeMaxMap(local.unsuppressedBookAt, remote.unsuppressedBookAt);

  // Backfill legacy array-only states with timestamp 1 so newer explicit restores (> 1) win.
  for (const id of [...local.deletedIds, ...remote.deletedIds]) {
    if (!deletedAt[id]) deletedAt[id] = 1;
  }
  for (const bid of [...local.suppressedBookIds, ...remote.suppressedBookIds]) {
    if (!suppressedBookAt[bid]) suppressedBookAt[bid] = 1;
  }

  const deletedSet = new Set<string>();
  for (const [id, delTs] of Object.entries(deletedAt)) {
    const resTs = restoredAt[id] ?? 0;
    if (delTs > resTs) deletedSet.add(id);
  }

  const suppressedSet = new Set<string>();
  for (const [bid, supTs] of Object.entries(suppressedBookAt)) {
    const unsupTs = unsuppressedBookAt[bid] ?? 0;
    if (supTs > unsupTs) suppressedSet.add(bid);
  }

  const generatedSet = new Set<string>([...local.generatedBookIds, ...remote.generatedBookIds]);

  const itemMap = new Map<string, HeadwayInspiration>();
  for (const item of [...remote.items, ...local.items]) {
    if (deletedSet.has(item.id)) continue;
    const prev = itemMap.get(item.id);
    if (!prev || (item.createdAt || 0) >= (prev.createdAt || 0)) {
      itemMap.set(item.id, item);
    }
  }

  return {
    items: Array.from(itemMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    deletedIds: Array.from(deletedSet),
    suppressedBookIds: Array.from(suppressedSet),
    generatedBookIds: Array.from(generatedSet),
    showStarters: local.showStarters ?? remote.showStarters ?? false,
    deletedAt,
    restoredAt,
    suppressedBookAt,
    unsuppressedBookAt,
  };
}
