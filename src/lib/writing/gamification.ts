import { Book, BookHighlight } from '@/types/book';
import { VaultNote } from '@/types/vault';
import {
  OracleFormat,
  OracleMood,
  PillarMastery,
  StyleFingerprint,
  WritingAnalysis,
  WritingBadge,
  WritingEntry,
  WritingPillar,
  WritingProfile,
  WritingQuest,
} from '@/types/writing';
import {
  getLocalTodayIso,
  getTemporalContext,
  getUserTimeZone,
  TimeOfDayPhase,
} from '@/lib/modernWeb';

// =========================================================================
// RPG LEVEL & RANK PROGRESSION (Combined Overall Rank + 4 Pillar Masteries)
// =========================================================================

export const RANK_TITLES: Array<{ level: number; title: string; xpRequired: number; perk: string }> = [
  { level: 1, title: 'Novice Scribe', xpRequired: 0, perk: 'Core 3-Pillar Rater & Daily Quest Board' },
  { level: 2, title: 'Field Chronicler', xpRequired: 250, perk: 'Unlocked: Vault Synthesis Prompts' },
  { level: 3, title: 'Cadence Apprentice', xpRequired: 650, perk: 'Unlocked: Sentence Burstiness Lens' },
  { level: 4, title: 'Clarity Artisan', xpRequired: 1200, perk: 'Unlocked: Weekly Calibration Trials' },
  { level: 5, title: 'Vault Essayist', xpRequired: 2000, perk: 'Unlocked: Deep Crutch-Word Radar' },
  { level: 6, title: 'Prose Architect', xpRequired: 3100, perk: 'Unlocked: Literary Prescription Vault' },
  { level: 7, title: 'Master Rhetorician', xpRequired: 4500, perk: 'Unlocked: Masterwork Streak Multiplier' },
  { level: 8, title: 'Polymath Author', xpRequired: 6200, perk: 'Unlocked: Cross-Book Synthesis Mastery' },
  { level: 9, title: 'Atelier Fellow', xpRequired: 8500, perk: 'Unlocked: Editorial Distinction Aura' },
  { level: 10, title: 'Grand Laureate', xpRequired: 11500, perk: 'Master of Clarity, Cadence, Voice & Volume' },
];

export const WRITING_BADGES: WritingBadge[] = [
  {
    id: 'first-ink',
    title: 'First Ink',
    description: 'Rated and saved your first writing draft into the Obsidian Vault.',
    icon: '✒️',
  },
  {
    id: 'vault-weaver',
    title: 'Vault Weaver',
    description: 'Connected a draft to at least 2 books or notes using [[wikilinks]].',
    icon: '🕸️',
  },
  {
    id: 'provost-ear',
    title: 'Provost’s Ear',
    description: 'Achieved 88+ Cadence score with varied sentence burstiness.',
    icon: '🎼',
  },
  {
    id: 'windowpane',
    title: 'Orwell’s Windowpane',
    description: 'Achieved 88+ Clarity score with zero passive voice.',
    icon: '🪟',
  },
  {
    id: 'zinsser-blade',
    title: 'Zinsser’s Blade',
    description: 'Achieved 85+ Voice score with zero hedge qualifiers.',
    icon: '🗡️',
  },
  {
    id: 'weekly-ritual',
    title: 'Sunday Calibrator',
    description: 'Completed a 10-minute Weekly Assessment trial.',
    icon: '🗓️',
  },
  {
    id: 'quest-hunter',
    title: 'Quest Hunter',
    description: 'Completed 3 or more Daily Writing Quests.',
    icon: '🧭',
  },
  {
    id: 'thousand-words',
    title: 'Kiloword Chronicler',
    description: 'Logged over 1,000 lifetime words in Atelier Studio.',
    icon: '📚',
  },
];

function computePillarMastery(xp: number): PillarMastery {
  const safeXp = Math.max(0, Math.round(xp));
  let level = 1;
  let floor = 0;
  let next = 120;
  for (let l = 1; l <= 10; l++) {
    const threshold = Math.round(120 * Math.pow(l, 1.55) - 120);
    const nextThreshold = Math.round(120 * Math.pow(l + 1, 1.55) - 120);
    if (safeXp >= threshold) {
      level = l;
      floor = threshold;
      next = nextThreshold;
    }
  }
  const span = Math.max(1, next - floor);
  const progressPct = level >= 10 ? 100 : Math.min(100, Math.round(((safeXp - floor) / span) * 100));
  return { xp: safeXp, level, nextLevelXp: next, progressPct };
}

export function computeOverallRank(totalXp: number): {
  level: number;
  rankTitle: string;
  currentLevelFloorXp: number;
  nextLevelXp: number;
} {
  let current = RANK_TITLES[0];
  let next = RANK_TITLES[1];
  for (let i = 0; i < RANK_TITLES.length; i++) {
    if (totalXp >= RANK_TITLES[i].xpRequired) {
      current = RANK_TITLES[i];
      next = RANK_TITLES[i + 1] || {
        ...RANK_TITLES[i],
        xpRequired: RANK_TITLES[i].xpRequired + 3000,
      };
    }
  }
  return {
    level: current.level,
    rankTitle: current.title,
    currentLevelFloorXp: current.xpRequired,
    nextLevelXp: next.xpRequired,
  };
}

export function createEmptyWritingProfile(dateKey = ''): WritingProfile {
  return {
    totalXp: 0,
    level: 1,
    rankTitle: RANK_TITLES[0].title,
    currentLevelFloorXp: 0,
    nextLevelXp: RANK_TITLES[1].xpRequired,
    pillars: {
      clarity: computePillarMastery(0),
      cadence: computePillarMastery(0),
      voice: computePillarMastery(0),
      volume: computePillarMastery(0),
    },
    completedQuestIds: [],
    dailyQuestsDateKey: dateKey,
    unlockedBadgeIds: [],
    weeklyAssessmentsCompleted: 0,
    totalWordsWritten: 0,
    totalWritingMinutes: 0,
  };
}

export interface XpBreakdown {
  totalXp: number;
  baseWordsXp: number;
  qualityBonusXp: number;
  questBonusXp: number;
  weeklyBonusXp: number;
  streakBonusXp: number;
  wikilinkBonusXp: number;
  pillarXp: Record<WritingPillar, number>;
  newlyUnlockedBadges: WritingBadge[];
}

export function calculateDraftXp(params: {
  analysis: WritingAnalysis;
  quest?: WritingQuest | null;
  isWeeklyAssessment: boolean;
  currentStreak: number;
  wikilinkCount: number;
}): Omit<XpBreakdown, 'newlyUnlockedBadges'> {
  const { analysis, quest, isWeeklyAssessment, currentStreak, wikilinkCount } = params;
  const words = analysis.metrics.wordCount;

  // Word volume XP: ~1 XP per 3 words (capped at 160 per session to encourage quality)
  const baseWordsXp = Math.min(160, Math.max(15, Math.round(words / 3)));
  // Quality bonus scales with overall score
  const qualityBonusXp =
    analysis.overallScore >= 88 ? 85 : analysis.overallScore >= 78 ? 55 : analysis.overallScore >= 68 ? 30 : 15;
  const questBonusXp = quest && words >= quest.minWords ? quest.xpReward : 0;
  const weeklyBonusXp = isWeeklyAssessment && words >= 100 ? 200 : 0;
  const streakBonusXp = Math.min(60, currentStreak * 8);
  const wikilinkBonusXp = Math.min(45, wikilinkCount * 15);

  const totalXp = baseWordsXp + qualityBonusXp + questBonusXp + weeklyBonusXp + streakBonusXp + wikilinkBonusXp;

  // Pillar-specific mastery XP
  const pillarXp: Record<WritingPillar, number> = {
    clarity: Math.round(
      (analysis.pillars.clarity / 100) * 55 + (analysis.metrics.passiveCount === 0 ? 20 : 0) + (quest?.targetPillar === 'clarity' ? 40 : 0)
    ),
    cadence: Math.round(
      (analysis.pillars.cadence / 100) * 55 + (analysis.metrics.burstiness >= 7.5 ? 20 : 0) + (quest?.targetPillar === 'cadence' ? 40 : 0)
    ),
    voice: Math.round(
      (analysis.pillars.voice / 100) * 55 + (analysis.metrics.hedgeCount === 0 ? 20 : 0) + (quest?.targetPillar === 'voice' ? 40 : 0)
    ),
    volume: Math.round(baseWordsXp * 0.75 + (wikilinkCount > 0 ? 15 : 0)),
  };

  return {
    totalXp,
    baseWordsXp,
    qualityBonusXp,
    questBonusXp,
    weeklyBonusXp,
    streakBonusXp,
    wikilinkBonusXp,
    pillarXp,
  };
}

export function applyEntryToProfile(
  profile: WritingProfile,
  entry: WritingEntry,
  xpResult: Omit<XpBreakdown, 'newlyUnlockedBadges'>
): { updatedProfile: WritingProfile; newlyUnlockedBadges: WritingBadge[] } {
  const nextTotalXp = profile.totalXp + xpResult.totalXp;
  const rank = computeOverallRank(nextTotalXp);

  const nextPillars: Record<WritingPillar, PillarMastery> = {
    clarity: computePillarMastery(profile.pillars.clarity.xp + xpResult.pillarXp.clarity),
    cadence: computePillarMastery(profile.pillars.cadence.xp + xpResult.pillarXp.cadence),
    voice: computePillarMastery(profile.pillars.voice.xp + xpResult.pillarXp.voice),
    volume: computePillarMastery(profile.pillars.volume.xp + xpResult.pillarXp.volume),
  };

  const completedQuestIds = entry.questId
    ? Array.from(new Set([...profile.completedQuestIds, entry.questId]))
    : profile.completedQuestIds;

  const totalWordsWritten = profile.totalWordsWritten + entry.analysis.metrics.wordCount;
  const totalWritingMinutes = profile.totalWritingMinutes + Math.max(1, Math.round(entry.durationSec / 60));
  const weeklyAssessmentsCompleted = profile.weeklyAssessmentsCompleted + (entry.isWeeklyAssessment ? 1 : 0);

  const badgeSet = new Set(profile.unlockedBadgeIds);
  const newlyUnlockedBadges: WritingBadge[] = [];

  const grant = (id: string) => {
    if (!badgeSet.has(id)) {
      badgeSet.add(id);
      const b = WRITING_BADGES.find(item => item.id === id);
      if (b) newlyUnlockedBadges.push({ ...b, unlockedAt: Date.now() });
    }
  };

  grant('first-ink');
  if (entry.linkedEntities.length >= 2) grant('vault-weaver');
  if (entry.analysis.pillars.cadence >= 88 && entry.analysis.metrics.burstiness >= 7.5) grant('provost-ear');
  if (entry.analysis.pillars.clarity >= 88 && entry.analysis.metrics.passiveCount === 0) grant('windowpane');
  if (entry.analysis.pillars.voice >= 85 && entry.analysis.metrics.hedgeCount === 0) grant('zinsser-blade');
  if (entry.isWeeklyAssessment) grant('weekly-ritual');
  if (completedQuestIds.length >= 3) grant('quest-hunter');
  if (totalWordsWritten >= 1000) grant('thousand-words');

  const updatedProfile: WritingProfile = {
    ...profile,
    totalXp: nextTotalXp,
    level: rank.level,
    rankTitle: rank.rankTitle,
    currentLevelFloorXp: rank.currentLevelFloorXp,
    nextLevelXp: rank.nextLevelXp,
    pillars: nextPillars,
    completedQuestIds,
    unlockedBadgeIds: Array.from(badgeSet),
    weeklyAssessmentsCompleted,
    lastWeeklyAssessmentDate: entry.isWeeklyAssessment ? entry.dateKey : profile.lastWeeklyAssessmentDate,
    totalWordsWritten,
    totalWritingMinutes,
  };

  return { updatedProfile, newlyUnlockedBadges };
}

// =========================================================================
// HYBRID DAILY QUEST GENERATOR (Vault Synthesis + Weakest Pillar + Creative)
// =========================================================================

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const CREATIVE_REFLECTION_DECK: Array<{ title: string; prompt: string; pillar: WritingPillar; constraint: string }> = [
  {
    title: 'The Quiet Turning Point',
    prompt: 'Write about a small habit or observation from this week that quietly altered how you see a bigger problem.',
    pillar: 'cadence',
    constraint: 'Mix at least two 5-word sentences with one 22+ word sentence.',
  },
  {
    title: 'Letter to a Skeptical Friend',
    prompt: 'Defend one unconventional belief you hold in 150 words without using hedging words like "maybe", "actually", or "sort of".',
    pillar: 'voice',
    constraint: 'Zero hedge words; open with your boldest claim.',
  },
  {
    title: 'Sensory Field Report',
    prompt: 'Describe the room or landscape around you right now through three concrete sensory details—sound, light, and texture—before connecting it to a theme you are studying.',
    pillar: 'voice',
    constraint: 'Anchor every paragraph in a physical image.',
  },
  {
    title: 'Explain Like a Craftsperson',
    prompt: 'Take a subtle idea from your work or reading and explain its core mechanism in plain, active English so a teenager immediately gets it.',
    pillar: 'clarity',
    constraint: 'Zero passive voice constructions.',
  },
  {
    title: 'The Counter-Argument Crucible',
    prompt: 'Steelman the strongest objection to an idea you admire, then explain where the tension still holds.',
    pillar: 'clarity',
    constraint: 'Average sentence length under 18 words.',
  },
];

export function generateDailyQuests(params: {
  books: Book[];
  notes: VaultNote[];
  highlights: BookHighlight[];
  fingerprint: StyleFingerprint;
  completedQuestIds: string[];
  dateKey?: string;
}): WritingQuest[] {
  const { books, notes, highlights, fingerprint, completedQuestIds } = params;
  const dateKey = params.dateKey || new Date().toISOString().split('T')[0];
  const seed = hashString(dateKey);

  // QUEST 1: VAULT & HIGHLIGHT SYNTHESIS (Dynamic from user's Obsidian library!)
  let vaultQuest: WritingQuest;
  const nonEmptyNotes = notes.filter(n => n.content && n.content.trim().length > 40);

  if (highlights.length > 0) {
    const hl = highlights[seed % highlights.length];
    const book = books.find(b => b.id === hl.bookId);
    const bookTitle = book?.title || 'your library';
    const snippet = hl.text.length > 140 ? `${hl.text.slice(0, 137)}...` : hl.text;
    vaultQuest = {
      id: `quest-vault-${dateKey}`,
      title: `Synthesize Highlight from ${bookTitle}`,
      category: 'vault-synthesis',
      targetPillar: 'volume',
      prompt: `Respond to your saved highlight from [[${bookTitle}]]: "${snippet}". Do you agree, or where does this principle break down in practice? Link at least one related [[Note]] in your vault.`,
      xpReward: 120,
      minWords: 120,
      sourceBookTitle: bookTitle,
      sourceHighlight: snippet,
      wikilinks: [bookTitle],
      completed: completedQuestIds.includes(`quest-vault-${dateKey}`),
      constraintLabel: `Include [[${bookTitle}]] + 120 words`,
    };
  } else if (books.length >= 2 || nonEmptyNotes.length >= 2) {
    const itemA = nonEmptyNotes.length > 0 ? nonEmptyNotes[seed % nonEmptyNotes.length].title : books[0].title;
    const itemB =
      nonEmptyNotes.length >= 2
        ? nonEmptyNotes[(seed + 1) % nonEmptyNotes.length].title
        : books.length >= 2
        ? books[(seed + 1) % books.length].title
        : books[0]?.title || 'Knowledge Graph';
    vaultQuest = {
      id: `quest-vault-${dateKey}`,
      title: `Bridge [[${itemA}]] & [[${itemB}]]`,
      category: 'vault-synthesis',
      targetPillar: 'volume',
      prompt: `Your Obsidian Knowledge Graph loves unexpected bridges. Write a short synthesis note linking [[${itemA}]] and [[${itemB}]]: what shared tension, metaphor, or mental model connects them?`,
      xpReward: 125,
      minWords: 120,
      sourceNoteTitle: itemA,
      wikilinks: [itemA, itemB].filter((v, i, a) => a.indexOf(v) === i),
      completed: completedQuestIds.includes(`quest-vault-${dateKey}`),
      constraintLabel: `Link [[${itemA}]] & [[${itemB}]]`,
    };
  } else if (books.length === 1 || nonEmptyNotes.length === 1) {
    const title = books[0]?.title || nonEmptyNotes[0]?.title || 'First Concept';
    vaultQuest = {
      id: `quest-vault-${dateKey}`,
      title: `Literature Reflection on [[${title}]]`,
      category: 'vault-synthesis',
      targetPillar: 'volume',
      prompt: `Distill the sharpest insight you've taken away from [[${title}]] in your own voice. Avoid summarizing the whole plot—focus on one concrete mental model and why it matters.`,
      xpReward: 115,
      minWords: 110,
      sourceBookTitle: books[0]?.title,
      sourceNoteTitle: nonEmptyNotes[0]?.title,
      wikilinks: [title],
      completed: completedQuestIds.includes(`quest-vault-${dateKey}`),
      constraintLabel: `Reference [[${title}]] + 110 words`,
    };
  } else {
    vaultQuest = {
      id: `quest-vault-${dateKey}`,
      title: 'Seed Your First Evergreen Concept',
      category: 'vault-synthesis',
      targetPillar: 'volume',
      prompt: 'Your vault is a clean slate—start your Knowledge Graph by writing a 120-word evergreen note on a principle you live by. Add two [[wikilinks]] to future ideas you want to explore.',
      xpReward: 110,
      minWords: 100,
      wikilinks: ['Mental Models', 'Craft'],
      completed: completedQuestIds.includes(`quest-vault-${dateKey}`),
      constraintLabel: 'Add 2 [[wikilinks]] + 100 words',
    };
  }

  // QUEST 2: TARGETED CRAFT DRILL FOR WEAKEST PILLAR
  const weakest = fingerprint.growthAreas[0] || 'cadence';
  const crutchWord = fingerprint.crutchWords[0]?.word || 'actually';
  const drillMap: Record<'clarity' | 'cadence' | 'voice', Omit<WritingQuest, 'id' | 'completed'>> = {
    cadence: {
      title: 'Cadence Drill: The 5-Word Contrast',
      category: 'craft-drill',
      targetPillar: 'cadence',
      prompt:
        'Write a crisp mini-essay about a skill worth learning slowly. Alternate long, flowing explanations (20+ words) with sudden, punchy 3–6 word sentences to push your Burstiness SD above 7.5.',
      xpReward: 100,
      minWords: 100,
      wikilinks: ['Writing Craft'],
      constraintLabel: 'Target Burstiness SD ≥ 7.5',
    },
    clarity: {
      title: 'Clarity Drill: Active Verb Engine',
      category: 'craft-drill',
      targetPillar: 'clarity',
      prompt:
        'Describe how a complex system or habit fails when neglected. Keep every single sentence in active voice and break any sentence longer than 24 words into two crisp blades.',
      xpReward: 100,
      minWords: 100,
      wikilinks: ['Clarity'],
      constraintLabel: '0 Passive Voice • Avg ≤ 18w',
    },
    voice: {
      title: `Voice Drill: Banish "${crutchWord}" & Hedges`,
      category: 'craft-drill',
      targetPillar: 'voice',
      prompt: `Write a decisive opinion piece on modern focus or reading. Eliminate all hedge qualifiers ("very", "quite", "really", "basically") and keep "${crutchWord}" out of the draft completely.`,
      xpReward: 100,
      minWords: 100,
      wikilinks: ['Voice & Style'],
      constraintLabel: `0 Hedges • 0 uses of "${crutchWord}"`,
    },
  };

  const craftQuestId = `quest-craft-${weakest}-${dateKey}`;
  const craftQuest: WritingQuest = {
    id: craftQuestId,
    ...drillMap[weakest],
    completed: completedQuestIds.includes(craftQuestId),
  };

  // QUEST 3: TIME & DAY-AWARE CREATIVE / REFLECTION PROMPT
  const tCtx = getTemporalContext();
  const timeOfDayQuestMap: Record<TimeOfDayPhase, { title: string; prompt: string; pillar: WritingPillar; constraint: string }> = {
    morning: {
      title: `${tCtx.weekdayName} Morning Clarity Page`,
      prompt: `It is ${tCtx.formattedTime} on ${tCtx.weekdayName} morning. Before the day fragments your attention, write 120 words defining the single hardest question or idea you want to resolve today.`,
      pillar: 'clarity',
      constraint: 'Zero passive voice • Avg ≤ 18w',
    },
    afternoon: {
      title: `${tCtx.weekdayName} Midday Synthesis`,
      prompt: `At ${tCtx.formattedTime}, step back from the noise of ${tCtx.weekdayName}. Contrast one quick tactical lesson from today with a durable principle you want to remember next year.`,
      pillar: 'cadence',
      constraint: 'Include 2 short punchy sentences (≤ 7w)',
    },
    evening: {
      title: `${tCtx.weekdayName} Evening Field Notes`,
      prompt: `As ${tCtx.weekdayName} winds down (${tCtx.formattedTime}), capture one subtle detail—a line you read, a conversation, or a sensory image—that would vanish if you didn't write it down tonight.`,
      pillar: 'voice',
      constraint: 'Zero hedge qualifiers ("very", "quite", "really")',
    },
    'late-night': {
      title: `Midnight Nocturne (${tCtx.weekdayName})`,
      prompt: `In the quiet late-night hours (${tCtx.formattedTime}), write a lean, honest 120-word reflection on a belief you rarely say out loud. Let short sentences breathe.`,
      pillar: 'cadence',
      constraint: 'Target Burstiness SD ≥ 7.5',
    },
  };

  // Alternate between time-of-day prompt and curated deck depending on weekend/day
  const useTimeOfDayPrompt = tCtx.isWeekend || seed % 2 === 0;
  const creativeItem = useTimeOfDayPrompt
    ? timeOfDayQuestMap[tCtx.phase]
    : CREATIVE_REFLECTION_DECK[seed % CREATIVE_REFLECTION_DECK.length];
  const creativeQuestId = `quest-creative-${dateKey}`;
  const creativeQuest: WritingQuest = {
    id: creativeQuestId,
    title: creativeItem.title,
    category: 'creative-reflection',
    targetPillar: creativeItem.pillar,
    prompt: creativeItem.prompt,
    xpReward: 95,
    minWords: 100,
    wikilinks: ['Daily Reflection', tCtx.monthName],
    completed: completedQuestIds.includes(creativeQuestId),
    constraintLabel: creativeItem.constraint,
  };

  return [vaultQuest, craftQuest, creativeQuest];
}

// =========================================================================
// INTERACTIVE "ASK ME / SUGGEST TOPIC" ORACLE (2-Click Mood + Format)
// =========================================================================

export function generateOraclePrompt(params: {
  mood: OracleMood;
  format: OracleFormat;
  books: Book[];
  notes: VaultNote[];
  highlights: BookHighlight[];
  rerollIndex: number;
}): {
  title: string;
  prompt: string;
  starterText: string;
  suggestedLinks: string[];
  targetPillar: WritingPillar;
} {
  const { mood, format, books, notes, highlights, rerollIndex } = params;

  // Pick a random vault anchor if available
  const vaultEntities = [
    ...books.map(b => b.title),
    ...notes.map(n => n.title),
  ];
  const anchorA = vaultEntities.length > 0 ? vaultEntities[rerollIndex % vaultEntities.length] : null;
  const anchorB =
    vaultEntities.length > 1 ? vaultEntities[(rerollIndex + 1) % vaultEntities.length] : null;
  const hl = highlights.length > 0 ? highlights[rerollIndex % highlights.length] : null;

  if (format === 'vault-synthesis' && anchorA) {
    const targetRef = anchorB ? `[[${anchorA}]] and [[${anchorB}]]` : `[[${anchorA}]]`;
    const quoteHint = hl ? `\n\n> "${hl.text}"\n` : '';
    const moodPrompts: Record<OracleMood, { title: string; prompt: string; starter: string; pillar: WritingPillar }> = {
      analytical: {
        title: `Structural Breakdown: ${anchorA}`,
        prompt: `Dissect the core premise of ${targetRef}. What is the strongest assumption holding it together, and what happens if you invert it?`,
        starter: `When examining ${targetRef}, one structural principle stands out above the rest.${quoteHint}\nThe real mechanism works like this: `,
        pillar: 'clarity',
      },
      reflective: {
        title: `Personal Resonance in ${anchorA}`,
        prompt: `How does an idea from ${targetRef} mirror an experience you've lived through recently? Contrast what the text says with what lived experience taught you.`,
        starter: `Reading ${targetRef} brought back a quiet realization.${quoteHint}\nFor a long time I assumed `,
        pillar: 'cadence',
      },
      creative: {
        title: `A Parable Inspired by ${anchorA}`,
        prompt: `Turn the central lesson of ${targetRef} into a vivid 150-word vignette or metaphor without naming the concept until the final sentence.`,
        starter: `Before anyone named the principle in ${targetRef}, it looked like a small everyday scene: `,
        pillar: 'voice',
      },
      persuasive: {
        title: `Why ${anchorA} Matters Now`,
        prompt: `Write a razor-sharp argument persuading a skeptical colleague why the key thesis of ${targetRef} is urgent today. Zero hedge words allowed.`,
        starter: `Most people overlook the central lesson of ${targetRef}. That mistake is expensive.\n\nHere is why: `,
        pillar: 'voice',
      },
    };
    const picked = moodPrompts[mood];
    return {
      title: picked.title,
      prompt: picked.prompt,
      starterText: picked.starter,
      suggestedLinks: [anchorA, ...(anchorB ? [anchorB] : [])],
      targetPillar: picked.pillar,
    };
  }

  const matrix: Record<OracleMood, Record<OracleFormat, Array<{ title: string; prompt: string; starter: string; pillar: WritingPillar }>>> = {
    analytical: {
      'micro-essay': [
        {
          title: 'The Hidden Bottleneck',
          prompt: 'Identify one invisible bottleneck in how people learn or build software, and show why fixing the symptom misses the root cause.',
          starter: 'Most teams optimize the easiest metric to measure, not the constraint that governs the system. ',
          pillar: 'clarity',
        },
        {
          title: 'The Second-Order Cost',
          prompt: 'Pick a popular productivity shortcut and trace its unexpected second-order consequence six months later.',
          starter: 'Every shortcut collects interest eventually. ',
          pillar: 'clarity',
        },
      ],
      'vault-synthesis': [
        {
          title: 'Mental Model Comparison',
          prompt: 'Compare two mental models you rely on for decisions. Where do they reinforce each other, and where do they collide?',
          starter: 'Good thinking requires knowing which map fits the terrain. ',
          pillar: 'clarity',
        },
      ],
      'story-scene': [
        {
          title: 'The Diagnostic Moment',
          prompt: 'Write a short scene where an expert spots a tiny clue everyone else walked right past.',
          starter: 'The room blamed the machine. Only one person checked the log line at the bottom. ',
          pillar: 'cadence',
        },
      ],
      letter: [
        {
          title: 'Memo to Future Me',
          prompt: 'Write a crisp engineering or craft memo to yourself one year from now warning against a subtle trap you recently escaped.',
          starter: 'Future me: before you rush into the next major project, remember one rule. ',
          pillar: 'clarity',
        },
      ],
    },
    reflective: {
      'micro-essay': [
        {
          title: 'What Changed My Mind',
          prompt: 'Recall an opinion you held fiercely three years ago that now feels naive. Trace the exact friction that changed your view.',
          starter: 'Three years ago, I would have argued the exact opposite without hesitation. ',
          pillar: 'cadence',
        },
        {
          title: 'The Value of Slow Friction',
          prompt: 'Write about a slow, slightly uncomfortable ritual—reading paper books, walking without headphones, writing by hand—that restores depth.',
          starter: 'Convenience removes friction, yet friction is often where memory takes root. ',
          pillar: 'cadence',
        },
      ],
      'vault-synthesis': [
        {
          title: 'Idea That Refused to Leave',
          prompt: 'Write about a quote or idea from a book that stayed in your mind weeks after you closed the cover.',
          starter: 'Some paragraphs fade by morning; others quietly rearrange the furniture in your head. ',
          pillar: 'cadence',
        },
      ],
      'story-scene': [
        {
          title: 'The Hour Before Noise',
          prompt: 'Capture a quiet 15-minute window of your day using concrete light, sound, and pacing contrasts.',
          starter: 'Before the first notification lit up the desk, the room held a rare stillness. ',
          pillar: 'voice',
        },
      ],
      letter: [
        {
          title: 'Letter to a Younger Craftsperson',
          prompt: 'Write a warm, unsentimental letter offering one honest truth about mastery that takes years to learn.',
          starter: 'You will be tempted to mistake speed for progress. Resist it. ',
          pillar: 'cadence',
        },
      ],
    },
    creative: {
      'micro-essay': [
        {
          title: 'An Unlikely Metaphor',
          prompt: 'Explain how a personal knowledge vault works using the metaphor of a botanical garden, an orchestra, or an old watchmaker’s bench.',
          starter: 'A good notebook behaves less like a warehouse and more like a greenhouse. ',
          pillar: 'voice',
        },
      ],
      'vault-synthesis': [
        {
          title: 'Two Authors in a Café',
          prompt: 'Imagine two authors or thinkers you admire debating a single question over coffee. Write their exchange in brisk, contrasting voices.',
          starter: 'They disagreed before the cups even cooled. ',
          pillar: 'cadence',
        },
      ],
      'story-scene': [
        {
          title: 'The Object Left Behind',
          prompt: 'Build a 150-word scene around an ordinary object found in an unexpected place—a library bookmark, an old brass key, a margin note.',
          starter: 'Tucked inside page 114 was a penciled warning dated twenty years earlier. ',
          pillar: 'voice',
        },
        {
          title: 'Sudden Weather Shift',
          prompt: 'Describe a sudden storm rolling over a familiar street, accelerating sentence length as the wind builds and snapping short when lightning hits.',
          starter: 'The sky bruised purple over the rooftops. ',
          pillar: 'cadence',
        },
      ],
      letter: [
        {
          title: 'Postcard from an Imaginary City',
          prompt: 'Write a vivid postcard from a fictional city built entirely around readers, archivists, and night owls.',
          starter: 'Wish you could hear the lanterns humming along the bookbinders’ canal tonight. ',
          pillar: 'voice',
        },
      ],
    },
    persuasive: {
      'micro-essay': [
        {
          title: 'Stop Skimming Everything',
          prompt: 'Make an uncompromising case for reading fewer things more deeply instead of consuming endless summaries.',
          starter: 'Summaries give you the skeleton of an idea while throwing away the muscle that makes it move. ',
          pillar: 'voice',
        },
        {
          title: 'Write to Think, Not Just to Publish',
          prompt: 'Argue why private daily writing sharpens judgment even if nobody else ever reads the draft.',
          starter: 'Fuzzy thoughts feel brilliant until you try to pin them to a page. ',
          pillar: 'clarity',
        },
      ],
      'vault-synthesis': [
        {
          title: 'Defend an Underrated Idea',
          prompt: 'Pick an idea from your reading that feels unfashionable right now and mount a sharp, evidence-backed defense.',
          starter: 'Fashionable advice ages fast; durable craft usually looks boring at first glance. ',
          pillar: 'voice',
        },
      ],
      'story-scene': [
        {
          title: 'The Two-Minute Pitch',
          prompt: 'Write the decisive turning point of a meeting where one concrete story overturns a mountain of dry slides.',
          starter: 'She closed the laptop and slid a single customer note across the table. ',
          pillar: 'cadence',
        },
      ],
      letter: [
        {
          title: 'Open Letter Against Clutter',
          prompt: 'Draft a punchy open manifesto demanding clearer, shorter, more honest writing in your field.',
          starter: 'Life is too short for bloated sentences hiding behind passive verbs. ',
          pillar: 'clarity',
        },
      ],
    },
  };

  const candidates = matrix[mood][format];
  const pick = candidates[rerollIndex % candidates.length];
  return {
    title: pick.title,
    prompt: pick.prompt,
    starterText: pick.starter,
    suggestedLinks: anchorA ? [anchorA] : ['Atelier'],
    targetPillar: pick.pillar,
  };
}

// =========================================================================
// OBSIDIAN VAULT MARKDOWN FORMATTER & RFC 5545 CALENDAR (.ICS) GENERATOR
// =========================================================================

export function formatWritingEntryAsVaultMarkdown(entry: WritingEntry): string {
  const { analysis } = entry;
  const tz = getUserTimeZone();
  const frontmatter = [
    '---',
    `type: atelier-draft`,
    `date: ${entry.dateKey}`,
    `timezone: "${tz}"`,
    `overall_score: ${analysis.overallScore}`,
    `grade: "${analysis.gradeLabel}"`,
    `clarity: ${analysis.pillars.clarity}`,
    `cadence: ${analysis.pillars.cadence}`,
    `voice: ${analysis.pillars.voice}`,
    `words: ${analysis.metrics.wordCount}`,
    `xp_earned: ${entry.xpEarned}`,
    `weekly_assessment: ${entry.isWeeklyAssessment}`,
    ...(entry.questTitle ? [`quest: "${entry.questTitle.replace(/"/g, "'")}"`] : []),
    `tags: [atelier, writing-studio${entry.isWeeklyAssessment ? ', weekly-assessment' : ''}]`,
    '---',
  ].join('\n');

  const body = entry.content.replace(/^---[\s\S]*?---\n?/, '').trim();
  const wikilinkFooter =
    entry.linkedEntities.length > 0
      ? `\n\n## Connected Vault Concepts\n${entry.linkedEntities.map(l => `- [[${l}]]`).join('\n')}`
      : '';

  const scorecardCallout = `\n\n> [!TIP] Atelier Scorecard (${analysis.overallScore}/100 • ${analysis.gradeLabel} • +${entry.xpEarned} XP)\n> **Clarity:** ${analysis.pillars.clarity} • **Cadence:** ${analysis.pillars.cadence} • **Voice:** ${analysis.pillars.voice} • **Burstiness SD:** ${analysis.metrics.burstiness} • **Words:** ${analysis.metrics.wordCount}`;

  return `${frontmatter}\n\n# ${entry.title}\n\n${body}${scorecardCallout}${wikilinkFooter}\n`;
}

export function generateWeeklyAssessmentIcs(entries: WritingEntry[]): string {
  const tz = getUserTimeZone();
  const pad = (n: number) => String(n).padStart(2, '0');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const T = (globalThis as Record<string, any>).Temporal;

  let startLocalStr = '';
  let endLocalStr = '';
  let dtStampUtc = '';

  const now = new Date();
  dtStampUtc = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;

  if (T?.Now?.zonedDateTimeISO) {
    try {
      const nowZdt = T.Now.zonedDateTimeISO(tz);
      const todayPd = nowZdt.toPlainDate();
      const daysUntilSunday = todayPd.dayOfWeek === 7 ? 7 : 7 - todayPd.dayOfWeek;
      const nextSunZdt = todayPd
        .add({ days: daysUntilSunday })
        .toZonedDateTime({ timeZone: tz, plainTime: T.PlainTime.from('09:00') });
      const endSunZdt = nextSunZdt.add({ minutes: 15 });
      const fmtZdt = (z: { year: number; month: number; day: number; hour: number; minute: number }) =>
        `${z.year}${pad(z.month)}${pad(z.day)}T${pad(z.hour)}${pad(z.minute)}00`;
      startLocalStr = fmtZdt(nextSunZdt);
      endLocalStr = fmtZdt(endSunZdt);
    } catch {
      startLocalStr = '';
    }
  }
  if (!startLocalStr) {
    const nextSunday = new Date(now);
    const daysUntilSunday = (7 - nextSunday.getDay()) % 7 || 7;
    nextSunday.setDate(nextSunday.getDate() + daysUntilSunday);
    nextSunday.setHours(9, 0, 0, 0);
    const endSunday = new Date(nextSunday.getTime() + 15 * 60 * 1000);
    const fmtDate = (d: Date) =>
      `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
    startLocalStr = fmtDate(nextSunday);
    endLocalStr = fmtDate(endSunday);
  }

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Obsidian Reader Atelier//Writing Studio//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-TIMEZONE:${tz}`,
    'BEGIN:VEVENT',
    `UID:atelier-weekly-assessment-${now.getTime()}@obsidian-reader-pwa`,
    `DTSTAMP:${dtStampUtc}`,
    `DTSTART;TZID=${tz}:${startLocalStr}`,
    `DTEND;TZID=${tz}:${endLocalStr}`,
    'RRULE:FREQ=WEEKLY;BYDAY=SU',
    'SUMMARY:Atelier 10-Min Weekly Writing Assessment (+250 XP)',
    `DESCRIPTION:Scheduled in ${tz}. Open Obsidian Reader PWA -> Writing Studio to complete your 10-minute style calibration trial and keep your reading & writing streak alive.`,
    'END:VEVENT',
  ];

  // Include recent writing sessions stamped in explicit IANA TZID
  for (const entry of entries.slice(0, 15)) {
    let eStart = '';
    let eEnd = '';
    if (T?.Instant) {
      const sZdt = T.Instant.fromEpochMilliseconds(entry.createdAt).toZonedDateTimeISO(tz);
      const endZdt = sZdt.add({ seconds: Math.max(300, entry.durationSec) });
      const fmtZdt = (z: { year: number; month: number; day: number; hour: number; minute: number }) =>
        `${z.year}${pad(z.month)}${pad(z.day)}T${pad(z.hour)}${pad(z.minute)}00`;
      eStart = fmtZdt(sZdt);
      eEnd = fmtZdt(endZdt);
    } else {
      const s = new Date(entry.createdAt);
      const e = new Date(entry.createdAt + Math.max(300, entry.durationSec) * 1000);
      const fmtDate = (d: Date) =>
        `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
      eStart = fmtDate(s);
      eEnd = fmtDate(e);
    }
    lines.push(
      'BEGIN:VEVENT',
      `UID:atelier-session-${entry.id}@obsidian-reader-pwa`,
      `DTSTAMP:${dtStampUtc}`,
      `DTSTART;TZID=${tz}:${eStart}`,
      `DTEND;TZID=${tz}:${eEnd}`,
      `SUMMARY:✍️ ${entry.title.replace(/[,;\n]/g, ' ')} (${entry.analysis.overallScore}/100)`,
      `DESCRIPTION:Words: ${entry.analysis.metrics.wordCount} | Clarity: ${entry.analysis.pillars.clarity} | Cadence: ${entry.analysis.pillars.cadence} | Voice: ${entry.analysis.pillars.voice} | XP: +${entry.xpEarned}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
