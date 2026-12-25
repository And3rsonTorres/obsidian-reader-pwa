import {
  RssEpisodeAiTakeaways,
  RssEpisodeItem,
  RssFeedSubscription,
  RssTranscriptCue,
} from '@/types/rss';
import { DEFAULT_EPISODES_PER_FEED_CAP, mergeAndPruneFeedEpisodes } from '@/lib/rss/rssParser';
import {
  getRssEpisodesForFeed,
  getRssOfflineAudio,
  saveRssEpisodesForFeed,
  saveRssOfflineAudio,
  updateRssEpisode,
  upsertRssFeed,
} from '@/lib/storage/idb';
import { callGeminiProxy } from '@/lib/ai/geminiClient';

export interface FollowFeedResult {
  feed: RssFeedSubscription;
  episodes: RssEpisodeItem[];
  discoveredFromUrl?: string;
}

/**
 * Follows a podcast RSS URL, Atom URL, or normal website URL (auto-discovering its feed via /api/rss)
 * and persists the feed + pruned episodes to IndexedDB for offline access.
 */
export async function followFeedUrl(rawUrl: string): Promise<FollowFeedResult> {
  const normalized = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
  const res = await fetch('/api/rss', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'feed', url: normalized }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to follow feed (HTTP ${res.status}).`);
  }

  const now = Date.now();
  const incomingFeed = data.feed as Omit<
    RssFeedSubscription,
    'autoRefresh' | 'lastSeenEpisodeAt' | 'createdAt' | 'updatedAt'
  >;
  const incomingEpisodes = (Array.isArray(data.episodes) ? data.episodes : []) as RssEpisodeItem[];
  const existingEpisodes = await getRssEpisodesForFeed(incomingFeed.id);
  const mergedEpisodes = mergeAndPruneFeedEpisodes(
    existingEpisodes,
    incomingEpisodes,
    DEFAULT_EPISODES_PER_FEED_CAP
  );

  const feed: RssFeedSubscription = {
    ...incomingFeed,
    autoRefresh: true,
    lastFetchedAt: now,
    lastSeenEpisodeAt: existingEpisodes.length > 0 ? undefined : mergedEpisodes[0]?.pubDateMs || now,
    createdAt: now,
    updatedAt: now,
  };

  await upsertRssFeed(feed);
  await saveRssEpisodesForFeed(feed.id, mergedEpisodes);

  return {
    feed,
    episodes: mergedEpisodes,
    discoveredFromUrl: typeof data.discoveredFromUrl === 'string' ? data.discoveredFromUrl : undefined,
  };
}

/**
 * Refreshes an already-subscribed feed, preserving all local progress, bookmarks, offline audio,
 * cached transcripts, and AI takeaways. Gracefully skips when offline.
 */
export async function refreshSubscribedFeed(
  feed: RssFeedSubscription
): Promise<{ feed: RssFeedSubscription; episodes: RssEpisodeItem[]; newCount: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const cached = await getRssEpisodesForFeed(feed.id);
    return { feed, episodes: cached, newCount: 0 };
  }

  const res = await fetch('/api/rss', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'feed', url: feed.feedUrl }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Refresh failed (HTTP ${res.status}).`);
  }

  const now = Date.now();
  const existing = await getRssEpisodesForFeed(feed.id);
  const existingIds = new Set(existing.map((e) => e.id));
  const incoming = (Array.isArray(data.episodes) ? data.episodes : []) as RssEpisodeItem[];
  const newCount = incoming.filter((e) => !existingIds.has(e.id)).length;
  const merged = mergeAndPruneFeedEpisodes(existing, incoming, DEFAULT_EPISODES_PER_FEED_CAP);

  const updatedFeed: RssFeedSubscription = {
    ...feed,
    title: data.feed?.title || feed.title,
    description: data.feed?.description ?? feed.description,
    author: data.feed?.author ?? feed.author,
    imageUrl: data.feed?.imageUrl ?? feed.imageUrl,
    siteUrl: data.feed?.siteUrl ?? feed.siteUrl,
    kind: data.feed?.kind || feed.kind,
    lastFetchedAt: now,
    updatedAt: now,
  };

  await upsertRssFeed(updatedFeed);
  await saveRssEpisodesForFeed(feed.id, merged);
  return { feed: updatedFeed, episodes: merged, newCount };
}

/**
 * Fetches and caches a <podcast:transcript> (WebVTT / SRT / JSON) via /api/rss so it remains
 * readable and searchable offline in IndexedDB.
 */
export async function fetchAndCacheEpisodeTranscript(episode: RssEpisodeItem): Promise<RssTranscriptCue[]> {
  if (episode.cachedTranscript && episode.cachedTranscript.length > 0) {
    return episode.cachedTranscript;
  }
  const links = episode.transcriptLinks || [];
  if (links.length === 0) return [];

  // Prefer WebVTT, then SRT, then JSON, then any other format
  const preferred =
    links.find((l) => l.type.includes('vtt')) ||
    links.find((l) => l.type.includes('srt')) ||
    links.find((l) => l.type.includes('json')) ||
    links[0];

  const res = await fetch('/api/rss', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'transcript', url: preferred.url }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Could not load transcript (HTTP ${res.status}).`);
  }
  const cues = (Array.isArray(data.cues) ? data.cues : []) as RssTranscriptCue[];
  if (cues.length > 0) {
    await updateRssEpisode(episode.feedId, episode.id, { cachedTranscript: cues });
  }
  return cues;
}

/**
 * Downloads an external podcast episode's audio into IndexedDB for full offline playback.
 * Tries a direct CORS fetch first (no server size ceiling when the CDN permits CORS),
 * falling back to our SSRF-safe /api/rss audio proxy (capped at 20 MB).
 */
export async function downloadEpisodeAudioOffline(episode: RssEpisodeItem): Promise<Blob> {
  if (!episode.audioUrl) {
    throw new Error('This item does not have an audio enclosure.');
  }
  const existing = await getRssOfflineAudio(episode.id);
  if (existing) return existing;

  let blob: Blob | null = null;

  // Attempt 1: Direct CORS fetch (supports episodes of any size if host allows CORS)
  try {
    const directRes = await fetch(episode.audioUrl, { mode: 'cors' });
    if (directRes.ok) {
      const candidate = await directRes.blob();
      if (candidate.size > 0) {
        blob = candidate.type ? candidate : candidate.slice(0, candidate.size, episode.audioType || 'audio/mpeg');
      }
    }
  } catch {
    // Expected for hosts without CORS headers; fall back to /api/rss proxy
  }

  // Attempt 2: SSRF-safe /api/rss audio proxy (up to 20 MB)
  if (!blob) {
    const proxyRes = await fetch('/api/rss', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'audio', url: episode.audioUrl }),
    });
    if (!proxyRes.ok) {
      const errData = await proxyRes.json().catch(() => ({}));
      throw new Error(
        errData.error ||
          (proxyRes.status === 413
            ? 'Episode exceeds the 20 MB offline proxy limit and its host blocks direct CORS downloads.'
            : `Offline download failed (HTTP ${proxyRes.status}).`)
      );
    }
    blob = await proxyRes.blob();
  }

  await saveRssOfflineAudio(episode.id, blob);
  await updateRssEpisode(episode.feedId, episode.id, { hasOfflineAudio: true });
  return blob;
}

/**
 * For text-only blog/Substack RSS items that only include a short excerpt, fetches & caches
 * clean full article text via /api/rss so "Turn into AI Podcast" has rich source material.
 */
export async function resolveFullArticleText(episode: RssEpisodeItem): Promise<string> {
  if (episode.extractedArticleText && episode.extractedArticleText.length >= 400) {
    return episode.extractedArticleText;
  }
  if (episode.summaryText && episode.summaryText.length >= 800) {
    return episode.summaryText;
  }
  if (!episode.link || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return episode.summaryText || episode.title;
  }

  try {
    const res = await fetch('/api/rss', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'article', url: episode.link }),
    });
    if (!res.ok) return episode.summaryText || episode.title;
    const data = await res.json().catch(() => ({}));
    const extracted = typeof data.text === 'string' ? data.text.trim() : '';
    if (extracted.length > episode.summaryText.length) {
      await updateRssEpisode(episode.feedId, episode.id, { extractedArticleText: extracted });
      return extracted;
    }
  } catch {
    // Gracefully fall back to RSS excerpt
  }
  return episode.summaryText || episode.title;
}

/**
 * Generates BYOK Gemini 4 Hydrogen key takeaways + reflection prompt for an RSS episode
 * and caches the result in IndexedDB so it stays available offline.
 */
export async function generateEpisodeTakeaways(
  episode: RssEpisodeItem,
  feedTitle: string,
  geminiApiKey: string
): Promise<RssEpisodeAiTakeaways> {
  const transcriptText =
    episode.cachedTranscript && episode.cachedTranscript.length > 0
      ? episode.cachedTranscript
          .map((c) => (c.speaker ? `${c.speaker}: ${c.text}` : c.text))
          .join(' ')
          .slice(0, 18_000)
      : '';

  const sourceBody = transcriptText || episode.extractedArticleText || episode.summaryText || episode.title;

  const prompt = `Summarize this podcast episode / RSS post into structured personal-knowledge takeaways.
Feed: ${feedTitle}
Title: ${episode.title}
Content:
${sourceBody.slice(0, 18_000)}

Return ONLY valid JSON with this exact shape:
{
  "summary": "2-3 sentence crisp synthesis of the core idea.",
  "keyPoints": ["Insight 1", "Insight 2", "Insight 3", "Insight 4"],
  "reflectionPrompt": "One thought-provoking journaling question to reflect on in Solis."
}`;

  const res = await callGeminiProxy({
    userApiKey: geminiApiKey,
    prompt,
    responseMimeType: 'application/json',
    thinkingLevel: 'low',
  });

  if (!res?.text) {
    throw new Error('Gemini did not return takeaways. Check your BYOK API key in Settings.');
  }

  const cleaned = res.text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  const parsed = JSON.parse(cleaned) as Partial<RssEpisodeAiTakeaways>;

  const takeaways: RssEpisodeAiTakeaways = {
    summary: typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim() : episode.summaryText.slice(0, 280),
    keyPoints: Array.isArray(parsed.keyPoints)
      ? parsed.keyPoints.map((p) => String(p).trim()).filter(Boolean).slice(0, 6)
      : [],
    reflectionPrompt:
      typeof parsed.reflectionPrompt === 'string' && parsed.reflectionPrompt.trim()
        ? parsed.reflectionPrompt.trim()
        : `What resonated most with you from "${episode.title}", and how does it connect to your current reading?`,
    generatedAt: Date.now(),
  };

  await updateRssEpisode(episode.feedId, episode.id, { aiTakeaways: takeaways });
  return takeaways;
}

/**
 * BYOK Gemini Transcribe 1 on-demand transcription for episodes that don't include a feed <podcast:transcript>.
 * Uses cached offline audio if present, or fetches via /api/rss (capped at 20 MB), then sends to /api/gemini/transcribe.
 */
export async function transcribeEpisodeWithGemini(
  episode: RssEpisodeItem,
  geminiApiKey: string
): Promise<RssTranscriptCue[]> {
  if (!episode.audioUrl) {
    throw new Error('This episode has no audio file to transcribe.');
  }
  const audioBlob = await downloadEpisodeAudioOffline(episode);
  if (audioBlob.size > 20 * 1024 * 1024) {
    throw new Error('Audio is larger than 20 MB; Gemini inline transcription supports clips up to 20 MB.');
  }

  const form = new FormData();
  form.append('file', new File([audioBlob], `${episode.id}.mp3`, { type: audioBlob.type || 'audio/mpeg' }));
  form.append('apiKey', geminiApiKey);
  form.append('diarize', 'true');

  const res = await fetch('/api/gemini/transcribe', {
    method: 'POST',
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Gemini transcription failed (HTTP ${res.status}).`);
  }

  const rawSegments = Array.isArray(data.segments) ? data.segments : [];
  const cues: RssTranscriptCue[] = rawSegments
    .map((seg: { start?: number; end?: number; text?: string; speaker?: string }) => ({
      startSec: Number(seg.start || 0),
      endSec: Number(seg.end || seg.start || 0),
      text: String(seg.text || '').trim(),
      speaker: typeof seg.speaker === 'string' && seg.speaker.trim() ? seg.speaker.trim() : undefined,
    }))
    .filter((c: RssTranscriptCue) => c.text.length > 0);

  if (cues.length > 0) {
    await updateRssEpisode(episode.feedId, episode.id, { cachedTranscript: cues });
  }
  return cues;
}

/**
 * Formats an RSS podcast episode or article into clean Obsidian Markdown for "Save to Vault".
 */
export function buildRssEpisodeMarkdown(feed: RssFeedSubscription | undefined, episode: RssEpisodeItem): string {
  const pubDate = new Date(episode.pubDateMs || Date.now()).toISOString().slice(0, 10);
  const lines: string[] = [
    '---',
    `title: "${episode.title.replace(/"/g, '\\"')}"`,
    `source_feed: "${(feed?.title || 'RSS Feed').replace(/"/g, '\\"')}"`,
    `published: ${pubDate}`,
    episode.link ? `url: ${episode.link}` : '',
    episode.audioUrl ? `audio_url: ${episode.audioUrl}` : '',
    'tags: [rss, podcast, lunaris-solis]',
    '---',
    '',
    `# ${episode.title}`,
    '',
    `**Feed:** ${feed?.title || 'Subscribed Feed'}${episode.author ? ` · **Author:** ${episode.author}` : ''} · **Date:** ${pubDate}`,
    '',
  ].filter((l) => l !== '');

  if (episode.aiTakeaways) {
    lines.push('', '## AI Key Takeaways', '', episode.aiTakeaways.summary, '');
    for (const kp of episode.aiTakeaways.keyPoints) {
      lines.push(`- ${kp}`);
    }
    lines.push('', `> **Reflection Prompt:** ${episode.aiTakeaways.reflectionPrompt}`);
  }

  if (episode.summaryText) {
    lines.push('', '## Show Notes / Summary', '', episode.summaryText);
  }

  if (episode.cachedTranscript && episode.cachedTranscript.length > 0) {
    lines.push('', '## Transcript Excerpt', '');
    for (const cue of episode.cachedTranscript.slice(0, 120)) {
      const m = Math.floor(cue.startSec / 60);
      const s = Math.floor(cue.startSec % 60);
      const ts = `${m}:${String(s).padStart(2, '0')}`;
      lines.push(`- **[${ts}]**${cue.speaker ? ` *${cue.speaker}*: ` : ' '}${cue.text}`);
    }
  }

  return lines.join('\n');
}
