import { Book } from '@/types/book';
import { VaultNote } from '@/types/vault';
import { AudiobookTranscript } from '@/types/transcript';
import { ParsedEpub } from '@/lib/parsers/epubParser';

export const DEMO_TRANSCRIPT: AudiobookTranscript = {
  id: 'transcript-demo-audiobook',
  bookId: 'demo-audiobook',
  format: 'vtt',
  cues: [
    {
      id: 'cue-0',
      startTime: 0,
      endTime: 5.2,
      text: "Chapter 1: The Architecture of Deep Cognitive Flow.",
      words: [
        { word: "Chapter", start: 0, end: 0.8 },
        { word: "1:", start: 0.8, end: 1.4 },
        { word: "The", start: 1.4, end: 1.8 },
        { word: "Architecture", start: 1.8, end: 2.8 },
        { word: "of", start: 2.8, end: 3.2 },
        { word: "Deep", start: 3.2, end: 3.8 },
        { word: "Cognitive", start: 3.8, end: 4.6 },
        { word: "Flow.", start: 4.6, end: 5.2 }
      ]
    },
    {
      id: 'cue-1',
      startTime: 5.3,
      endTime: 12.8,
      text: "Deep work is the ability to focus without distraction on a cognitively demanding task.",
      words: [
        { word: "Deep", start: 5.3, end: 5.8 },
        { word: "work", start: 5.8, end: 6.4 },
        { word: "is", start: 6.4, end: 6.8 },
        { word: "the", start: 6.8, end: 7.1 },
        { word: "ability", start: 7.1, end: 7.9 },
        { word: "to", start: 7.9, end: 8.2 },
        { word: "focus", start: 8.2, end: 8.9 },
        { word: "without", start: 8.9, end: 9.6 },
        { word: "distraction", start: 9.6, end: 10.6 },
        { word: "on", start: 10.6, end: 10.9 },
        { word: "a", start: 10.9, end: 11.1 },
        { word: "cognitively", start: 11.1, end: 11.9 },
        { word: "demanding", start: 11.9, end: 12.4 },
        { word: "task.", start: 12.4, end: 12.8 }
      ]
    },
    {
      id: 'cue-2',
      startTime: 13.0,
      endTime: 21.5,
      text: "It is a skill that allows you to quickly master complicated information and produce better results in less time.",
      words: [
        { word: "It", start: 13.0, end: 13.3 },
        { word: "is", start: 13.3, end: 13.6 },
        { word: "a", start: 13.6, end: 13.8 },
        { word: "skill", start: 13.8, end: 14.4 },
        { word: "that", start: 14.4, end: 14.7 },
        { word: "allows", start: 14.7, end: 15.3 },
        { word: "you", start: 15.3, end: 15.6 },
        { word: "to", start: 15.6, end: 15.9 },
        { word: "quickly", start: 15.9, end: 16.6 },
        { word: "master", start: 16.6, end: 17.2 },
        { word: "complicated", start: 17.2, end: 18.2 },
        { word: "information", start: 18.2, end: 19.1 },
        { word: "and", start: 19.1, end: 19.4 },
        { word: "produce", start: 19.4, end: 20.1 },
        { word: "better", start: 20.1, end: 20.6 },
        { word: "results", start: 20.6, end: 21.1 },
        { word: "in", start: 21.1, end: 21.3 },
        { word: "less", start: 21.3, end: 21.5 }
      ]
    },
    {
      id: 'cue-3',
      startTime: 22.0,
      endTime: 30.2,
      text: "When you eliminate shallow obligations and create continuous blocks of uninterrupted concentration, your neuro-circuitry strengthens.",
      words: [
        { word: "When", start: 22.0, end: 22.4 },
        { word: "you", start: 22.4, end: 22.7 },
        { word: "eliminate", start: 22.7, end: 23.5 },
        { word: "shallow", start: 23.5, end: 24.1 },
        { word: "obligations", start: 24.1, end: 25.1 },
        { word: "and", start: 25.1, end: 25.4 },
        { word: "create", start: 25.4, end: 26.0 },
        { word: "continuous", start: 26.0, end: 26.8 },
        { word: "blocks", start: 26.8, end: 27.4 },
        { word: "of", start: 27.4, end: 27.7 },
        { word: "uninterrupted", start: 27.7, end: 28.7 },
        { word: "concentration,", start: 28.7, end: 29.5 },
        { word: "your", start: 29.5, end: 29.8 },
        { word: "brain", start: 29.8, end: 30.2 }
      ]
    },
    {
      id: 'cue-4',
      startTime: 30.5,
      endTime: 38.0,
      text: "In this mode, true breakthrough synthesis emerges between disparate ideas in your knowledge vault.",
      words: [
        { word: "In", start: 30.5, end: 30.8 },
        { word: "this", start: 30.8, end: 31.2 },
        { word: "mode,", start: 31.2, end: 31.7 },
        { word: "true", start: 31.7, end: 32.2 },
        { word: "breakthrough", start: 32.2, end: 33.1 },
        { word: "synthesis", start: 33.1, end: 34.0 },
        { word: "emerges", start: 34.0, end: 34.7 },
        { word: "between", start: 34.7, end: 35.3 },
        { word: "disparate", start: 35.3, end: 36.1 },
        { word: "ideas", start: 36.1, end: 36.8 },
        { word: "in", start: 36.8, end: 37.1 },
        { word: "your", start: 37.1, end: 37.4 },
        { word: "vault.", start: 37.4, end: 38.0 }
      ]
    }
  ]
};

export const DEMO_BOOKS: Book[] = [
  {
    id: 'demo-epub-1',
    title: 'The Metamorphosis',
    author: 'Franz Kafka',
    format: 'epub',
    addedAt: Date.now() - 86400000 * 3,
    lastReadAt: Date.now() - 3600000,
    progress: 0.28,
    tags: ['fiction', 'existentialism', 'classics'],
    coverUrl: 'https://covers.openlibrary.org/b/id/10523364-L.jpg',
    publishYear: 1915,
    publisher: 'Kurt Wolff Verlag',
    description: 'One morning, when Gregor Samsa woke from troubled dreams, he found himself transformed in his bed into a horrible vermin.'
  },
  {
    id: 'demo-audiobook',
    title: 'Deep Work & Cognitive Flow',
    author: 'Cal Newport & Team',
    format: 'audio',
    addedAt: Date.now() - 86400000 * 2,
    lastReadAt: Date.now() - 7200000,
    progress: 0.15,
    currentAudioTime: 14.5,
    totalAudioDuration: 180,
    playbackSpeed: 1.0,
    tags: ['productivity', 'psychology', 'deep-work'],
    coverUrl: 'https://covers.openlibrary.org/b/id/8315053-L.jpg',
    publishYear: 2016,
    publisher: 'Grand Central Publishing',
    description: 'Rules for focused success in a distracted world, with complete interactive timestamped transcripts and quote links.',
    hasTranscript: true,
    chapters: [
      { id: 'ch-1', title: '1. The Deep Work Hypothesis', startTime: 0, endTime: 60 },
      { id: 'ch-2', title: '2. Rituals and Routines', startTime: 60, endTime: 120 },
      { id: 'ch-3', title: '3. Digital Minimalism in Practice', startTime: 120, endTime: 180 }
    ]
  },
  {
    id: 'demo-pdf-1',
    title: 'Principles of Systems Thinking',
    author: 'Donella Meadows',
    format: 'pdf',
    addedAt: Date.now() - 86400000 * 5,
    lastReadAt: Date.now() - 14400000,
    progress: 0.42,
    currentPage: 8,
    totalPages: 48,
    tags: ['systems', 'complexity', 'mental-models'],
    coverUrl: 'https://covers.openlibrary.org/b/id/8231856-L.jpg',
    publishYear: 2008,
    publisher: 'Chelsea Green Publishing',
    description: 'A primer on feedback loops, stocks and flows, and leverage points in complex systems.'
  },
  {
    id: 'demo-comic-1',
    title: 'Cyberpunk Chronicles: Neon Rain (Ep 1)',
    author: 'A. Torres & Studio',
    format: 'cbz',
    addedAt: Date.now() - 86400000 * 2,
    lastReadAt: Date.now() - 1800000,
    progress: 0.60,
    currentPage: 12,
    totalPages: 24,
    tags: ['manga', 'cyberpunk', 'sci-fi', 'graphic-novel'],
    coverUrl: 'https://covers.openlibrary.org/b/id/11153244-L.jpg',
    publishYear: 2024,
    seriesId: 'series-cyberpunk-chronicles',
    seriesTitle: 'Cyberpunk Chronicles',
    episodeNumber: 1,
    totalEpisodes: 2,
    nextEpisodeId: 'demo-comic-2',
    description: 'In the high-density megacity of Neo-Kyoto, a memory broker encounters an unencrypted black-box consciousness.'
  },
  {
    id: 'demo-comic-2',
    title: 'Cyberpunk Chronicles: Ghost Signal (Ep 2)',
    author: 'A. Torres & Studio',
    format: 'cbz',
    addedAt: Date.now() - 86400000,
    lastReadAt: Date.now() - 600000,
    progress: 0.10,
    currentPage: 3,
    totalPages: 28,
    tags: ['manga', 'cyberpunk', 'sci-fi', 'graphic-novel'],
    coverUrl: 'https://covers.openlibrary.org/b/id/12547191-L.jpg',
    publishYear: 2024,
    seriesId: 'series-cyberpunk-chronicles',
    seriesTitle: 'Cyberpunk Chronicles',
    episodeNumber: 2,
    totalEpisodes: 2,
    prevEpisodeId: 'demo-comic-1',
    description: 'Pursued across Sector 9, the fractured AI core begins broadcasting decentralized beacon frequencies.'
  },
  {
    id: 'demo-md-1',
    title: 'Atomic Habits & Feedback Loops',
    author: 'James Clear',
    format: 'markdown',
    addedAt: Date.now() - 86400000 * 7,
    lastReadAt: Date.now() - 86400000,
    progress: 0.85,
    tags: ['habits', 'self-improvement', 'psychology'],
    coverUrl: 'https://covers.openlibrary.org/b/id/12885611-L.jpg',
    publishYear: 2018,
    publisher: 'Avery / Penguin Random House',
    description: 'Tiny Changes, Remarkable Results: An easy & proven way to build good habits & break bad ones.'
  }
];

export const DEMO_NOTES: VaultNote[] = [
  {
    id: 'Atomic Habits.md',
    title: 'Atomic Habits',
    path: 'Atomic Habits.md',
    content: `# Atomic Habits

> [!NOTE] Core Thesis
> You do not rise to the level of your goals. You fall to the level of your systems.

## Key Insights
- Habits are the compound interest of self-improvement.
- Focus on who you wish to become through [[Identity-Based Habits]].
- Every habit loop operates across four stages: Cue, Craving, Response, and Reward. See [[Habit Loops]].
- Connects directly to systems leverage points as discussed in [[Systems Thinking]].

### Quotes from Literature
> "Small changes often appear to make no difference until you cross a critical threshold."
— [[Atomic Habits & Feedback Loops#page=14]]

Tags: #habits #systems #psychology
`,
    tags: ['habits', 'systems', 'psychology'],
    links: ['Identity-Based Habits', 'Habit Loops', 'Systems Thinking', 'Atomic Habits & Feedback Loops'],
    backlinks: ['Identity-Based Habits.md', 'Reading List 2026.md'],
    createdAt: Date.now() - 86400000 * 6,
    updatedAt: Date.now() - 86400000
  },
  {
    id: 'Identity-Based Habits.md',
    title: 'Identity-Based Habits',
    path: 'Identity-Based Habits.md',
    content: `# Identity-Based Habits

The most effective way to change your habits is not to focus on what you want to achieve, but on who you wish to become.

- Outcome-based habits: Focus on the result.
- Process-based habits: Focus on what you do.
- **Identity-based habits**: Focus on who you are.

Related concepts:
- [[Atomic Habits]]
- [[Deep Work]]
- [[Feedback Loops]]

#identity #habits #mindset
`,
    tags: ['identity', 'habits', 'mindset'],
    links: ['Atomic Habits', 'Deep Work', 'Feedback Loops'],
    backlinks: ['Atomic Habits.md'],
    createdAt: Date.now() - 86400000 * 5,
    updatedAt: Date.now() - 86400000 * 2
  },
  {
    id: 'Deep Work.md',
    title: 'Deep Work',
    path: 'Deep Work.md',
    content: `# Deep Work & Cognitive Flow

> [!QUOTE] Cal Newport
> "To produce at your peak level you need to work for extended periods with full concentration on a single task free from distraction."
— [[Deep Work & Cognitive Flow#t=00:05]]

## Core Pillars
1. High-Value Creation requires cognitive endurance.
2. Eliminate attention residue from shallow multitasking.
3. Cultivate deep focus through rituals: see [[Focus Regimes]].
4. Synthesize reading notes in the [[Knowledge Graph]].

Connected to:
- [[Atomic Habits]]
- [[Systems Thinking]]
- [[Focus Regimes]]

#deep-work #productivity #focus
`,
    tags: ['deep-work', 'productivity', 'focus'],
    links: ['Deep Work & Cognitive Flow', 'Focus Regimes', 'Knowledge Graph', 'Atomic Habits', 'Systems Thinking'],
    backlinks: ['Identity-Based Habits.md'],
    createdAt: Date.now() - 86400000 * 4,
    updatedAt: Date.now() - 3600000
  },
  {
    id: 'Systems Thinking.md',
    title: 'Systems Thinking',
    path: 'Systems Thinking.md',
    content: `# Systems Thinking

> [!TIP] Leverage Points
> Places in the system where a small shift in one thing can produce big changes in everything.

## Concepts
- Stocks and Flows
- Balancing and Reinforcing [[Feedback Loops]]
- Delays and system friction

Connected to:
- [[Atomic Habits]]
- [[Principles of Systems Thinking]]

#systems #mental-models
`,
    tags: ['systems', 'mental-models'],
    links: ['Feedback Loops', 'Atomic Habits', 'Principles of Systems Thinking'],
    backlinks: ['Atomic Habits.md', 'Deep Work.md'],
    createdAt: Date.now() - 86400000 * 3,
    updatedAt: Date.now() - 86400000
  },
  {
    id: 'Reading List 2026.md',
    title: 'Reading List 2026',
    path: 'Reading List 2026.md',
    content: `# Reading List 2026

Active books in Obsidian Reader:
- [x] [[The Metamorphosis]] by Franz Kafka #fiction
- [ ] [[Deep Work & Cognitive Flow]] #deep-work
- [ ] [[Principles of Systems Thinking]] #systems
- [ ] [[Cyberpunk Chronicles: Neon Rain]] #graphic-novel

#reading-goals #dashboard
`,
    tags: ['reading-goals', 'dashboard', 'fiction', 'deep-work', 'systems', 'graphic-novel'],
    links: ['The Metamorphosis', 'Deep Work & Cognitive Flow', 'Principles of Systems Thinking', 'Cyberpunk Chronicles: Neon Rain'],
    backlinks: [],
    createdAt: Date.now() - 86400000 * 2,
    updatedAt: Date.now() - 7200000
  }
];

export function getDemoEpubKafka(): ParsedEpub {
  return {
    title: 'The Metamorphosis',
    author: 'Franz Kafka',
    coverBlobUrl: 'https://covers.openlibrary.org/b/id/10523364-L.jpg',
    chapters: [
      {
        id: 'ch-1',
        title: 'I. The Transformation',
        href: 'chapter1.xhtml',
        order: 0,
        htmlContent: `
          <p>One morning, when Gregor Samsa woke from troubled dreams, he found himself transformed in his bed into a horrible vermin. He lay on his armour-like back, and if he lifted his head a little he could see his brown belly, slightly domed and divided by arches into stiff sections. The bedding was hardly able to cover it and seemed ready to slide off any moment. His many legs, pitifully thin compared with the size of the rest of him, waved about helplessly as he looked.</p>
          <p>"What's happened to me?" he thought. It wasn't a dream. His room, a proper human room although a little too small, lay peacefully between its four familiar walls. A collection of textile samples lay spread out on the table—Samsa was a travelling salesman—and above it there hung a picture that he had recently cut out of an illustrated magazine and housed in a nice, gilded frame. It showed a lady fitted out with a fur hat and fur boa who sat upright, raising a heavy fur muff that covered the whole of her lower arm towards the viewer.</p>
          <p>Gregor then turned to look out the window at the dull weather. Drops of rain could be heard hitting the pane, which made him feel quite sad. "How about if I sleep a little bit longer and forget all this nonsense", he thought, but that was something he was unable to do because he was used to sleeping on his right, and in his present state he couldn't get into that position.</p>
          <p>"Oh, God", he thought, "what a strenuous career it is that I've chosen! Travelling day in and day out. Doing business like this takes much more effort than doing your own business at home, and on top of that there's the curse of travelling, worries about making train connections, bad and irregular food, contact with different people all the time so that you can never get to know anyone or become friendly with them. It can all go to Hell!"</p>
          <p>He felt a slight itch up on his belly; pushed himself slowly up on his back towards the head of the bed so that he could lift his head better; found where the itch was, and saw that it was covered with lots of little white spots which he didn't know what to make of; and when he tried to feel the place with one of his legs he drew it quickly back because as soon as he touched it he was overcome by a cold chill.</p>
        `
      },
      {
        id: 'ch-2',
        title: 'II. Life in the Room',
        href: 'chapter2.xhtml',
        order: 1,
        htmlContent: `
          <p>It was not until dusk that Gregor awoke out of a deep sleep, more like a swoon than a rest. He was aroused by the sound of stealthy footsteps, and he saw that the gas was burning. The door was opened a little and quickly shut again. Gregor felt curious to see who it could be, but he found he could hardly turn his head to look.</p>
          <p>By the door there had been placed a bowl of fresh milk in which floated little slivers of white bread. He could almost have laughed with joy, as he had been even hungrier than he was in the morning, and immediately dipped his head into the milk, almost up over his eyes. But he soon drew it back again in disappointment; not only did the pain in his tender left side make it difficult to eat the bread, he could only eat as his whole body joined in; nor did he like the milk at all, even though it had always been his favourite drink and that was surely why his sister had put it there.</p>
          <p>His sister noticed right away, to her surprise, that the bowl was still full, with only a little milk spilt around it. She picked it up immediately, not with her bare hands but with a rag, and carried it out. Gregor was extremely curious to see what she would bring in its place, and thought of all sorts of possibilities. He never could have guessed what she actually did in her goodness.</p>
        `
      },
      {
        id: 'ch-3',
        title: 'III. The Final Departure',
        href: 'chapter3.xhtml',
        order: 2,
        htmlContent: `
          <p>Gregor's serious injury, from which he suffered for over a month—the apple remained embedded in his flesh as a visible memento, no one daring to remove it—seemed to have reminded even his father that Gregor was a member of the family, despite his present pathetic and disgusting shape, and that he ought not to be treated as an enemy.</p>
          <p>In the evenings, the living room door was opened wide so that Gregor, lying in the darkness of his room and invisible from the living room, could see the whole family sitting at the table under the lamp, and listen to their conversation with their general permission, as it were, quite differently from before.</p>
          <p>Gregor's sister now worked as a salesgirl, and in the evenings she studied stenography and French, so that she might perhaps get a better position later on. The father, too, had taken up a post as a bank messenger, and took excessive pride in his uniform with its gold buttons.</p>
          <p>"My dear parents", said his sister, pounding on the table with her hand by way of emphasis, "things cannot go on like this. Maybe you don't realize it, but I do. I will not utter my brother's name in front of this monster, and will say only this: we must try to get rid of it. We've done everything that's humanly possible to take care of it and be patient; I don't think anyone can blame us in the least."</p>
        `
      }
    ],
    toc: [
      { title: 'I. The Transformation', href: 'chapter1.xhtml', chapterIndex: 0 },
      { title: 'II. Life in the Room', href: 'chapter2.xhtml', chapterIndex: 1 },
      { title: 'III. The Final Departure', href: 'chapter3.xhtml', chapterIndex: 2 }
    ]
  };
}
