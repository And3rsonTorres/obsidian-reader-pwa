#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
const expectedSwCache = `lunaris-solis-v${pkg.version}`;

const HOSTS = [
  { name: 'Lunaris', url: 'https://lunaris-reader.vercel.app', manifest: '/manifest.webmanifest' },
  { name: 'Solis', url: 'https://solis-writer.vercel.app', manifest: '/writer-manifest.webmanifest' },
];

async function verifyHost({ name, url, manifest }) {
  const [r1, r2] = await Promise.all([fetch(`${url}/`), fetch(`${url}/`)]);
  assert.equal(r1.status, 200, `${name} / expected 200, got ${r1.status}`);

  const csp1 = r1.headers.get('content-security-policy') || '';
  const csp2 = r2.headers.get('content-security-policy') || '';
  const n1 = (csp1.match(/nonce-([A-Za-z0-9+/=_-]+)/) || [])[1];
  const n2 = (csp2.match(/nonce-([A-Za-z0-9+/=_-]+)/) || [])[1];
  assert.ok(n1 && n2 && n1 !== n2, `${name} expected unique per-request CSP nonces`);

  const scriptSrc = (csp1.match(/script-src[^;]*/) || [''])[0];
  assert.ok(!scriptSrc.includes('unsafe-inline'), `${name} script-src must not contain unsafe-inline`);

  const html = await r1.text();
  const title = (html.match(/<title>([^<]+)<\/title>/i) || [])[1] || '';
  assert.ok(!/obsidian/i.test(title), `${name} title still contains legacy Obsidian branding: ${title}`);

  const [swRes, bootRes, manifestRes, gemGetRes] = await Promise.all([
    fetch(`${url}/sw.js`),
    fetch(`${url}/boot-init.js`),
    fetch(`${url}${manifest}`),
    fetch(`${url}/api/gemini`),
  ]);

  assert.equal(swRes.status, 200, `${name} /sw.js expected 200`);
  const swText = await swRes.text();
  assert.ok(swText.includes(expectedSwCache), `${name} /sw.js missing expected cache ${expectedSwCache}`);

  assert.equal(bootRes.status, 200, `${name} /boot-init.js expected 200`);
  const bootText = await bootRes.text();
  assert.ok(bootText.includes('midnight-slate') && bootText.includes('eclipse-oled'), `${name} /boot-init.js missing theme migration`);

  assert.equal(manifestRes.status, 200, `${name} ${manifest} expected 200`);
  const gemGet = await gemGetRes.json();
  assert.equal(gemGet.mode, 'byok', `${name} /api/gemini expected pure BYOK mode`);
  assert.equal(gemGet.model, 'gemini-4-hydrogen', `${name} /api/gemini expected gemini-4-hydrogen`);

  const [gemPost, ttsPost, trPost, ssrfRes, crossSiteRes, devSyncRes] = await Promise.all([
    fetch(`${url}/api/gemini`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }),
    fetch(`${url}/api/gemini/tts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }),
    fetch(`${url}/api/gemini/transcribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }),
    fetch(`${url}/api/rss`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'feed', url: 'https://169.254.169.254/latest/meta-data/' }),
    }),
    fetch(`${url}/api/rss`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' },
      body: JSON.stringify({ mode: 'feed', url: 'https://example.com/feed.xml' }),
    }),
    fetch(`${url}/api/device-sync`),
  ]);

  assert.deepEqual(
    [gemPost.status, ttsPost.status, trPost.status],
    [401, 401, 401],
    `${name} Gemini routes must reject missing BYOK keys with 401`
  );
  assert.equal(ssrfRes.status, 400, `${name} /api/rss must block metadata SSRF with 400`);
  assert.equal(crossSiteRes.status, 403, `${name} /api/rss must block cross-site requests with 403`);
  assert.equal(devSyncRes.status, 410, `${name} /api/device-sync must remain retired (410)`);

  console.log(`✓ ${name} (${url}) — CSP nonces, SW ${expectedSwCache}, BYOK 401s, SSRF 400, cross-site 403, retired 410 all PASS`);
}

(async () => {
  for (const host of HOSTS) {
    await verifyHost(host);
  }
  console.log('\nALL LIVE PRODUCTION SMOKE CHECKS PASSED');
})().catch((err) => {
  console.error('LIVE SMOKE TEST FAILED:', err);
  process.exit(1);
});
