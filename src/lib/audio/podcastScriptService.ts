import { Book, BookHighlight } from '@/types/book';
import {
  PodcastAppOrigin,
  PodcastEpisode,
  PodcastFormat,
  PodcastLength,
  PodcastShowNotes,
  PodcastTurn,
  WritingEntry,
} from '@/types/writing';
import { callGeminiProxy } from '@/lib/ai/geminiClient';

export interface PodcastGenerationInput {
  appOrigin: PodcastAppOrigin;
  format: PodcastFormat;
  length: PodcastLength;
  /** Solis active draft or selected archive drafts */
  drafts?: Array<{ id: string; title: string; content: string }>;
  /** Lunaris selected books (1 for previously-on; 1-3 for book-club) */
  books?: Book[];
  /** Explicitly selected highlights (already user-chosen or spoiler-filtered) */
  highlights?: BookHighlight[];
  hostAVoice?: string;
  hostBVoice?: string;
  hostAName?: string;
  hostBName?: string;
  /** Optional BYOK Gemini API key (never falls back to a server key) */
  apiKey?: string;
}

export const FORMAT_META: Record<
  PodcastFormat,
  {
    label: string;
    shortLabel: string;
    description: string;
    twoHost: boolean;
    defaultHostA: string;
    defaultHostB: string;
  }
> = {
  'deep-dive': {
    label: 'Two-Host Deep Dive',
    shortLabel: 'Deep Dive',
    description: 'Two hosts riff on your ideas, draw hidden connections, and surface blind spots.',
    twoHost: true,
    defaultHostA: 'Maya',
    defaultHostB: 'Leo',
  },
  'solo-essay': {
    label: 'Solo Reflective Essay',
    shortLabel: 'Solo Essay',
    description: 'One calm narrator expands your writing into a polished spoken essay with takeaways.',
    twoHost: false,
    defaultHostA: 'Solis Narrator',
    defaultHostB: 'Solis Narrator',
  },
  socratic: {
    label: 'Socratic Critique',
    shortLabel: 'Socratic',
    description: 'A sharp interviewer challenges assumptions in your draft while a defender responds.',
    twoHost: true,
    defaultHostA: 'Clara',
    defaultHostB: 'Julian',
  },
  'previously-on': {
    label: 'Previously On… (Spoiler-Free)',
    shortLabel: 'Previously On…',
    description: 'Calm 1–2 min catch-up strictly capped at your current reading position — zero spoilers.',
    twoHost: false,
    defaultHostA: 'Lunaris Guide',
    defaultHostB: 'Lunaris Guide',
  },
  'book-club': {
    label: 'Two-Host Book Club',
    shortLabel: 'Book Club',
    description: 'Two hosts synthesize themes, highlights, and tensions across 1–3 books you read.',
    twoHost: true,
    defaultHostA: 'Nora',
    defaultHostB: 'Theo',
  },
};

const LENGTH_TURN_TARGETS: Record<PodcastLength, { min: number; max: number; label: string }> = {
  short: { min: 6, max: 8, label: '~2 min' },
  standard: { min: 10, max: 14, label: '~5 min' },
  deep: { min: 16, max: 20, label: '~8–10 min' },
};

function cleanText(raw: string, maxLen = 400): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxLen) return collapsed;
  return `${collapsed.slice(0, maxLen - 1).trimEnd()}…`;
}

function extractSentences(text: string, maxCount = 6): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[-*#>\s]+/, '').trim())
    .filter((s) => s.length >= 24 && s.length <= 280)
    .slice(0, maxCount);
}

/**
 * Strictly filters a book's highlights to only those at or before the reader's
 * current progress so "Previously On…" briefings can NEVER spoil ahead.
 */
export function filterSpoilerFreeHighlights(
  book: Book,
  highlights: BookHighlight[]
): { allowed: BookHighlight[]; capLabel: string } {
  const pct = Math.round(Math.min(1, Math.max(0, book.progress || 0)) * 100);
  const forBook = highlights.filter((h) => h.bookId === book.id && h.text?.trim());

  if (book.format === 'pdf' && book.currentPage && book.currentPage > 0) {
    const capPage = book.currentPage;
    const allowed = forBook.filter(
      (h) => typeof h.pageNumber !== 'number' || h.pageNumber <= capPage
    );
    return {
      allowed,
      capLabel: `Spoiler-Free · Capped at Page ${capPage} (${pct}%)`,
    };
  }

  if (book.format === 'epub') {
    // Parse chapter index from currentCfi ("ch:3:0.45") or currentPage (1-based chapter)
    let capChapterIdx: number | null = null;
    if (book.currentCfi) {
      const m = book.currentCfi.match(/ch:(\d+)/i);
      if (m) capChapterIdx = Number(m[1]);
    }
    if (capChapterIdx === null && book.currentPage && book.currentPage > 0) {
      capChapterIdx = Math.max(0, book.currentPage - 1);
    }
    if (capChapterIdx !== null) {
      const allowed = forBook.filter(
        (h) => typeof h.chapterIndex !== 'number' || h.chapterIndex <= capChapterIdx!
      );
      return {
        allowed,
        capLabel: `Spoiler-Free · Capped at Ch. ${capChapterIdx + 1} (${pct}%)`,
      };
    }
  }

  return {
    allowed: forBook,
    capLabel: `Spoiler-Free · Capped at ${pct}% progress`,
  };
}

/**
 * Pure BYOK 3-tier Podcast Script & Show Notes Synthesizer:
 * 1. BYOK Gemini Flash (only called when personal API key is provided)
 * 2. Chrome On-Device Built-in AI (window.LanguageModel / window.ai.languageModel)
 * 3. Rich offline heuristic synthesizer grounded in the user's real drafts, books & highlights
 */
export async function generatePodcastEpisode(
  input: PodcastGenerationInput
): Promise<PodcastEpisode> {
  const meta = FORMAT_META[input.format];
  const turnTarget = LENGTH_TURN_TARGETS[input.length];
  const hostAName = input.hostAName?.trim() || meta.defaultHostA;
  const hostBName = meta.twoHost ? input.hostBName?.trim() || meta.defaultHostB : hostAName;
  const hostAVoice = input.hostAVoice || 'Kore';
  const hostBVoice = input.hostBVoice || 'Puck';

  const drafts = (input.drafts || []).filter((d) => d.content?.trim() || d.title?.trim());
  const books = (input.books || []).filter((b) => b.id && b.title?.trim());

  let spoilerCapLabel: string | undefined;
  let effectiveHighlights = (input.highlights || []).filter((h) => h.text?.trim());

  if (input.format === 'previously-on') {
    if (books.length > 0) {
      const filtered = filterSpoilerFreeHighlights(books[0], effectiveHighlights);
      effectiveHighlights = filtered.allowed;
      spoilerCapLabel = filtered.capLabel;
    } else {
      spoilerCapLabel = 'Spoiler-Free · Capped at 0% progress';
    }
  }

  const contextBlocks: string[] = [];
  if (drafts.length > 0) {
    drafts.slice(0, 5).forEach((d, idx) => {
      contextBlocks.push(
        `Draft ${idx + 1} — "${d.title || 'Untitled Reflection'}":\n${cleanText(d.content, 1600)}`
      );
    });
  }
  if (books.length > 0) {
    books.slice(0, 3).forEach((b, idx) => {
      const pct = Math.round((b.progress || 0) * 100);
      const parts = [
        `Book ${idx + 1} — "${b.title}" by ${b.author || 'Unknown Author'} (${pct}% read)`,
      ];
      if (b.recentQuotes && b.recentQuotes.length > 0) {
        parts.push(
          `Recent passages read: ${b.recentQuotes
            .slice(0, 3)
            .map((q) => `"${cleanText(q.text, 160)}" (${q.locationLabel})`)
            .join(' | ')}`
        );
      }
      if (input.format !== 'previously-on') {
        if (b.summary?.trim()) parts.push(`Summary: ${cleanText(b.summary, 280)}`);
        if (b.keyTakeaways?.length) parts.push(`Takeaways: ${b.keyTakeaways.slice(0, 3).join(' | ')}`);
      }
      contextBlocks.push(parts.join('\n'));
    });
  }
  if (effectiveHighlights.length > 0) {
    contextBlocks.push(
      `Selected Reader Highlights:\n${effectiveHighlights
        .slice(0, 8)
        .map(
          (h, i) =>
            `${i + 1}. "${cleanText(h.text, 180)}"${h.note ? ` (Margin note: ${cleanText(h.note, 90)})` : ''}`
        )
        .join('\n')}`
    );
  }

  const spoilerRule =
    input.format === 'previously-on'
      ? `\nCRITICAL SPOILER RULE (${spoilerCapLabel || 'Spoiler-Free'}): NEVER reveal plot twists, endings, or ideas beyond the reader's current progress. Ground every sentence ONLY in the provided passages and highlights.\n`
      : '';

  const speakerRule = meta.twoHost
    ? `Alternate naturally between two hosts: "hostA" (${hostAName}) and "hostB" (${hostBName}). Keep each turn spoken, vivid, and 2–4 sentences long (no stage directions or markdown asterisks).`
    : `Write a calm, engaging solo monologue using ONLY speaker "hostA" (${hostAName}), broken into ${turnTarget.min}–${turnTarget.max} natural spoken segments of 2–4 sentences each (no stage directions or markdown asterisks).`;

  const prompt = `Create a podcast episode in the "${meta.label}" style (${turnTarget.min}–${turnTarget.max} spoken turns, ${turnTarget.label}).
${spoilerRule}
${speakerRule}

Source Material:
${contextBlocks.join('\n\n') || 'A reflective journal entry exploring clarity, attention, and deliberate craft.'}

Return STRICT JSON with this exact shape:
{
  "title": "Short vivid episode title (4-9 words)",
  "coreThesis": "One crisp sentence distilling the central insight or tension.",
  "keyInsights": ["3 to 4 concise insights grounded in the source material"],
  "blindSpots": ["2 gentle blind spots, tensions, or unexplored angles"],
  "followUpPrompts": ["2 to 3 concise follow-up writing or reflection prompts"],
  "turns": [
    { "speaker": "hostA", "text": "Spoken dialogue turn..." }
  ]
}`;

  const parseEpisodeJson = (
    rawText: string,
    engineUsed: 'ai-gemini' | 'ai-local'
  ): PodcastEpisode | null => {
    try {
      const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
      let parsed: unknown;
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        const match = cleaned.match(/\{[\s\S]*\}/);
        if (!match) return null;
        parsed = JSON.parse(match[0]);
      }
      if (!parsed || typeof parsed !== 'object') return null;
      const obj = parsed as Record<string, unknown>;
      const rawTurns = Array.isArray(obj.turns) ? obj.turns : [];
      const now = Date.now();
      const turns: PodcastTurn[] = rawTurns
        .slice(0, 24)
        .map((t, idx): PodcastTurn | null => {
          if (!t || typeof t !== 'object') return null;
          const rec = t as Record<string, unknown>;
          const text = cleanText(String(rec.text || ''), 700);
          if (!text) return null;
          const isB = meta.twoHost && String(rec.speaker || '').toLowerCase() === 'hostb';
          return {
            id: `turn-${now}-${idx}`,
            speaker: isB ? 'hostB' : 'hostA',
            speakerName: isB ? hostBName : hostAName,
            text,
          };
        })
        .filter((x): x is PodcastTurn => x !== null);

      if (turns.length < 2) return null;

      const toList = (val: unknown, fallback: string[]): string[] => {
        if (!Array.isArray(val)) return fallback;
        const list = val.map((v) => cleanText(String(v || ''), 240)).filter(Boolean);
        return list.length > 0 ? list.slice(0, 5) : fallback;
      };

      const sourceIds = [
        ...drafts.map((d) => d.id),
        ...books.map((b) => b.id),
      ];
      const sourceTitles = [
        ...drafts.map((d) => d.title || 'Untitled Draft'),
        ...books.map((b) => b.title),
      ];

      const showNotes: PodcastShowNotes = {
        coreThesis: cleanText(String(obj.coreThesis || ''), 260) || turns[0].text,
        keyInsights: toList(obj.keyInsights, [turns[0].text]),
        blindSpots: toList(obj.blindSpots, [
          'What assumption in this reflection deserves a second look?',
        ]),
        followUpPrompts: toList(obj.followUpPrompts, [
          `Expand on the core tension raised in "${sourceTitles[0] || 'this episode'}".`,
        ]),
        ...(spoilerCapLabel ? { spoilerCapLabel } : {}),
      };

      return {
        id: `pod-${input.appOrigin}-${now}`,
        appOrigin: input.appOrigin,
        title:
          cleanText(String(obj.title || ''), 90) ||
          `${meta.shortLabel}: ${sourceTitles[0] || 'Personal Reflection'}`,
        format: input.format,
        length: input.length,
        sourceIds,
        sourceTitles,
        linkedHighlightIds: effectiveHighlights.map((h) => h.id),
        hostAVoice,
        hostBVoice,
        hostAName,
        hostBName,
        turns,
        showNotes,
        engineUsed,
        createdAt: now,
        updatedAt: now,
      };
    } catch {
      return null;
    }
  };

  // 1. BYOK Cloud Gemini Flash (strictly when personal API key is supplied)
  const cleanKey = input.apiKey?.trim();
  if (cleanKey) {
    try {
      const res = await callGeminiProxy({
        prompt,
        temperature: 0.72,
        maxOutputTokens: 2800,
        responseMimeType: 'application/json',
        userApiKey: cleanKey,
      });
      if (res?.text) {
        const ep = parseEpisodeJson(res.text, 'ai-gemini');
        if (ep) return ep;
      }
    } catch (err) {
      console.warn('BYOK Gemini podcast synthesis fell back to local engine:', err);
    }
  }

  // 2. Chrome On-Device Built-in AI (window.LanguageModel / window.ai.languageModel)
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
            const ep = parseEpisodeJson(raw, 'ai-local');
            if (ep) return ep;
          } finally {
            session.destroy?.();
          }
        }
      } else if (win.ai?.languageModel?.create) {
        const session = await win.ai.languageModel.create();
        try {
          const raw = await session.prompt(prompt);
          const ep = parseEpisodeJson(raw, 'ai-local');
          if (ep) return ep;
        } finally {
          session.destroy?.();
        }
      }
    } catch {
      // Fall through silently to offline heuristic synthesizer
    }
  }

  // 3. Offline Heuristic Podcast Synthesizer
  return buildHeuristicPodcastEpisode({
    ...input,
    drafts,
    books,
    highlights: effectiveHighlights,
    hostAName,
    hostBName,
    hostAVoice,
    hostBVoice,
    spoilerCapLabel,
  });
}

function buildHeuristicPodcastEpisode(
  params: PodcastGenerationInput & {
    drafts: Array<{ id: string; title: string; content: string }>;
    books: Book[];
    highlights: BookHighlight[];
    hostAName: string;
    hostBName: string;
    hostAVoice: string;
    hostBVoice: string;
    spoilerCapLabel?: string;
  }
): PodcastEpisode {
  const now = Date.now();
  const meta = FORMAT_META[params.format];
  const targetCount = LENGTH_TURN_TARGETS[params.length].min;
  const primaryTitle =
    params.drafts[0]?.title?.trim() ||
    params.books[0]?.title?.trim() ||
    'Your Reflection';
  const secondaryTitles = [
    ...params.drafts.slice(1).map((d) => d.title || 'Draft'),
    ...params.books.slice(1).map((b) => b.title),
  ];

  const draftSentences = params.drafts.flatMap((d) => extractSentences(d.content, 4));
  const quoteSnippets = [
    ...params.highlights.map((h) => cleanText(h.text, 180)),
    ...params.books.flatMap((b) => (b.recentQuotes || []).map((q) => cleanText(q.text, 180))),
  ].filter(Boolean);

  const keyPoint1 =
    draftSentences[0] ||
    quoteSnippets[0] ||
    `You are circling a central question inside "${primaryTitle}" that rewards slowing down and naming clearly.`;
  const keyPoint2 =
    draftSentences[1] ||
    quoteSnippets[1] ||
    `Looking closely at the structure of "${primaryTitle}", there is a quiet tension between what you observe and what you want to practice next.`;
  const keyPoint3 =
    quoteSnippets[0] ||
    draftSentences[2] ||
    `Returning to your own words out loud reveals rhythms and unspoken assumptions that silent reading often hides.`;

  const rawTurns: Array<{ speaker: 'hostA' | 'hostB'; text: string }> = [];
  const pushTurn = (speaker: 'hostA' | 'hostB', text: string) => {
    rawTurns.push({ speaker: meta.twoHost ? speaker : 'hostA', text: cleanText(text, 650) });
  };

  if (params.format === 'previously-on') {
    const book = params.books[0];
    const pct = Math.round((book?.progress || 0) * 100);
    pushTurn(
      'hostA',
      `Welcome back to "${primaryTitle}". Before you turn the next page, let us do a calm, spoiler-free catch-up grounded strictly in where you left off at ${pct} percent.`
    );
    pushTurn('hostA', `So far, one of the most resonant threads you marked is this: ${keyPoint1}`);
    if (quoteSnippets[1]) {
      pushTurn('hostA', `You also paused on a second passage worth keeping fresh in mind: ${quoteSnippets[1]}`);
    } else {
      pushTurn('hostA', `Keep your eye on how the ideas connect as you resume: ${keyPoint2}`);
    }
    pushTurn(
      'hostA',
      `Notice what questions are still open at this point in the book. You do not need to remember every detail—just carry the main thread forward.`
    );
    pushTurn(
      'hostA',
      `As you read the next few pages, watch for one sentence that either deepens or challenges what you have already highlighted.`
    );
    pushTurn(
      'hostA',
      `Whenever you are ready, open the book and step right back into "${primaryTitle}".`
    );
  } else if (params.format === 'socratic') {
    pushTurn(
      'hostA',
      `Today we are putting "${primaryTitle}" through a friendly Socratic critique. Let us start with your core claim: ${keyPoint1}`
    );
    pushTurn(
      'hostB',
      `That is a strong starting point, and I can see why it matters. Still, let me push gently: what happens if the opposite is also partly true?`
    );
    pushTurn(
      'hostA',
      `Fair challenge. Another line in the draft points in a deeper direction: ${keyPoint2}`
    );
    pushTurn(
      'hostB',
      `Yes—and that is where the real essay lives. Instead of smoothing over that tension, what if you made the tension the centerpiece?`
    );
    pushTurn(
      'hostA',
      `Connecting it with ${quoteSnippets[0] ? `the highlighted passage "${quoteSnippets[0]}"` : 'a concrete lived example'} would ground the argument immediately.`
    );
    pushTurn(
      'hostB',
      `Here is the question to take back to your desk: if a skeptical friend read "${primaryTitle}", which single sentence would they ask you to prove?`
    );
  } else if (params.format === 'solo-essay') {
    pushTurn(
      'hostA',
      `Take a breath and listen to your own thinking in "${primaryTitle}" spoken aloud. When ideas move from the screen to the ear, their real shape comes into focus.`
    );
    pushTurn('hostA', `At the heart of this piece is a clear observation: ${keyPoint1}`);
    pushTurn('hostA', `Building on that thread, another important layer emerges: ${keyPoint2}`);
    if (quoteSnippets[0]) {
      pushTurn('hostA', `That echoes a passage you saved earlier: ${quoteSnippets[0]}`);
    }
    pushTurn(
      'hostA',
      `Pause for a moment on what remains unsaid. Often the most honest paragraph in a reflection is the one we write right after listening back.`
    );
    pushTurn(
      'hostA',
      `Carry one concrete question into your next writing session, and let "${primaryTitle}" keep evolving.`
    );
  } else {
    // deep-dive or book-club (two hosts)
    const scopeLabel =
      secondaryTitles.length > 0
        ? `"${primaryTitle}" alongside ${secondaryTitles.slice(0, 2).map((t) => `"${t}"`).join(' and ')}`
        : `"${primaryTitle}"`;
    pushTurn(
      'hostA',
      `Welcome in! Today we are unpacking ${scopeLabel}, pulling out the sharpest insights and the blind spots hiding between the lines.`
    );
    pushTurn(
      'hostB',
      `What jumped out at me immediately was this core thread: ${keyPoint1} It sets the tone for everything else.`
    );
    pushTurn(
      'hostA',
      `Right, and when you pair that with the next observation—${keyPoint2}—you start seeing a bigger pattern emerge.`
    );
    pushTurn(
      'hostB',
      `Exactly. ${quoteSnippets[0] ? `Look at this passage that was saved: "${quoteSnippets[0]}" That reinforces the same instinct from a fresh angle.` : 'What makes this compelling is how personal and grounded the voice already feels.'}`
    );
    pushTurn(
      'hostA',
      `If we had to name one blind spot worth exploring next, it would be testing where this idea breaks down in everyday practice.`
    );
    pushTurn(
      'hostB',
      `Love that. Start a quick follow-up draft capturing one real-world counterexample or next experiment—that will take "${primaryTitle}" to another level.`
    );
  }

  // Pad gently if user requested Standard or Deep length offline
  const extraPrompts = [
    `Let us zoom in on the practical side: what changes this week if you actually live by the core thesis of "${primaryTitle}"?`,
    `That is the bridge between reading and craft—turning a resonant paragraph into a small, repeatable habit.`,
    `Notice also how the pacing shifts when you read the sentences aloud; shorter lines land with real weight.`,
    `And when you revisit this episode a month from now, you will be able to hear how your thinking evolved.`,
    `One more angle to keep in your pocket: compare what surprised you most here with what you believed six months ago.`,
    `That contrast is usually where your most original voice lives.`,
  ];
  let extraIdx = 0;
  while (rawTurns.length < targetCount && extraIdx < extraPrompts.length) {
    const nextSpeaker: 'hostA' | 'hostB' = rawTurns.length % 2 === 0 ? 'hostA' : 'hostB';
    pushTurn(nextSpeaker, extraPrompts[extraIdx]);
    extraIdx++;
  }

  const turns: PodcastTurn[] = rawTurns.map((t, idx) => ({
    id: `turn-${now}-${idx}`,
    speaker: t.speaker,
    speakerName: t.speaker === 'hostB' ? params.hostBName : params.hostAName,
    text: t.text,
  }));

  const showNotes: PodcastShowNotes = {
    coreThesis: keyPoint1,
    keyInsights: [keyPoint1, keyPoint2, keyPoint3].filter(
      (v, i, arr) => v && arr.indexOf(v) === i
    ),
    blindSpots: [
      `Where might the central claim in "${primaryTitle}" meet friction in real life?`,
      'What concrete story or counterexample would make this insight unmistakable?',
    ],
    followUpPrompts: [
      `Write 3 paragraphs exploring the biggest tension or counterexample in [[${primaryTitle}]].`,
      `Distill [[${primaryTitle}]] into one small experiment you can test over the next 48 hours.`,
      `Connect [[${primaryTitle}]] to another book or note in your vault that approaches this differently.`,
    ],
    ...(params.spoilerCapLabel ? { spoilerCapLabel: params.spoilerCapLabel } : {}),
  };

  const titlePrefix =
    params.format === 'previously-on'
      ? 'Previously On'
      : params.format === 'book-club'
      ? 'Book Club'
      : params.format === 'socratic'
      ? 'Socratic Critique'
      : params.format === 'solo-essay'
      ? 'Audio Essay'
      : 'Deep Dive';

  return {
    id: `pod-${params.appOrigin}-${now}`,
    appOrigin: params.appOrigin,
    title: `${titlePrefix}: ${cleanText(primaryTitle, 58)}`,
    format: params.format,
    length: params.length,
    sourceIds: [...params.drafts.map((d) => d.id), ...params.books.map((b) => b.id)],
    sourceTitles: [
      ...params.drafts.map((d) => d.title || 'Untitled Draft'),
      ...params.books.map((b) => b.title),
    ],
    linkedHighlightIds: params.highlights.map((h) => h.id),
    hostAVoice: params.hostAVoice,
    hostBVoice: params.hostBVoice,
    hostAName: params.hostAName,
    hostBName: params.hostBName,
    turns,
    showNotes,
    engineUsed: 'heuristic',
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Generates an Obsidian-ready Markdown export of a Podcast Episode's show notes & transcript.
 */
export function buildPodcastMarkdownExport(episode: PodcastEpisode): {
  filename: string;
  markdown: string;
} {
  const now = new Date(episode.createdAt || Date.now());
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const slug = episode.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  const fmtTime = (sec?: number) => {
    if (typeof sec !== 'number' || !Number.isFinite(sec)) return '';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return ` [${pad2(m)}:${pad2(s)}]`;
  };

  const lines: string[] = [
    '---',
    `title: "${episode.title.replace(/"/g, '\\"')}"`,
    `app: ${episode.appOrigin}`,
    `format: ${episode.format}`,
    `created: ${dateStr}`,
    `tags: [${episode.appOrigin}, podcast, audio-reflection]`,
    '---',
    '',
    `# ${episode.title}`,
    '',
  ];

  if (episode.showNotes.spoilerCapLabel) {
    lines.push(`> [!NOTE] ${episode.showNotes.spoilerCapLabel}`, '');
  }

  lines.push(
    '## Core Thesis',
    `> ${episode.showNotes.coreThesis}`,
    '',
    '## Key Insights',
    ...episode.showNotes.keyInsights.map((i) => `- ${i}`),
    '',
    '## Blind Spots & Tensions',
    ...episode.showNotes.blindSpots.map((b) => `- ${b}`),
    '',
    '## Follow-Up Prompts',
    ...episode.showNotes.followUpPrompts.map((p) => `- ${p}`),
    '',
    '## Transcript',
    ''
  );

  for (const turn of episode.turns) {
    lines.push(`**${turn.speakerName}**${fmtTime(turn.startTime)}: ${turn.text}`, '');
  }

  return {
    filename: `${episode.appOrigin}-podcast-${slug || 'episode'}-${dateStr}.md`,
    markdown: lines.join('\n'),
  };
}

/**
 * Merges local and remote podcast episode lists using LWW updatedAt + deletion tombstones.
 */
export function mergePodcastLists(
  local: PodcastEpisode[],
  remote: PodcastEpisode[] | undefined,
  deletedIds: Record<string, number> = {}
): PodcastEpisode[] {
  const map = new Map<string, PodcastEpisode>();
  for (const ep of [...(remote || []), ...local]) {
    const delTs = deletedIds[ep.id] || 0;
    const epTs = ep.updatedAt || ep.createdAt || 0;
    if (delTs > epTs) continue;
    const prev = map.get(ep.id);
    if (!prev || epTs >= (prev.updatedAt || prev.createdAt || 0)) {
      map.set(ep.id, {
        ...ep,
        // Preserve local audio flag if this device already holds the WAV blob
        hasLocalAudio: prev?.hasLocalAudio || ep.hasLocalAudio || false,
      });
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)
  );
}

/** Helper to map Solis WritingEntry records into compact selectable drafts */
export function toSelectableDrafts(entries: WritingEntry[]) {
  return entries.map((e) => ({
    id: e.id,
    title: e.title || 'Untitled Reflection',
    content: e.content || '',
    dateKey: e.dateKey,
  }));
}
