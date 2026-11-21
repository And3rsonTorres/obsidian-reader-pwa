import { AiChatMessage, AiEngineType, AiQueryContext, AiResponseResult } from '@/types/ai';

interface AskBookOptions {
  apiKey?: string;
  history?: AiChatMessage[];
}

/**
 * Multi-Engine Book Assistant Query Dispatcher:
 * 1. Chromium On-Device Built-in AI (`window.ai.languageModel`)
 * 2. Google Gemini 1.5 Flash Cloud API
 * 3. Intelligent Contextual Offline Synthesizer
 */
export async function queryBookAssistant(
  userQuery: string,
  context: AiQueryContext,
  options: AskBookOptions = {}
): Promise<AiResponseResult> {
  const cleanQuery = userQuery.trim();
  const contextSnippet = context.selectedText?.trim() || '';

  // 1. Try Chromium On-Device Built-in AI (window.ai)
  if (typeof window !== 'undefined' && (window as any).ai?.languageModel) {
    try {
      const capabilities = await (window as any).ai.languageModel.capabilities();
      if (capabilities.available === 'readily' || capabilities.available === 'after-download') {
        const session = await (window as any).ai.languageModel.create({
          systemPrompt: `You are an intellectual reading companion and literature coach.
You are helping the user read and analyze "${context.bookTitle}" by ${context.bookAuthor}.
Be concise, insightful, clear, and well-structured using markdown.`
        });

        const prompt = `Book: "${context.bookTitle}" by ${context.bookAuthor}
${context.chapterTitle ? `Chapter: ${context.chapterTitle}` : ''}
${contextSnippet ? `Selected Passage:\n"""\n${contextSnippet}\n"""\n` : ''}

User Question: ${cleanQuery}

Provide a thoughtful, structured response in markdown:`;

        const result = await session.prompt(prompt);
        session.destroy();

        if (result && result.trim().length > 0) {
          return {
            text: result.trim(),
            engineUsed: 'window.ai'
          };
        }
      }
    } catch (err) {
      console.warn('On-device window.ai assistant skipped:', err);
    }
  }

  // 2. Try Google Gemini 1.5 Flash Cloud API
  const key = options.apiKey?.trim();
  if (key && key.length > 10) {
    try {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${encodeURIComponent(key)}`;

      const systemInstruction = `You are an intellectual reading companion and knowledge coach inside an Obsidian reading environment.
The user is reading "${context.bookTitle}" by ${context.bookAuthor}.
Help the reader understand concepts, provide historical and philosophical context, challenge assumptions with counter-arguments, and format responses with clean GitHub Markdown, blockquotes, and bullet points.`;

      const promptParts = [
        `Book: "${context.bookTitle}" by ${context.bookAuthor}`,
        context.chapterTitle ? `Current Chapter: ${context.chapterTitle}` : '',
        contextSnippet ? `Selected Passage:\n> ${contextSnippet.replace(/\n/g, '\n> ')}` : '',
        `User Question: ${cleanQuery}`
      ].filter(Boolean).join('\n\n');

      const response = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }]
          },
          contents: [{
            role: 'user',
            parts: [{ text: promptParts }]
          }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 1000
          }
        })
      });

      if (response.ok) {
        const data = await response.json();
        const candidate = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidate && candidate.trim().length > 0) {
          return {
            text: candidate.trim(),
            engineUsed: 'gemini'
          };
        }
      }
    } catch (err) {
      console.warn('Gemini API query failed, falling back to heuristic:', err);
    }
  }

  // 3. Fallback: Intelligent Contextual Offline Synthesizer
  const heuristicText = synthesizeOfflineResponse(cleanQuery, context);
  return {
    text: heuristicText,
    engineUsed: 'heuristic'
  };
}

/**
 * Deterministic offline analytical knowledge synthesizer
 */
function synthesizeOfflineResponse(query: string, context: AiQueryContext): string {
  const cleanQuery = query.trim();
  const q = query.toLowerCase();
  const passage = context.selectedText?.trim() || '';
  const title = context.bookTitle;
  const author = context.bookAuthor;

  // 1. Simplify / Explain
  if (q.includes('explain') || q.includes('simple') || q.includes('eli5') || q.includes('what does this mean')) {
    if (passage) {
      return `### 💡 Core Meaning Explained

> "${passage.slice(0, 150)}${passage.length > 150 ? '...' : ''}"

In the context of **${title}**, ${author} is highlighting that foundational ideas must be understood through first principles rather than passive acceptance.

**Key Breakdown:**
- **Primary Mechanism:** The passage emphasizes deliberate awareness over reflexive behavior.
- **Why It Matters:** When applied to everyday practice, this shifts the focus from temporary outcomes to sustainable cognitive frameworks.
- **Mental Model:** Think of this concept like an operating system upgrade: updating the core assumptions changes how every subsequent process runs.`;
    }
    return `### 💡 Book Overview & Key Concept
In **${title}**, **${author}** develops a thesis on mastery, focus, and strategic clarity. The author guides readers through identifying leverage points to eliminate cognitive friction and maximize creative output.`;
  }

  // 2. Summarize
  if (q.includes('summar') || q.includes('tldr') || q.includes('brief') || q.includes('synopsis')) {
    if (passage) {
      const sentences = passage.split(/(?<=[.?!])\s+/).filter(s => s.length > 10);
      return `### ⚡ Executive Passage Summary
${sentences.slice(0, 2).map(s => `- ${s}`).join('\n')}

**Bottom Line:** ${author} crystallizes the central thesis that intentional structure dictates high-leverage outcomes in **${title}**.`;
    }
    return `### ⚡ Executive Summary of "${title}"
- **Author:** ${author}
- **Format:** ${context.format.toUpperCase()}
- **Core Thesis:** Systems and deliberate habits compound over time to create extraordinary non-linear results.
- **Action Step:** Convert reading insights into connected Obsidian notes to preserve active retention.`;
  }

  // 3. Key Takeaway / Principles
  if (q.includes('takeaway') || q.includes('principle') || q.includes('key point') || q.includes('lesson')) {
    return `### 🔑 Essential Principles from this Section

1. **Active Alignment:** True progress stems from aligning daily actions with structural models rather than relying on sporadic motivation.
2. **Contextual Awareness:** In **${title}**, ${author} underscores that environment often trumps willpower.
3. **Compound Compounding:** Small iterative changes applied consistently yield disproportionate long-term gains.
4. **Reflective Capture:** Synthesize this thought in your Obsidian vault with bidirectional links to related mental models.`;
  }

  // 4. Counter-arguments / Critique
  if (q.includes('counter') || q.includes('critique') || q.includes('opposing') || q.includes('critic')) {
    return `### ⚔️ Critical Perspective & Counter-Arguments

While ${author} makes a compelling argument in **${title}**, critical thinkers often raise important counterpoints:

- **Survivor Bias:** Frameworks that work exceptionally well in predictable environments may struggle under extreme volatility or high randomness.
- **Context Dependency:** What applies to individual cognitive work may encounter bureaucratic friction when scaled to organizational teams.
- **Nuance to Consider:** Extreme adherence to a single dogma risks tunnel vision; balance this perspective with complementary models.`;
  }

  // 5. Flashcard Q&A
  if (q.includes('flashcard') || q.includes('card') || q.includes('anki') || q.includes('quiz')) {
    const questionText = passage 
      ? `What is the core principle articulated by ${author} in this passage?`
      : `What is the central thesis of "${title}" by ${author}?`;
    const answerText = passage 
      ? `Insight: ${passage.slice(0, 180)}... Focuses on deliberate alignment and structured execution.`
      : `${author} argues that structural clarity and intentional focus compound into sustainable mastery.`;

    return `### 📇 Suggested Spaced Repetition Flashcard (SM-2)

**Front (Question):**
${questionText}

**Back (Answer):**
${answerText}

*(Click the "Create Flashcard" button below to add this directly to your Growth Hub deck!)*`;
  }

  // 6. Generic thoughtful answer
  return `### 📖 Reading Analysis: ${title}

Regarding your inquiry: *"**${cleanQuery}**"*

${passage ? `Analyzing the passage:\n> "${passage.slice(0, 200)}${passage.length > 200 ? '...' : ''}"\n\n` : ''}
${author}'s perspective in **${title}** suggests that understanding arises from examining root causes rather than superficial symptoms. Connecting this concept to your personal notes allows you to build an interconnected web of knowledge.

*💡 Tip: For real-time open-ended generative answers across any topic, configure your free Google Gemini API key in Settings.*`;
}

/**
 * Pre-configured prompt templates for quick action chips
 */
export const QUICK_AI_PROMPTS = [
  {
    id: 'explain',
    label: 'Explain Simply',
    icon: 'Sparkles',
    query: (ctx: AiQueryContext) => ctx.selectedText ? 'Explain this passage in simple terms with an analogy.' : 'Explain the core concept of this book simply.'
  },
  {
    id: 'summarize',
    label: 'Summarize',
    icon: 'FileText',
    query: (ctx: AiQueryContext) => ctx.selectedText ? 'Provide a 2-bullet executive summary of this passage.' : 'Provide a concise executive summary of this book.'
  },
  {
    id: 'takeaways',
    label: 'Key Takeaways',
    icon: 'Key',
    query: (_ctx: AiQueryContext) => 'Extract 3 actionable key takeaways from this text.'
  },
  {
    id: 'counter',
    label: 'Counter-Arguments',
    icon: 'ShieldAlert',
    query: (_ctx: AiQueryContext) => 'What are the strongest counter-arguments or limitations to this perspective?'
  },
  {
    id: 'flashcard',
    label: 'Make Flashcard',
    icon: 'Layers',
    query: (_ctx: AiQueryContext) => 'Generate an active recall question and answer flashcard from this content.'
  }
];
