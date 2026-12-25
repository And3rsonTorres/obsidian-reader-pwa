import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  discoverFeedUrlsFromHtml,
  exportOpml,
  extractCleanArticleText,
  mergeAndPruneFeedEpisodes,
  mergeRssSyncState,
  parseOpml,
  parseRssOrAtomFeed,
  parseTranscriptText,
  sanitizeShowNotesHtml,
} from '@/lib/rss/rssParser';
import { isPrivateOrReservedIp } from '@/lib/rss/ssrfGuard';
import { buildSegmentsFromWordInfo, buildTtsInteractionsPayload } from '@/lib/ai/geminiHelpers';
import { normalizeWorkspaceTheme } from '@/types/workspace';
import { getNotificationDiagnostics } from '@/lib/notifications/notificationEngine';
import { filterSpoilerFreeHighlights } from '@/lib/audio/podcastScriptService';
import type { Book, BookHighlight } from '@/types/book';

const repoRoot = process.cwd();
let passed = 0;

function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`✓ ${name}`);
}

// 1. Version & Service Worker Cache Parity (prevents silent drift on releases)
test('package.json version matches public/sw.js CACHE_VERSION and changelog.ts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as { version: string };
  const sw = fs.readFileSync(path.join(repoRoot, 'public/sw.js'), 'utf8');
  const changelog = fs.readFileSync(path.join(repoRoot, 'src/lib/pwa/changelog.ts'), 'utf8');

  const expectedCache = `lunaris-solis-v${pkg.version}`;
  assert.ok(
    sw.includes(`const CACHE_VERSION = '${expectedCache}';`),
    `Expected public/sw.js CACHE_VERSION to be '${expectedCache}'`
  );
  assert.ok(
    changelog.includes(`'${pkg.version}'`),
    `Expected src/lib/pwa/changelog.ts to reference version '${pkg.version}'`
  );
});

// 2. Theme Backward Compatibility (obsidian-* -> celestial palette)
test('normalizeWorkspaceTheme & boot-init.js migrate legacy obsidian-* theme IDs', () => {
  assert.equal(normalizeWorkspaceTheme('obsidian-dark'), 'midnight-slate');
  assert.equal(normalizeWorkspaceTheme('obsidian-oled'), 'eclipse-oled');
  assert.equal(normalizeWorkspaceTheme('midnight-slate'), 'midnight-slate');
  assert.equal(normalizeWorkspaceTheme('eclipse-oled'), 'eclipse-oled');
  assert.equal(normalizeWorkspaceTheme('solis-light'), 'solis-light');
  assert.equal(normalizeWorkspaceTheme('unknown-theme', 'lunaris-dark'), 'lunaris-dark');

  const bootJs = fs.readFileSync(path.join(repoRoot, 'public/boot-init.js'), 'utf8');
  assert.ok(bootJs.includes("'obsidian-dark': 'midnight-slate'"));
  assert.ok(bootJs.includes("'obsidian-oled': 'eclipse-oled'"));
});

// 3. RSS 2.0 + iTunes + Podcasting 2.0 + Atom + HTML Discovery + XSS Sanitizer
test('RSS/Atom parser, HTML feed auto-discovery, article extractor & XSS sanitizer', () => {
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:podcast="https://podcastindex.org/namespace/1.0">
  <channel>
    <title>Test Daily Podcast</title>
    <item>
      <title>Episode 1</title>
      <guid>ep-1</guid>
      <pubDate>Tue, 22 Dec 2026 10:30:00 +0000</pubDate>
      <itunes:duration>520</itunes:duration>
      <enclosure url="https://cdn.example.com/audio.mp3" length="4220483" type="audio/mpeg" />
      <description><![CDATA[<p>Safe <script>alert(1)</script><a href="javascript:evil()">bad</a><a href="https://example.com/ok">ok</a></p>]]></description>
      <podcast:transcript url="https://cdn.example.com/tr.vtt" type="text/vtt" language="en" />
    </item>
  </channel>
</rss>`;
  const parsed = parseRssOrAtomFeed(rss, 'https://cdn.example.com/podcast.rss');
  assert.equal(parsed.feed.kind, 'podcast');
  assert.equal(parsed.episodes[0].durationSec, 520);
  assert.equal(parsed.episodes[0].transcriptLinks?.[0]?.url, 'https://cdn.example.com/tr.vtt');
  assert.ok(!parsed.episodes[0].showNotesHtml?.includes('<script'));
  assert.ok(!parsed.episodes[0].showNotesHtml?.includes('javascript:'));

  const html = `<html><head><title>Blog</title><link rel="alternate" type="application/rss+xml" href="/feed.xml" /></head><body><nav>Skip</nav><article><p>Essay text.</p></article></body></html>`;
  assert.deepEqual(discoverFeedUrlsFromHtml(html, 'https://blog.example.com/about'), ['https://blog.example.com/feed.xml']);
  assert.ok(extractCleanArticleText(html).text.includes('Essay text.'));
  assert.ok(!sanitizeShowNotesHtml('<img src=x onerror=alert(1)><p>Clean</p>').includes('onerror'));
});

// 4. WebVTT / SRT Transcripts, OPML Round-Trip, 50-Episode Cap & LWW Merge
test('WebVTT/SRT transcripts, OPML export/import, 50-cap pruner & Turso LWW merge', () => {
  const vttCues = parseTranscriptText('WEBVTT\n\n00:00:01.000 --> 00:00:04.500\n<v Host>Welcome.', 'text/vtt');
  assert.equal(vttCues.length, 1);
  assert.equal(vttCues[0].speaker, 'Host');

  const srtCues = parseTranscriptText('1\n00:01:02,500 --> 00:01:06,000\nHello.', 'application/srt');
  assert.equal(srtCues[0].startSec, 62.5);

  const opml = exportOpml([
    { id: 'f1', feedUrl: 'https://example.com/podcast.rss', title: 'Show', kind: 'podcast', autoRefresh: true, createdAt: 1, updatedAt: 1 },
  ]);
  assert.equal(parseOpml(opml)[0].feedUrl, 'https://example.com/podcast.rss');

  const pinned = { id: 'old_pin', feedId: 'f1', guid: 'old', title: 'Pinned', pubDateMs: 1000, summaryText: '', bookmarked: true, updatedAt: 1000 };
  const fresh60 = Array.from({ length: 60 }, (_, i) => ({
    id: `ep_${i}`,
    feedId: 'f1',
    guid: `g_${i}`,
    title: `Ep ${i}`,
    pubDateMs: 10_000 + i * 1000,
    summaryText: '',
    updatedAt: 10_000 + i * 1000,
  }));
  const pruned = mergeAndPruneFeedEpisodes([pinned], fresh60, 50);
  assert.equal(pruned.length, 51);
  assert.ok(pruned.some((e) => e.id === 'old_pin'));

  const merged = mergeRssSyncState(
    { feeds: [], progress: {}, deletedFeedIds: { f_del: 500 } },
    { feeds: [{ id: 'f_del', feedUrl: 'https://x.com/rss', title: 'X', kind: 'podcast', autoRefresh: true, createdAt: 100, updatedAt: 200 }], progress: {} }
  );
  assert.equal(merged.feeds.length, 0);
});

// 5. SSRF Private/Reserved IP Blocklist
test('SSRF guard blocks private, loopback, link-local, metadata & IPv6 ULA ranges', () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', '::ffff:127.0.0.1', 'fc00::1', 'fe80::1']) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected ${ip} blocked`);
  }
  assert.equal(isPrivateOrReservedIp('1.1.1.1'), false);
});

// 6. Gemini Interactions API TTS & UTF-8 Transcribe Helpers
test('Gemini 3.8 multi-speaker TTS payload & UTF-8 byte-offset word_info slicer', () => {
  const payload = buildTtsInteractionsPayload(
    [
      { speaker: 'Host A', voice: 'Kore', text: 'Hello world.' },
      { speaker: 'Host B', voice: 'Puck', text: 'Great insight!' },
    ],
    new Set(['Kore', 'Puck'])
  );
  assert.equal(payload.speechConfig.length, 2);
  assert.equal(payload.input.length, 2);

  const text = 'Café — naïve';
  const cafeBytes = Buffer.byteLength('Café', 'utf8');
  const dashStart = Buffer.byteLength('Café — ', 'utf8');
  const totalBytes = Buffer.byteLength(text, 'utf8');
  const segs = buildSegmentsFromWordInfo(
    text,
    [
      { type: 'word_info', start_index: 0, end_index: cafeBytes, start_offset: '0s', end_offset: '1s', speaker_id: 'spk:0' },
      { type: 'word_info', start_index: dashStart, end_index: totalBytes, start_offset: '1.2s', end_offset: '2.5s', speaker_id: 'spk:1' },
    ],
    0,
    5
  );
  assert.equal(segs.length, 2);
  assert.equal(segs[0].text, 'Café');
  assert.equal(segs[1].text, 'naïve');
});

// 7. Notification Diagnostics & Spoiler-Free Highlight Cap
test('Notification diagnostics & spoiler-free highlight capping', () => {
  const quiet = getNotificationDiagnostics(
    { enabled: true, quietHoursEnabled: true, quietStart: '22:00', quietEnd: '08:00' },
    new Date('2026-12-25T23:30:00')
  );
  assert.equal(quiet.inQuietHours, true);

  const mockBook = {
    id: 'b1',
    title: 'Test Book',
    author: 'Author',
    format: 'pdf',
    currentPage: 50,
    totalPages: 200,
    progress: 0.25,
    addedAt: 1,
  } as Book;
  const mockHighlights = [
    { id: 'h1', bookId: 'b1', text: 'Safe highlight', pageNumber: 42, color: 'yellow', createdAt: 1 },
    { id: 'h2', bookId: 'b1', text: 'Spoiler highlight', pageNumber: 120, color: 'yellow', createdAt: 2 },
  ] as BookHighlight[];
  const filtered = filterSpoilerFreeHighlights(mockBook, mockHighlights);
  assert.equal(filtered.allowed.length, 1);
  assert.equal(filtered.allowed[0].id, 'h1');
});

console.log(`\nALL ${passed} CORE TESTS PASSED`);
