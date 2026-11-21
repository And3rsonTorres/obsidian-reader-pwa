import {
  CoachingCard,
  CraftPrescription,
  SentenceDetail,
  StyleFingerprint,
  WeeklyChallenge,
  WritingAnalysis,
  WritingEntry,
} from '@/types/writing';

const STOP_WORDS = new Set([
  'the','be','to','of','and','a','in','that','have','i','it','for','not','on','with','he','as','you',
  'do','at','this','but','his','by','from','they','we','say','her','she','or','an','will','my','one',
  'all','would','there','their','what','so','up','out','if','about','who','get','which','go','me',
  'when','make','can','like','time','no','just','him','know','take','into','your','some','could',
  'them','see','other','than','then','now','only','come','its','over','also','back','after','use',
  'two','how','our','work','first','well','way','even','new','want','because','any','these','give',
  'most','us','is','are','was','were','been','being','has','had','does','did','should','might','must'
]);

const HEDGE_WORDS = new Set([
  'actually','basically','literally','virtually','essentially','arguably','somewhat','quite','rather',
  'fairly','relatively','seemingly','apparently','sort of','kind of','a bit','a little','really','very',
  'perhaps','maybe','possibly','probably'
]);

const TRANSITIONS = [
  'however','nevertheless','yet','instead','therefore','consequently','thus','because','first','finally',
  'meanwhile','furthermore','moreover','specifically','for example','in fact','rather'
];

const SENSORY_WORDS = new Set([
  'bright','dark','shadow','gleam','glow','sharp','bitter','sweet','warm','cold','rough','smooth',
  'crisp','whisper','hum','echo','silence','heavy','damp','brittle','amber','velvet','iron','salt','smoke'
]);

const NON_ADVERB_LY = new Set([
  'family','only','early','daily','weekly','likely','friendly','lovely','lonely','holy','apply','supply','reply','july'
]);

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

function countSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (clean.length <= 3) return clean.length ? 1 : 0;
  const matches = clean
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '')
    .replace(/^y/, '')
    .match(/[aeiouy]{1,2}/g);
  return matches ? Math.max(1, matches.length) : 1;
}

export function splitSentences(text: string): string[] {
  if (!text || !text.trim()) return [];
  // Strip frontmatter if analyzing a vault note
  const body = text.replace(/^---[\s\S]*?---\n?/, '');
  const safe = body.replace(/\b(Mr|Mrs|Ms|Dr|Prof|vs|etc|e\.g|i\.e|St|Fig)\./gi, '$1∯');
  return (safe.match(/[^.!?]+[.!?]+["'”’)]*|\s*[^.!?]+$/g) || [])
    .map(s => s.replace(/∯/g, '.').trim())
    .filter(s => /[a-zA-Z0-9]/.test(s));
}

export function tokenizeWords(text: string): string[] {
  const body = text ? text.replace(/^---[\s\S]*?---\n?/, '') : '';
  return body ? (body.toLowerCase().match(/[a-z0-9]+(?:'[a-z0-9]+)?/gi) || []) : [];
}

export function extractWikilinksFromDraft(text: string): string[] {
  const matches = text.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]+)?\]\]/g);
  const links = new Set<string>();
  for (const m of matches) {
    if (m[1]?.trim()) links.add(m[1].trim());
  }
  return Array.from(links);
}

function computeMATTR(words: string[], win = 45): number {
  if (!words.length) return 0;
  if (words.length <= win) return new Set(words).size / words.length;
  let sum = 0;
  let count = 0;
  for (let i = 0; i <= words.length - win; i += 5) {
    sum += new Set(words.slice(i, i + win)).size / win;
    count++;
  }
  return sum / count;
}

export function generateTightenedRewrite(sentence: string): string | null {
  if (!sentence) return null;
  let out = sentence
    .replace(/\b(actually|basically|literally|virtually|essentially|somewhat|quite|rather|fairly|really|very|just)\s+/gi, '')
    .replace(/\b(in order to)\b/gi, 'to')
    .replace(/\b(due to the fact that)\b/gi, 'because')
    .replace(/\b(it is important to note that|it should be noted that|needless to say,?)\s*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!out) return null;
  out = out.charAt(0).toUpperCase() + out.slice(1);
  if (tokenizeWords(out).length >= 28) {
    const m = out.match(/^(.{45,140}?),\s+(and|but|which|while|so)\s+(.+)$/i);
    if (m) {
      const prefixMap: Record<string, string> = {
        but: 'Yet ',
        while: 'Yet ',
        so: 'Consequently, ',
        which: 'This ',
      };
      const prefix = prefixMap[m[2].toLowerCase()] || '';
      const rest = m[3].trim();
      out = `${m[1].trim()}. ${
        prefix
          ? prefix + rest[0].toLowerCase() + rest.slice(1)
          : rest[0].toUpperCase() + rest.slice(1)
      }`;
    }
  }
  return out !== sentence ? out : null;
}

export function analyzeWriting(
  text: string,
  options?: { userFingerprint?: StyleFingerprint | null }
): WritingAnalysis | null {
  const words = tokenizeWords(text);
  if (!words.length) return null;

  const fp = options?.userFingerprint || null;
  const body = text.replace(/^---[\s\S]*?---\n?/, '');
  const paragraphs = body.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const sentences = splitSentences(body);
  const wordCount = words.length;
  const sentenceCount = Math.max(1, sentences.length);
  const passiveRegex = /\b(am|is|are|was|were|be|been|being)\s+(?:[a-z]+ly\s+)?([a-z]+ed|written|taken|given|made|done|seen|known|found|shown|held|told|built|sent|driven|chosen|spoken)\b/i;

  const passiveHits: Array<{ sentenceIndex: number; sentence: string; phrase: string }> = [];
  const sentenceDetails: SentenceDetail[] = sentences.map((s, idx) => {
    const sWords = tokenizeWords(s);
    const len = sWords.length;
    const lengthCategory: SentenceDetail['lengthCategory'] =
      len <= 9 ? 'short' : len >= 32 ? 'marathon' : len >= 22 ? 'long' : 'medium';
    const flags: SentenceDetail['flags'] = [];
    if (len >= 32) flags.push('marathon');
    const pMatch = s.match(passiveRegex);
    if (pMatch) {
      flags.push('passive');
      passiveHits.push({ sentenceIndex: idx, sentence: s, phrase: pMatch[0] });
    }
    return { index: idx, text: s, wordCount: len, lengthCategory, flags };
  });

  const avgSentenceLength = wordCount / sentenceCount;
  const burstiness = Math.sqrt(
    sentenceDetails.reduce((a, s) => a + Math.pow(s.wordCount - avgSentenceLength, 2), 0) / sentenceCount
  );

  // Monotonous cadence runs
  const monotonousRuns: Array<{ start: number; end: number; avgLen: number }> = [];
  for (let i = 0; i < sentenceDetails.length - 2; i++) {
    const [a, b, c] = [sentenceDetails[i], sentenceDetails[i + 1], sentenceDetails[i + 2]];
    if (
      Math.max(
        Math.abs(a.wordCount - b.wordCount),
        Math.abs(b.wordCount - c.wordCount),
        Math.abs(a.wordCount - c.wordCount)
      ) <= 3 &&
      a.wordCount >= 8
    ) {
      monotonousRuns.push({
        start: i,
        end: i + 2,
        avgLen: Math.round((a.wordCount + b.wordCount + c.wordCount) / 3),
      });
      [a, b, c].forEach(x => {
        if (!x.flags.includes('monotonous')) x.flags.push('monotonous');
      });
    }
  }

  // Hedges, adverbs, nominalizations
  const lower = body.toLowerCase();
  const hedgeHits: Array<{ word: string; count: number }> = [];
  HEDGE_WORDS.forEach(h => {
    const m = lower.match(new RegExp(`\\b${h}\\b`, 'gi'));
    if (m) hedgeHits.push({ word: h, count: m.length });
  });
  hedgeHits.sort((a, b) => b.count - a.count);
  const totalHedges = hedgeHits.reduce((a, h) => a + h.count, 0);
  const hedgeRatePer100 = (totalHedges / wordCount) * 100;

  const adverbs = words.filter(w => w.length > 4 && w.endsWith('ly') && !NON_ADVERB_LY.has(w));
  const nominalizations = words.filter(w => w.length >= 7 && /(tion|sion|ment|ence|ance|ity|ness)s?$/i.test(w));
  const passiveRate = (passiveHits.length / sentenceCount) * 100;
  const adverbRatePer100 = (adverbs.length / wordCount) * 100;
  const nominalizationRate = (nominalizations.length / wordCount) * 100;

  const contentCounts: Record<string, number> = {};
  words.forEach(w => {
    if (w.length >= 4 && !STOP_WORDS.has(w)) {
      contentCounts[w] = (contentCounts[w] || 0) + 1;
    }
  });
  const repeatedWords = Object.entries(contentCounts)
    .filter(([, c]) => c >= 3 && c / wordCount >= 0.012)
    .sort((a, b) => b[1] - a[1])
    .map(([word, count]) => ({ word, count }));

  // Personal crutch hits from learned fingerprint
  const personalCrutchHits: Array<{ word: string; count: number; historicalCount: number }> = [];
  if (fp?.crutchWords) {
    fp.crutchWords.forEach(cw => {
      const count = contentCounts[cw.word] || hedgeHits.find(h => h.word === cw.word)?.count || 0;
      if (count > 0) {
        personalCrutchHits.push({ word: cw.word, count, historicalCount: cw.totalUses });
        sentenceDetails.forEach(s => {
          if (new RegExp(`\\b${cw.word}\\b`, 'i').test(s.text) && !s.flags.includes('crutch')) {
            s.flags.push('crutch');
          }
        });
      }
    });
  }

  const lexicalRichness = computeMATTR(words, 45);
  const sensoryCount = words.filter(w => SENSORY_WORDS.has(w)).length;
  const transitionCount = TRANSITIONS.reduce(
    (acc, tr) => acc + (lower.match(new RegExp(`\\b${tr}\\b`, 'gi')) || []).length,
    0
  );
  const syllablesPerWord = words.reduce((a, w) => a + countSyllables(w), 0) / wordCount;
  const fkGrade = clamp(Number((0.39 * avgSentenceLength + 11.8 * syllablesPerWord - 15.59).toFixed(1)), 3, 18);

  // 3-Pillar Scoring
  const lenPen =
    avgSentenceLength > 20 ? (avgSentenceLength - 20) * 2.2 : Math.max(0, (11 - avgSentenceLength) * 1.8);
  const marathonCount = sentenceDetails.filter(s => s.wordCount >= 32).length;
  const clarity = clamp(
    Math.round(
      95 -
        lenPen -
        (marathonCount / sentenceCount) * 35 -
        Math.max(0, (passiveRate - 8) * 0.55) -
        Math.max(0, (nominalizationRate - 3.5) * 3) -
        Math.max(0, (hedgeRatePer100 - 1.2) * 4.5)
    ),
    35,
    99
  );

  const burstBase =
    burstiness < 6.5 ? 90 - (6.5 - burstiness) * 5.5 : burstiness > 15 ? 90 - (burstiness - 15) * 2.5 : 94;
  const hasShort = sentenceDetails.some(s => s.wordCount <= 8);
  const cadence = clamp(
    Math.round(burstBase - monotonousRuns.length * 7 + (sentenceCount >= 4 && hasShort ? 4 : -4)),
    35,
    99
  );

  const vocabBase = clamp((lexicalRichness - 0.45) * 180, 45, 94);
  const voice = clamp(
    Math.round(
      vocabBase -
        Math.max(0, (adverbRatePer100 - 2) * 4) -
        Math.min(14, repeatedWords.length * 3.5) +
        Math.min(6, (sensoryCount / wordCount) * 200) -
        personalCrutchHits.length * 4.5
    ),
    38,
    99
  );

  const overallScore = Math.round(clarity * 0.38 + cadence * 0.34 + voice * 0.28);
  const pillars = { clarity, cadence, voice };
  const pillarEntries = (Object.entries(pillars) as Array<['clarity' | 'cadence' | 'voice', number]>).sort(
    (a, b) => a[1] - b[1]
  );
  const weakestPillar = pillarEntries[0][0];
  const strongestPillar = pillarEntries[pillarEntries.length - 1][0];

  const coachingCards: CoachingCard[] = [];
  const longest = sentenceDetails.toSorted((a, b) => b.wordCount - a.wordCount)[0];
  if (longest && longest.wordCount >= 28) {
    coachingCards.push({
      pillar: 'clarity',
      severity: longest.wordCount >= 35 ? 'high' : 'medium',
      title: `Split or tighten your ${longest.wordCount}-word sentence`,
      excerpt: longest.text,
      explanation: 'Long sentences carry too much weight at once, causing readers to lose momentum.',
      actionableTip: 'Break at the midpoint conjunction or trim throat-clearing openers.',
      suggestedRewrite: generateTightenedRewrite(longest.text),
    });
  }
  if (monotonousRuns.length > 0) {
    const r = monotonousRuns[0];
    coachingCards.push({
      pillar: 'cadence',
      severity: 'high',
      title: `Vary cadence around sentences ${r.start + 1}–${r.end + 1}`,
      excerpt: sentenceDetails.slice(r.start, r.end + 1).map(s => s.text).join(' '),
      explanation: `Three consecutive sentences average ~${r.avgLen} words each (burstiness SD: ${burstiness.toFixed(1)}).`,
      actionableTip: 'Drop in a crisp 4–7 word declarative sentence to wake the ear up.',
    });
  }
  if (personalCrutchHits.length > 0) {
    const c = personalCrutchHits[0];
    coachingCards.push({
      pillar: 'voice',
      severity: 'high',
      title: `Personal habit: "${c.word}" used ${c.count}x in this draft`,
      excerpt: sentenceDetails.find(s => new RegExp(`\\b${c.word}\\b`, 'i').test(s.text))?.text || '',
      explanation: `Appears ${c.historicalCount + c.count}x across your writing history. Cutting it sharpens authority.`,
      actionableTip: `Delete "${c.word}" so your claim stands without a cushion.`,
    });
  } else if (hedgeHits.length > 0 && hedgeRatePer100 > 1.0) {
    const topH = hedgeHits[0];
    const hSent = sentenceDetails.find(s => new RegExp(`\\b${topH.word}\\b`, 'i').test(s.text))?.text || '';
    coachingCards.push({
      pillar: 'voice',
      severity: 'medium',
      title: `Prune qualifier clutter (${totalHedges} hedges detected)`,
      excerpt: hSent,
      explanation: `Qualifiers like "${hedgeHits.slice(0, 3).map(h => h.word).join('", "')}" dilute conviction.`,
      actionableTip: `Remove "${topH.word}" and let the sentence stand cleanly.`,
      suggestedRewrite: generateTightenedRewrite(hSent),
    });
  }
  if (passiveHits.length > 0) {
    const p = passiveHits[0];
    coachingCards.push({
      pillar: 'clarity',
      severity: 'medium',
      title: `Convert passive "${p.phrase}" to active voice`,
      excerpt: p.sentence,
      explanation: `Found ${passiveHits.length} passive construction(s). Active voice propels prose forward.`,
      actionableTip: 'Place the actor performing the action at the start of the clause.',
      suggestedRewrite: generateTightenedRewrite(p.sentence),
    });
  }
  if (!coachingCards.length) {
    coachingCards.push({
      pillar: 'voice',
      severity: 'low',
      title: 'Clean, vigorous draft!',
      excerpt: sentenceDetails[0]?.text || '',
      explanation: 'Your sentences are direct, rhythmically varied, and lean.',
      actionableTip: 'Try pairing your longest reflective observation with a sudden 3-word punch.',
    });
  }

  return {
    overallScore,
    gradeLabel:
      overallScore >= 90
        ? 'Masterwork'
        : overallScore >= 82
        ? 'Editorial Grade'
        : overallScore >= 74
        ? 'Polished Draft'
        : 'Developing Voice',
    pillars,
    weakestPillar,
    strongestPillar,
    metrics: {
      wordCount,
      sentenceCount,
      paragraphCount: Math.max(1, paragraphs.length),
      readingTimeSec: Math.max(5, Math.round((wordCount / 225) * 60)),
      avgSentenceLength: Number(avgSentenceLength.toFixed(1)),
      burstiness: Number(burstiness.toFixed(1)),
      fkGrade,
      passiveCount: passiveHits.length,
      passiveRate: Number(passiveRate.toFixed(1)),
      hedgeCount: totalHedges,
      hedgeRatePer100: Number(hedgeRatePer100.toFixed(2)),
      adverbCount: adverbs.length,
      lexicalRichness: Number((lexicalRichness * 100).toFixed(1)),
      transitionCount,
    },
    sentenceDetails,
    hedgeHits,
    repeatedWords,
    personalCrutchHits,
    coachingCards,
  };
}

export function buildStyleFingerprint(entries: WritingEntry[]): StyleFingerprint {
  if (!entries || !entries.length) {
    return {
      entryCount: 0,
      starredCount: 0,
      totalWords: 0,
      avgOverallScore: 0,
      pillarAverages: { clarity: 0, cadence: 0, voice: 0 },
      signatureMetrics: { avgSentenceLength: 0, burstiness: 0, lexicalRichness: 0, passiveRate: 0, hedgeRate: 0 },
      voiceDescriptors: [],
      crutchWords: [],
      strengths: ['clarity'],
      growthAreas: ['cadence'],
    };
  }

  let wCount = 0;
  let totalWords = 0;
  let starredCount = 0;
  const sums = { overall: 0, clarity: 0, cadence: 0, voice: 0, len: 0, burst: 0, lex: 0, pass: 0, hedge: 0 };
  const wordUses: Record<string, number> = {};
  const wordDocs: Record<string, number> = {};

  entries.forEach(e => {
    const a = e.analysis;
    if (!a) return;
    const w = e.starred ? 3 : 1;
    if (e.starred) starredCount++;
    wCount += w;
    totalWords += a.metrics.wordCount;
    sums.overall += a.overallScore * w;
    sums.clarity += (a.pillars.clarity || 75) * w;
    sums.cadence += (a.pillars.cadence || 75) * w;
    sums.voice += (a.pillars.voice || 75) * w;
    sums.len += a.metrics.avgSentenceLength * w;
    sums.burst += a.metrics.burstiness * w;
    sums.lex += a.metrics.lexicalRichness * w;
    sums.pass += a.metrics.passiveRate * w;
    sums.hedge += a.metrics.hedgeRatePer100 * w;

    const seen = new Set<string>();
    [...(a.hedgeHits || []), ...(a.repeatedWords || [])].forEach(item => {
      wordUses[item.word] = (wordUses[item.word] || 0) + item.count;
      seen.add(item.word);
    });
    seen.forEach(word => {
      wordDocs[word] = (wordDocs[word] || 0) + 1;
    });
  });

  const d = Math.max(1, wCount);
  const pillarAverages = {
    clarity: Math.round(sums.clarity / d),
    cadence: Math.round(sums.cadence / d),
    voice: Math.round(sums.voice / d),
  };
  const signatureMetrics = {
    avgSentenceLength: Number((sums.len / d).toFixed(1)),
    burstiness: Number((sums.burst / d).toFixed(1)),
    lexicalRichness: Number((sums.lex / d).toFixed(1)),
    passiveRate: Number((sums.pass / d).toFixed(1)),
    hedgeRate: Number((sums.hedge / d).toFixed(2)),
  };

  const voiceDescriptors = [
    signatureMetrics.avgSentenceLength <= 14.5
      ? 'Crisp & Staccato'
      : signatureMetrics.avgSentenceLength >= 20.5
      ? 'Long-Breathing Cadence'
      : 'Measured Pace',
    signatureMetrics.burstiness >= 9.5 ? 'High-Contrast Rhythm' : 'Steady Flow',
  ];
  if (signatureMetrics.lexicalRichness >= 66) voiceDescriptors.push('Rich Vocabulary');

  const crutchWords = Object.entries(wordUses)
    .filter(([w, c]) => c >= 3 && (wordDocs[w] >= 2 || c >= 4))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word, totalUses]) => ({
      word,
      totalUses,
      docCount: wordDocs[word] || 1,
      isHedge: HEDGE_WORDS.has(word),
    }));

  const sorted = (Object.entries(pillarAverages) as Array<['clarity' | 'cadence' | 'voice', number]>).sort(
    (a, b) => b[1] - a[1]
  );

  return {
    entryCount: entries.length,
    starredCount,
    totalWords,
    avgOverallScore: Math.round(sums.overall / d),
    pillarAverages,
    signatureMetrics,
    voiceDescriptors,
    crutchWords,
    strengths: sorted.slice(0, 2).map(([k]) => k),
    growthAreas: sorted.slice(-1).map(([k]) => k),
  };
}

export function generateWeeklyChallenge(fp?: StyleFingerprint | null): WeeklyChallenge {
  const focus = fp?.growthAreas?.[0] || 'cadence';
  const crutch = fp?.crutchWords?.[0]?.word || 'actually';

  const drills: Record<'cadence' | 'clarity' | 'voice', WeeklyChallenge> = {
    cadence: {
      title: 'The Gary Provost Cadence Trial',
      focusPillar: 'cadence',
      xpReward: 250,
      prompt:
        'Write 120+ words reflecting on a book idea that changed your mind. Pair a 22+ word exploratory sentence with two crisp sentences under 8 words.',
      constraints: [
        { label: 'Write at least 100 words', check: a => Boolean(a && a.metrics.wordCount >= 100) },
        { label: 'Achieve Sentence Burstiness (SD) ≥ 7.5', check: a => Boolean(a && a.metrics.burstiness >= 7.5) },
        {
          label: 'Include at least two short sentences (≤ 7 words)',
          check: a => Boolean(a && a.sentenceDetails.filter(s => s.wordCount <= 7).length >= 2),
        },
        {
          label: `Zero uses of crutch word "${crutch}"`,
          check: (_a, raw) => !new RegExp(`\\b${crutch}\\b`, 'i').test(raw || ''),
        },
      ],
    },
    clarity: {
      title: 'The Orwell Windowpane Trial',
      focusPillar: 'clarity',
      xpReward: 250,
      prompt:
        'Explain a complex concept from your reading vault to a curious 14-year-old using active verbs and concrete imagery.',
      constraints: [
        { label: 'Write at least 100 words', check: a => Boolean(a && a.metrics.wordCount >= 100) },
        { label: 'Keep average sentence length ≤ 18 words', check: a => Boolean(a && a.metrics.avgSentenceLength <= 18) },
        { label: 'Zero passive-voice sentences', check: a => Boolean(a && a.metrics.passiveCount === 0) },
        {
          label: `Zero uses of crutch word "${crutch}"`,
          check: (_a, raw) => !new RegExp(`\\b${crutch}\\b`, 'i').test(raw || ''),
        },
      ],
    },
    voice: {
      title: 'The Zinsser Radical Pruning Trial',
      focusPillar: 'voice',
      xpReward: 250,
      prompt:
        'Capture an unforgettable scene or thesis from your notes in 100+ words without a single hedge qualifier ("very", "quite", "somewhat", "really", "actually").',
      constraints: [
        { label: 'Write at least 100 words', check: a => Boolean(a && a.metrics.wordCount >= 100) },
        { label: 'Zero hedge/qualifier words', check: a => Boolean(a && a.metrics.hedgeCount === 0) },
        { label: 'At most 1 "-ly" adverb', check: a => Boolean(a && a.metrics.adverbCount <= 1) },
        {
          label: `Zero uses of crutch word "${crutch}"`,
          check: (_a, raw) => !new RegExp(`\\b${crutch}\\b`, 'i').test(raw || ''),
        },
      ],
    },
  };

  return drills[focus] || drills.cadence;
}

export const CRAFT_PRESCRIPTIONS: Record<'cadence' | 'clarity' | 'voice', CraftPrescription> = {
  cadence: {
    id: 'provost-music',
    pillar: 'cadence',
    title: 'This Sentence Has Five Words (Musical Cadence)',
    author: 'Gary Provost',
    source: '100 Ways to Improve Your Writing',
    advice: 'Vary your sentence length to create music. Follow long exploratory clauses with an abrupt short punch.',
    passage: `This sentence has five words. Here are five more words. Five-word sentences are fine. But several together become monotonous. Listen to what is happening. The writing is getting boring. The sound of it drones. It’s like a stuck record. The ear demands some variety.

Now listen. I vary the sentence length, and I create music. Music. The writing sings. It has a pleasant rhythm, a lilt, a harmony. I use short sentences. And I use sentences of medium length. And sometimes, when I am certain the reader is rested, I will engage him with a sentence of considerable length, a sentence that burns with energy and builds with all the impetus of a crescendo.`,
  },
  clarity: {
    id: 'orwell-windowpane',
    pillar: 'clarity',
    title: 'Windowpane Clarity & Active Verbs',
    author: 'George Orwell',
    source: 'Politics and the English Language',
    advice: 'Put the actor and action first. Strip away Latinate "-tion" fog so the point hits directly.',
    passage: `Good prose is like a windowpane. Never use a long word where a short one will do. If it is possible to cut a word out, always cut it out. Never use the passive where you can use the active. Never use a foreign phrase, a scientific word, or a jargon word if you can think of an everyday English equivalent.

A scrupulous writer, in every sentence that he writes, will ask himself at least four questions: What am I trying to say? What words will express it? What image or idiom will make it clearer? Could I put it more shortly?`,
  },
  voice: {
    id: 'zinsser-clutter',
    pillar: 'voice',
    title: 'Simplicity & Pruning Crutches',
    author: 'William Zinsser',
    source: 'On Writing Well',
    advice: 'Cut the qualifiers ("very", "quite", "really", "actually") that dilute conviction. Lean writing is confident.',
    passage: `Clutter is the disease of American writing. We are a society strangling in unnecessary words, circular constructions, pompous frills and meaningless jargon.

Writing improves in direct ratio to the number of things we can keep out of it that shouldn’t be there. Examine every word you put on paper. Beware, too, of the little qualifiers that creep in: "a bit," "a little," "sort of," "kind of," "rather," "quite," "very," "too," "pretty much," "in a sense." They are the leeches that infest the pond of prose, sucking the blood of words. Good writing is lean and confident.`,
  },
};
