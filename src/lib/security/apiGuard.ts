import { NextRequest, NextResponse } from 'next/server';

interface RateBucketEntry {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucketEntry>();
const MAX_TRACKED_KEYS = 2000;

/**
 * Applies Fetch Metadata Vary + strict CORP / no-store headers on API responses.
 */
export function applyApiSecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set('Vary', 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
  res.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

/**
 * Enforces Fetch Metadata resource isolation (accepts same-origin and direct non-browser/none requests;
 * rejects cross-site and same-site subdomain requests before any business logic runs).
 */
export function enforceFetchMetadata(request: NextRequest): NextResponse | null {
  const site = (request.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  if (!site) return null; // Non-browser or legacy client
  if (site === 'same-origin' || site === 'none') return null;

  const res = NextResponse.json(
    { error: 'Cross-site requests to this endpoint are forbidden.' },
    { status: 403 }
  );
  return applyApiSecurityHeaders(res);
}

/**
 * Extracts best-effort client IP for per-instance sliding-window rate limiting.
 */
export function getClientIp(request: NextRequest): string {
  // Prefer platform-set edge headers that cannot be spoofed by untrusted clients.
  const vercelIp = request.headers.get('x-vercel-forwarded-for')?.split(',').pop()?.trim();
  if (vercelIp) return vercelIp;
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    // Take the rightmost entry (appended by the trusted reverse proxy), not the spoofable leftmost.
    const parts = xff.split(',').map((s) => s.trim()).filter(Boolean);
    const rightmost = parts[parts.length - 1];
    if (rightmost) return rightmost;
  }
  return 'unknown';
}

/**
 * Sliding-window in-memory rate limiter (defense-in-depth for warm serverless instances).
 */
export function checkRateLimit(
  namespace: string,
  clientKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const key = `${namespace}:${clientKey}`;

  if (rateBuckets.size > MAX_TRACKED_KEYS) {
    for (const [k, v] of rateBuckets.entries()) {
      const fresh = v.timestamps.filter((t) => now - t < windowMs);
      if (fresh.length === 0) rateBuckets.delete(k);
      else v.timestamps = fresh;
    }
  }

  const entry = rateBuckets.get(key) || { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => now - t < windowMs);

  if (entry.timestamps.length >= maxRequests) {
    const oldest = entry.timestamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateBuckets.set(key, entry);
    return { allowed: false, retryAfterSec };
  }

  entry.timestamps.push(now);
  rateBuckets.set(key, entry);
  return { allowed: true, retryAfterSec: 0 };
}

/**
 * Strictly validates a caller-supplied Google Gemini API key (Pure BYOK mode).
 */
export function validateByokGeminiKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 20 || trimmed.length > 256) return null;
  if (/[\s\r\n]/.test(trimmed)) return null;
  return trimmed;
}
