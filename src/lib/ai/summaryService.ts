import { Book, BookHighlight } from '@/types/book';

export interface BookSummaryResult {
  summary: string;
  keyTakeaways: string[];
  engineUsed: 'window.ai' | 'gemini' | 'heuristic';
  readingTimeMinutes: number;
}

interface SummarizeOptions {
  apiKey?: string;
  highlights?: BookHighlight[];
  chapterTitles?: string[];
}

/**
 * Multi-Engine Summarization Service:
 * 1. Chrome On-Device Built-in AI (`window.ai`)
 * 2. Cloud Google Gemini 1.5 Flash API (when API key is provided)
 * 3. Intelligent Heuristic Headway-style Offline Synthesizer
 */
export async function generateBookSummary(
  book: Book,
  options: SummarizeOptions = {}
): Promise<BookSummaryResult> {
  const highlightSnippets = (options.highlights || [])
    .map(h => h.text.trim())
    .filter(Boolean)
    .slice(0, 5);

  // 1. Try On-Device Built-in AI (Chrome / Edge Gemini Nano)
  if (typeof window !== 'undefined' && (window as any).ai?.languageModel) {
    try {
      const capabilities = await (window as any).ai.languageModel.capabilities();
      if (capabilities.available === 'readily' || capabilities.available === 'after-download') {
        const session = await (window as any).ai.languageModel.create({
          systemPrompt: 'You are an executive book curator. Generate a 2-3 sentence punchy synopsis and 4 actionable key takeaways.'
        });

        const prompt = `Synthesize this book:
Title: "${book.title}"
Author: "${book.author}"
Description: "${book.description || ''}"
${highlightSnippets.length > 0 ? `Selected Highlights: ${highlightSnippets.join('; ')}` : ''}

Respond strictly in this format:
EXECUTIVE_SUMMARY: [2-3 sentences]
KEY_TAKEAWAYS:
- [Takeaway 1]
- [Takeaway 2]
- [Takeaway 3]
- [Takeaway 4]`;

        const result = await session.prompt(prompt);
        session.destroy();

        const parsed = parseTextSummary(result, book);
        if (parsed.summary && parsed.keyTakeaways.length > 0) {
          return {
            ...parsed,
            engineUsed: 'window.ai',
            readingTimeMinutes: estimateReadingTime(book)
          };
        }
      }
    } catch (err) {
      console.warn('On-device window.ai summarization skipped:', err);
    }
  }

  // 2. Try Gemini 1.5 Flash API (Cloud)
  if (options.apiKey && options.apiKey.trim().length > 10) {
    try {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${encodeURIComponent(options.apiKey.trim())}`;
      const prompt = `You are an expert reading coach and executive summarizer like Blinkist or Headway.
Synthesize the following book into an engaging executive summary and 4 actionable key takeaways.

Title: "${book.title}"
Author: "${book.author}"
Format: "${book.format}"
Description: "${book.description || ''}"
${options.chapterTitles && options.chapterTitles.length > 0 ? `TOC: ${options.chapterTitles.slice(0, 10).join(', ')}` : ''}
${highlightSnippets.length > 0 ? `Top Highlights: ${highlightSnippets.join(' | ')}` : ''}

Output strictly valid JSON:
{
  "summary": "2-3 sentence high-impact executive summary",
  "keyTakeaways": [
    "First core principle with brief actionable insight",
    "Second core principle with brief actionable insight",
    "Third core principle with brief actionable insight",
    "Fourth core principle with brief actionable insight"
  ]
}`;

      const res = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json'
          }
        })
      });

      if (res.ok) {
        const data = await res.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          const json = JSON.parse(text);
          if (json.summary && Array.isArray(json.keyTakeaways) && json.keyTakeaways.length > 0) {
            return {
              summary: json.summary,
              keyTakeaways: json.keyTakeaways,
              engineUsed: 'gemini',
              readingTimeMinutes: estimateReadingTime(book)
            };
          }
        }
      }
    } catch (err) {
      console.warn('Gemini API summarization failed, falling back to heuristic:', err);
    }
  }

  // 3. Tier 3: Intelligent Heuristic Headway Synthesizer (Offline & Guaranteed)
  const heuristic = synthesizeHeuristicTakeaways(book, highlightSnippets);
  return {
    summary: heuristic.summary,
    keyTakeaways: heuristic.keyTakeaways,
    engineUsed: 'heuristic',
    readingTimeMinutes: estimateReadingTime(book)
  };
}

function parseTextSummary(text: string, book: Book): { summary: string; keyTakeaways: string[] } {
  let summary = '';
  const keyTakeaways: string[] = [];

  const summaryMatch = text.match(/EXECUTIVE_SUMMARY:\s*([\s\S]*?)(?=KEY_TAKEAWAYS:|$)/i);
  if (summaryMatch && summaryMatch[1]) {
    summary = summaryMatch[1].trim();
  }

  const lines = text.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('-') || trimmed.startsWith('*') || /^\d+\./.test(trimmed)) {
      const clean = trimmed.replace(/^[-*]|\d+\.\s*/, '').trim();
      if (clean && !clean.toUpperCase().includes('KEY_TAKEAWAYS')) {
        keyTakeaways.push(clean);
      }
    }
  }

  return {
    summary: summary || book.description?.slice(0, 200) || `Executive synthesis of ${book.title}.`,
    keyTakeaways: keyTakeaways.length > 0 ? keyTakeaways : synthesizeHeuristicTakeaways(book, []).keyTakeaways
  };
}

function synthesizeHeuristicTakeaways(
  book: Book,
  highlights: string[]
): { summary: string; keyTakeaways: string[] } {
  const rawDesc = book.description || '';
  const sentences = rawDesc
    .split(/(?<=[.?!])\s+/)
    .map(s => s.trim())
    .filter(s => s.length > 20);

  // Executive summary from first 2 meaningful sentences or tailored blurb
  let summary = sentences.slice(0, 2).join(' ');
  if (!summary || summary.length < 30) {
    summary = `"${book.title}" by ${book.author} provides core principles and frameworks to transform understanding and everyday practice.`;
  }

  const takeaways: string[] = [];

  // If user has highlights, turn the top highlights into takeaways
  if (highlights.length > 0) {
    highlights.slice(0, 2).forEach(h => {
      takeaways.push(`Key Insight: "${h.slice(0, 140)}${h.length > 140 ? '...' : ''}"`);
    });
  }

  // Genre & Title Specific Insights
  const lowerTitle = book.title.toLowerCase();
  const lowerDesc = rawDesc.toLowerCase();

  if (lowerTitle.includes('power of now') || lowerDesc.includes('presence') || lowerDesc.includes('now')) {
    takeaways.push('Presence Over Ego: The present moment is the only reality; suffering arises when resisting the current state of what is.');
    takeaways.push('Observing the Thinker: Detach from internal psychological chatter by stepping back as the silent witness of your thoughts.');
    takeaways.push('Acceptance of the Flow: Surrender is an active alignment with life rather than passive resignation.');
    takeaways.push('Transcending Time: Future anxiety and past regret vanish when attention is grounded completely in sensory presence.');
  } else if (lowerTitle.includes('habit') || lowerDesc.includes('atomic')) {
    takeaways.push('Small 1% Increments: Compound gains of daily micro-habits produce exponential personal transformation over time.');
    takeaways.push('Systems Over Goals: You do not rise to the level of your goals; you fall to the level of your systems.');
    takeaways.push('Identity-Based Change: True behavioral shifts occur when habits reinforce the type of person you wish to become.');
    takeaways.push('The 4 Laws of Behavior: Make habits obvious, attractive, easy, and satisfying to ensure lifelong adherence.');
  } else if (lowerTitle.includes('system') || lowerDesc.includes('cyberpunk') || lowerDesc.includes('technology')) {
    takeaways.push('Feedback Architecture: Systemic outcomes are governed by balancing and reinforcing feedback loops.');
    takeaways.push('Leverage Points: Subtle targeted interventions at structural nodes yield massive non-linear shifts.');
    takeaways.push('Emergence: The behavior of the whole cannot be predicted solely by examining individual isolated components.');
    takeaways.push('Resilience: System longevity depends on buffering capacity, adaptability, and self-organization.');
  } else if (sentences.length >= 3) {
    // Extract remaining informative sentences
    sentences.slice(2, 6).forEach(s => {
      if (takeaways.length < 4) {
        takeaways.push(s.replace(/^[a-z]/, c => c.toUpperCase()));
      }
    });
  }

  // Fallback defaults if still needed
  while (takeaways.length < 3) {
    if (takeaways.length === 0) {
      takeaways.push(`Core Thesis: Master the fundamental models detailed by ${book.author} to execute with higher clarity.`);
    } else if (takeaways.length === 1) {
      takeaways.push('Deliberate Practice: Translate conceptual reading into daily habits and structured note-taking.');
    } else {
      takeaways.push('Reflective Synthesis: Capture memorable quotes in your Obsidian vault to generate connected knowledge graphs.');
    }
  }

  return { summary, keyTakeaways: takeaways.slice(0, 4) };
}

function estimateReadingTime(book: Book): number {
  if (book.totalPages) {
    return Math.round(book.totalPages * 1.8);
  }
  if (book.totalAudioDuration) {
    return Math.round(book.totalAudioDuration / 60);
  }
  return 120; // Default estimate in minutes
}
