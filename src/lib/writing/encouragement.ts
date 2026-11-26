import { HabitStats } from '@/types/habit';
import { WritingAnalysis, WritingEntry, WritingPillar, WritingProfile } from '@/types/writing';
import { WritingWipDraft } from '@/lib/storage/idb';
import { daysBetweenPlainDates, TemporalContext, TimeOfDayPhase } from '@/lib/modernWeb';

export interface DailyWriterSpark {
  tag: string;
  text: string;
}

export interface WelcomeBackNudge {
  badge: string;
  headline: string;
  body: string;
  ctaLabel: string;
  ctaAction: 'focus-editor' | 'warmup-50' | 'gentle-sprint';
}

export interface WritingMilestone {
  id: 'first-spark' | 'quarter' | 'halfway' | 'home-stretch' | 'goal-reached' | 'deep-flow';
  icon: string;
  label: string;
  message: string;
  toastText: string;
  tone: 'amber' | 'emerald' | 'purple';
}

export interface DraftCompletionPraise {
  headline: string;
  body: string;
  toastText: string;
}

// Compact [tag, text] tuples keep 21 daily writer sparks concise & readable
const SPARK_TUPLES: ReadonlyArray<readonly [string, string]> = [
  ['First Drafts', 'A rough paragraph is still real writing — you can shape gold out of clay, never out of a blank page.'],
  ['Small Steps', 'Five honest sentences written today carry more weight than a grand chapter waiting for a perfect weekend.'],
  ['Permission', 'Let your first draft be messy and alive. Your inner editor can grab a coffee while you explore.'],
  ['Flow', 'You do not need to feel inspired to begin — write the sentence you are curious about, and momentum will meet you halfway.'],
  ['Focus', 'You are not writing an entire book right now. You are only writing the next true sentence.'],
  ['Voice', 'Nobody else notices the world through your exact memories and questions. Write it the way only you would tell a friend.'],
  ['Rhythm', 'Showing up for ten calm minutes builds more creative trust than a marathon once a month.'],
  ['Courage', 'Every writer you admire once stared at a blinking cursor and typed one imperfect sentence anyway.'],
  ['Clarity', 'Writing is not just recording finished thoughts — it is the warmest way to discover what you think.'],
  ['Craft', 'If a phrase makes you pause or smile, follow that thread. Energy on the page is contagious.'],
  ['Growth', 'No draft is ever wasted. Even a detour sharpens your ear and brings the right phrasing closer.'],
  ['Detail', 'Stuck? Describe one sound, texture, or concrete detail from the scene — abstractions soften when grounded.'],
  ['Legacy', 'Your future self will be deeply grateful you took a few minutes today to capture what was on your mind.'],
  ['Kindness', 'Progress does not have to look dramatic. Quiet, steady pages gently turn into whole chapters.'],
  ['Trick', 'Lower the bar until stepping over it feels effortless — even 50 playful words count as a real writing day.'],
  ['Synthesis', 'Your highlights from Lunaris are conversation starters — answer back to an author you read recently.'],
  ['Patience', 'Draft now, polish later. First give the idea a heartbeat; then give it shine.'],
  ['Momentum', 'Every time you sit down and type a few lines, you cast a vote for the writer you are becoming.'],
  ['Presence', 'Take one slow breath, drop your shoulders, and write as though you have nothing to prove.'],
  ['Story', 'An unfinished draft is not a failure — it is a living bridge waiting for you whenever you return.'],
  ['Joy', 'Opening the page is already a win. Everything you type from here is sunlit bonus.'],
];

const PHASE_GREETINGS: Record<TimeOfDayPhase, string> = {
  morning: 'Good morning, writer',
  afternoon: 'Warm afternoon at the desk',
  evening: 'Gentle evening writing',
  'late-night': 'Quiet late-night pages',
};

const PILLAR_PRAISE: Record<WritingPillar, string> = {
  clarity: 'crisp, luminous clarity',
  cadence: 'musical sentence rhythm',
  voice: 'vivid, unmistakable voice',
  volume: 'generous creative momentum',
};

export function getDailyWriterSpark(todayIso: string, offset = 0): DailyWriterSpark {
  let hash = 0;
  for (let i = 0; i < todayIso.length; i += 1) hash = (hash * 31 + todayIso.charCodeAt(i)) >>> 0;
  const len = SPARK_TUPLES.length;
  const [tag, text] = SPARK_TUPLES[(((hash % len) + offset) % len + len) % len];
  return { tag, text };
}

const quickWords = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

export function buildWelcomeBackNudge(p: {
  temporalCtx: TemporalContext;
  writingEntries: WritingEntry[];
  wipDrafts: WritingWipDraft[];
  habitStats: HabitStats;
  writingProfile: WritingProfile;
  currentDraftText: string;
  currentDraftTitle: string;
}): WelcomeBackNudge {
  const greet = PHASE_GREETINGS[p.temporalCtx.phase];
  const streakBadge = p.habitStats.currentStreak >= 2 ? `🔥 ${p.habitStats.currentStreak}-Day Streak` : null;
  const latestWip = p.wipDrafts[0];
  const wipWords = quickWords(p.currentDraftText) || (latestWip ? quickWords(latestWip.content) : 0);
  const wipTitle = (p.currentDraftTitle || latestWip?.title || '').trim();

  if (wipWords > 0) {
    const named = wipTitle ? `"${wipTitle}"` : 'your draft';
    return {
      badge: streakBadge || 'Draft Ready',
      headline: `${greet} — ${named} is right where you left it`,
      body: `You already have ${wipWords} ${wipWords === 1 ? 'word' : 'words'} on the page. Even adding two unhurried sentences keeps the thread alive.`,
      ctaLabel: 'Jump into Draft',
      ctaAction: 'focus-editor',
    };
  }

  const todayIso = p.temporalCtx.todayIso;
  const latest = [...p.writingEntries].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
  const todayFromEntries = todayIso
    ? p.writingEntries.filter((e) => e.dateKey === todayIso).reduce((n, e) => n + (e.analysis?.metrics?.wordCount || 0), 0)
    : 0;
  const todayWords = Math.max(p.habitStats.todayWordsWritten || 0, todayFromEntries);

  if (todayWords > 0 || (todayIso && latest?.dateKey === todayIso)) {
    return {
      badge: '☀️ Today Counts',
      headline: `${greet} — you already showed up today!`,
      body:
        todayWords > 0
          ? `You've already written ${todayWords.toLocaleString()} words today. Keep riding the wave if inspiration sparks, or jot a quick 50-word bonus note.`
          : 'You already put words on the page today — follow whatever curiosity tugs at you next, at your own pace.',
      ctaLabel: '50-Word Warm-Up',
      ctaAction: 'warmup-50',
    };
  }

  const daysAway = latest && todayIso && latest.dateKey ? daysBetweenPlainDates(latest.dateKey, todayIso) : 0;
  if (daysAway >= 1) {
    return {
      badge: daysAway > 6 ? 'Fresh Chapter' : streakBadge || 'Welcome Back',
      headline:
        daysAway === 1
          ? `${greet} — lovely to have you back at the desk`
          : daysAway <= 6
          ? `${greet} — glad you're back after ${daysAway} days`
          : `${greet} — Solis kept your sunlit desk warm`,
      body:
        daysAway === 1
          ? `Yesterday's momentum from "${latest.title}" is still warm. A relaxed 50-word warm-up wakes your voice right up.`
          : 'Quiet days away let ideas simmer. Zero catching up needed — start with a gentle 50-word warm-up and celebrate simply being here.',
      ctaLabel: '50-Word Warm-Up',
      ctaAction: 'warmup-50',
    };
  }

  if (streakBadge) {
    return {
      badge: streakBadge,
      headline: `${greet} — ${p.habitStats.currentStreak} days showing up for your craft`,
      body: `You're building real creative trust as a Lv.${p.writingProfile.level} ${p.writingProfile.rankTitle}. Ready to add another sunlit page today?`,
      ctaLabel: '5-Min Gentle Sprint',
      ctaAction: 'gentle-sprint',
    };
  }

  return {
    badge: 'Sunlit Desk',
    headline: `${greet} — ready whenever you are`,
    body: 'There is no wrong first sentence here. Try a low-pressure 50-word warm-up, a gentle 5-minute sprint, or let one honest thought land.',
    ctaLabel: '50-Word Warm-Up',
    ctaAction: 'warmup-50',
  };
}

export function evaluateWritingMilestone(
  wordCount: number,
  wordGoal: number,
  celebratedIds: Set<string>
): { milestone: WritingMilestone; newlyCrossedIds: string[] } | null {
  if (wordCount < 25) return null;
  const g = Math.max(50, wordGoal || 250);
  const q = Math.max(35, Math.round(g * 0.25));
  const half = Math.max(26, Math.round(g * 0.5));
  const stretch = Math.max(40, Math.round(g * 0.75));
  const deep = Math.max(g + 75, Math.round(g * 1.5));
  const left = Math.max(1, g - wordCount);

  const items: Array<{ at: number; ok: boolean; m: WritingMilestone }> = [
    { at: 25, ok: true, m: { id: 'first-spark', icon: '✨', label: 'First Spark · 25 words', message: 'The hardest part is starting — and you are already underway!', toastText: '✨ 25 words! You broke past the blank page — keep going at your own pace.', tone: 'amber' } },
    { at: q, ok: g >= 150 && q > 25 && q < half, m: { id: 'quarter', icon: '🌱', label: `Finding Flow · ${q}+ words`, message: 'A quarter of the way to your goal — your voice is warming up nicely.', toastText: `🌱 ${wordCount} words in — you're finding your rhythm!`, tone: 'amber' } },
    { at: half, ok: g >= 100 && half > 25 && half < g, m: { id: 'halfway', icon: '☀️', label: `Halfway There · ${Math.round((wordCount / g) * 100)}%`, message: `Halfway to your ${g}-word goal — steady, meaningful momentum.`, toastText: `☀️ Halfway to your ${g}-word goal! Your momentum is shining.`, tone: 'amber' } },
    { at: stretch, ok: g >= 100 && stretch > half && stretch < g, m: { id: 'home-stretch', icon: '🌤️', label: 'Home Stretch · 75%+', message: `Over three-quarters there — just ${left} words to cross the line!`, toastText: `🌤️ Home stretch! Only ${left} words left to hit ${g}.`, tone: 'purple' } },
    { at: g, ok: true, m: { id: 'goal-reached', icon: '🎉', label: `Goal Reached · ${g} words`, message: `You hit your ${g}-word goal! Take a moment to feel proud of showing up.`, toastText: `🎉 Goal reached (${wordCount}/${g} words)! Wonderful work showing up today.`, tone: 'emerald' } },
    { at: deep, ok: true, m: { id: 'deep-flow', icon: '🔥', label: `Deep Flow · ${wordCount} words`, message: 'Way past your goal and still flying — pure sunlit flow state!', toastText: `🔥 Deep flow bonus (${wordCount} words)! You're in the zone.`, tone: 'emerald' } },
  ];

  const newly = items.filter((i) => i.ok && wordCount >= i.at && !celebratedIds.has(i.m.id));
  if (!newly.length) return null;
  return { milestone: newly[newly.length - 1].m, newlyCrossedIds: newly.map((i) => i.m.id) };
}

export function buildLiveEncouragementWhisper(wordCount: number, wordGoal: number): string {
  const g = Math.max(50, wordGoal || 250);
  if (wordCount === 0) return 'One honest sentence is all it takes to begin.';
  if (wordCount < 25) return `You broke the blank page! ${25 - wordCount} more to your First Spark.`;
  if (wordCount >= g) return `Goal complete (${wordCount} words)! Keep flowing as long as it feels good, or save when ready.`;
  const left = Math.max(1, g - wordCount);
  if (wordCount < g * 0.5) return `Warm momentum — ${Math.max(1, Math.ceil(g * 0.5) - wordCount)} words until halfway.`;
  return wordCount < g * 0.75
    ? `Past halfway — keep following the thread (${left} words to goal).`
    : `Home stretch! Just ${left} more ${left === 1 ? 'word' : 'words'} to reach ${g}.`;
}

export function buildPauseReturnNudge(wordCount: number, draftTitle: string): string {
  const name = draftTitle.trim() ? `"${draftTitle.trim()}"` : 'your draft';
  return wordCount > 0
    ? `Welcome back to ${name} — ${wordCount} words already waiting. Re-read your last line and let the next thought follow.`
    : 'Welcome back to your sunlit page — take a breath and let one small thought land whenever you are ready.';
}

export function buildDraftCompletionPraise(p: {
  analysis: WritingAnalysis;
  wordCount: number;
  streak: number;
  leveledUp: boolean;
  newLevel: number;
  rankTitle: string;
  totalXp: number;
  badgeLabels: string[];
}): DraftCompletionPraise {
  const headline = p.leveledUp
    ? `Level Up to Lv.${p.newLevel} ${p.rankTitle}!`
    : p.analysis.overallScore >= 85
    ? 'Beautifully crafted — saved to your Vault!'
    : p.wordCount >= 250
    ? 'Strong, heartfelt session — saved to your Vault!'
    : 'You showed up and finished a draft!';
  const trait = PILLAR_PRAISE[p.analysis.strongestPillar] || 'steady craft';
  const streakNote = p.streak >= 2 ? ` Your ${p.streak}-day streak is glowing.` : ' Every saved page builds your writing habit.';
  const body = `You put ${p.wordCount.toLocaleString()} real words into the world today, shining brightest in ${trait}.${streakNote}`;
  const extras = [
    p.leveledUp ? `🎉 LEVEL UP → Lv.${p.newLevel} ${p.rankTitle}!` : '',
    p.badgeLabels.length ? `Unlocked: ${p.badgeLabels.join(', ')}.` : '',
  ].filter(Boolean).join(' ');
  return {
    headline,
    body,
    toastText: `☀️ ${headline} ${p.wordCount}w • ${p.analysis.overallScore}/100 (+${p.totalXp} XP).${extras ? ` ${extras}` : ''}`,
  };
}
