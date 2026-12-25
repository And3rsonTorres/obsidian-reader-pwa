import { NextRequest, NextResponse } from 'next/server';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  enforceFetchMetadata,
  getClientIp,
} from '@/lib/security/apiGuard';
import { readResponsePrefix, readResponseWithLimit, safePublicFetch } from '@/lib/rss/ssrfGuard';
import {
  DEFAULT_EPISODES_PER_FEED_CAP,
  discoverFeedUrlsFromHtml,
  extractCleanArticleText,
  parseRssOrAtomFeed,
  parseTranscriptText,
} from '@/lib/rss/rssParser';

export const runtime = 'nodejs';

const MAX_FEED_BYTES = 4 * 1024 * 1024; // 4 MB XML/HTML prefix ceiling (newest 50 items live at top)
const MAX_TRANSCRIPT_BYTES = 2 * 1024 * 1024; // 2 MB VTT/SRT ceiling
const MAX_ARTICLE_BYTES = 2 * 1024 * 1024; // 2 MB HTML ceiling
const MAX_AUDIO_BYTES = 20 * 1024 * 1024; // 20 MB offline audio / transcription proxy ceiling

type RssProxyMode = 'feed' | 'transcript' | 'article' | 'audio';

function jsonError(message: string, status: number, extraHeaders?: Record<string, string>) {
  const res = NextResponse.json({ error: message }, { status });
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.headers.set(k, v);
    }
  }
  return applyApiSecurityHeaders(res);
}

export async function POST(request: NextRequest) {
  const blocked = enforceFetchMetadata(request);
  if (blocked) return blocked;

  const ip = getClientIp(request);
  const rl = checkRateLimit('rss_proxy', ip, 45, 60_000);
  if (!rl.allowed) {
    return jsonError('Too many RSS requests. Please wait a moment and try again.', 429, {
      'Retry-After': String(rl.retryAfterSec),
    });
  }

  let body: { mode?: unknown; url?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonError('Invalid JSON request body.', 400);
  }

  const mode = (typeof body.mode === 'string' ? body.mode.trim().toLowerCase() : 'feed') as RssProxyMode;
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';

  if (!rawUrl || rawUrl.length > 2048) {
    return jsonError('Please provide a valid HTTPS URL.', 400);
  }
  if (!['feed', 'transcript', 'article', 'audio'].includes(mode)) {
    return jsonError('Unsupported RSS proxy mode.', 400);
  }

  try {
    if (mode === 'feed') {
      const { response, finalUrl } = await safePublicFetch(rawUrl, {
        accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.5',
        timeoutMs: 15_000,
      });

      if (!response.ok) {
        return jsonError(`Upstream site responded with HTTP ${response.status}.`, 502);
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const bytes = await readResponsePrefix(response, MAX_FEED_BYTES);
      const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      const looksLikeFeed =
        /<rss[\s>]/i.test(text) ||
        /<feed[\s>]/i.test(text) ||
        /<rdf:RDF[\s>]/i.test(text) ||
        contentType.includes('rss') ||
        contentType.includes('atom') ||
        contentType.includes('xml');

      if (!looksLikeFeed) {
        const discovered = discoverFeedUrlsFromHtml(text, finalUrl);
        if (discovered.length === 0) {
          return jsonError(
            'No RSS or Atom feed was found at that website. Try pasting the direct .rss / .xml feed URL.',
            422
          );
        }

        const discoveredUrl = discovered[0];
        const feedFetch = await safePublicFetch(discoveredUrl, {
          accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.5',
          timeoutMs: 15_000,
        });
        if (!feedFetch.response.ok) {
          return jsonError(`Discovered feed responded with HTTP ${feedFetch.response.status}.`, 502);
        }
        const feedBytes = await readResponsePrefix(feedFetch.response, MAX_FEED_BYTES);
        const feedXml = new TextDecoder('utf-8', { fatal: false }).decode(feedBytes);
        const parsed = parseRssOrAtomFeed(feedXml, feedFetch.finalUrl, DEFAULT_EPISODES_PER_FEED_CAP);

        return applyApiSecurityHeaders(
          NextResponse.json({
            feed: { ...parsed.feed, siteUrl: parsed.feed.siteUrl || finalUrl },
            episodes: parsed.episodes,
            discoveredFromUrl: finalUrl,
          })
        );
      }

      const parsed = parseRssOrAtomFeed(text, finalUrl, DEFAULT_EPISODES_PER_FEED_CAP);
      return applyApiSecurityHeaders(
        NextResponse.json({
          feed: parsed.feed,
          episodes: parsed.episodes,
        })
      );
    }

    if (mode === 'transcript') {
      const { response } = await safePublicFetch(rawUrl, {
        accept: 'text/vtt, application/srt, text/plain, application/json, */*;q=0.5',
        timeoutMs: 15_000,
      });
      if (!response.ok) {
        return jsonError(`Transcript host responded with HTTP ${response.status}.`, 502);
      }
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const bytes = await readResponseWithLimit(response, MAX_TRANSCRIPT_BYTES);
      const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      const cues = parseTranscriptText(text, contentType);
      return applyApiSecurityHeaders(NextResponse.json({ cues }));
    }

    if (mode === 'article') {
      const { response } = await safePublicFetch(rawUrl, {
        accept: 'text/html, application/xhtml+xml, text/plain;q=0.8',
        timeoutMs: 15_000,
      });
      if (!response.ok) {
        return jsonError(`Article host responded with HTTP ${response.status}.`, 502);
      }
      const bytes = await readResponseWithLimit(response, MAX_ARTICLE_BYTES);
      const html = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      const extracted = extractCleanArticleText(html);
      return applyApiSecurityHeaders(NextResponse.json(extracted));
    }

    // mode === 'audio' (size-capped offline download / BYOK transcription proxy)
    const { response } = await safePublicFetch(rawUrl, {
      accept: 'audio/*, application/octet-stream;q=0.5',
      timeoutMs: 25_000,
    });
    if (!response.ok) {
      return jsonError(`Audio host responded with HTTP ${response.status}.`, 502);
    }
    const contentType = (response.headers.get('content-type') || 'audio/mpeg').split(';')[0].trim().toLowerCase();
    if (!contentType.startsWith('audio/') && contentType !== 'application/octet-stream') {
      return jsonError('Target URL did not return an audio file.', 422);
    }
    const bytes = await readResponseWithLimit(response, MAX_AUDIO_BYTES);
    const outRes = new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        'Content-Type': contentType.startsWith('audio/') ? contentType : 'audio/mpeg',
        'Content-Length': String(bytes.byteLength),
      },
    });
    return applyApiSecurityHeaders(outRes);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch remote RSS resource.';
    const status =
      message.includes('Only HTTPS') ||
      message.includes('Invalid URL') ||
      message.includes('not permitted') ||
      message.includes('private or reserved') ||
      message.includes('embedded credentials')
        ? 400
        : message.includes('exceeds maximum allowed size')
          ? 413
          : 502;
    return jsonError(message, status);
  }
}
