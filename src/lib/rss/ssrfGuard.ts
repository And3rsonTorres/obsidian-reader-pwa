import dns from 'node:dns/promises';
import net from 'node:net';

export const MAX_RSS_REDIRECTS = 5;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  return value >>> 0;
}

function inIpv4Cidr(ipInt: number, base: string, prefixLen: number): boolean {
  const baseInt = ipv4ToInt(base);
  if (baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

/**
 * Returns true if the IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, CGNAT, multicast, or reserved range that must never be reached by SSRF.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;

  const ipVersion = net.isIP(ip);
  if (ipVersion === 4) {
    const ipInt = ipv4ToInt(ip);
    if (ipInt === null) return true;
    return (
      inIpv4Cidr(ipInt, '0.0.0.0', 8) || // Current network
      inIpv4Cidr(ipInt, '10.0.0.0', 8) || // RFC 1918
      inIpv4Cidr(ipInt, '100.64.0.0', 10) || // CGNAT
      inIpv4Cidr(ipInt, '127.0.0.0', 8) || // Loopback
      inIpv4Cidr(ipInt, '169.254.0.0', 16) || // Link-local / Cloud metadata
      inIpv4Cidr(ipInt, '172.16.0.0', 12) || // RFC 1918
      inIpv4Cidr(ipInt, '192.0.0.0', 24) || // IETF protocol
      inIpv4Cidr(ipInt, '192.0.2.0', 24) || // TEST-NET-1
      inIpv4Cidr(ipInt, '192.168.0.0', 16) || // RFC 1918
      inIpv4Cidr(ipInt, '198.18.0.0', 15) || // Benchmarking
      inIpv4Cidr(ipInt, '198.51.100.0', 24) || // TEST-NET-2
      inIpv4Cidr(ipInt, '203.0.113.0', 24) || // TEST-NET-3
      inIpv4Cidr(ipInt, '224.0.0.0', 4) || // Multicast
      inIpv4Cidr(ipInt, '240.0.0.0', 4) // Reserved / Broadcast
    );
  }

  if (ipVersion === 6) {
    // Handle IPv4-mapped IPv6 (e.g., ::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) {
        return isPrivateOrReservedIp(mapped);
      }
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
          return isPrivateOrReservedIp(v4);
        }
      }
      return true;
    }

    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // Unique local (fc00::/7)
    if (/^fe[89ab]/.test(ip)) return true; // Link-local (fe80::/10)
    if (ip.startsWith('ff')) return true; // Multicast
    if (ip.startsWith('2001:db8:')) return true; // Documentation
    if (ip.startsWith('100::')) return true; // Discard
    return false;
  }

  return true;
}

/**
 * Validates that a user-provided URL is strictly HTTPS, has no embedded credentials,
 * uses port 443 (default), and resolves exclusively to public routable IPs.
 */
export async function validateSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS URLs are permitted.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not permitted.');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error('Non-standard ports are not permitted.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Private or internal hostnames are not permitted.');
  }

  // Direct IP literal check
  const bareHost = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
  if (net.isIP(bareHost)) {
    if (isPrivateOrReservedIp(bareHost)) {
      throw new Error('Private or reserved IP addresses are not permitted.');
    }
    return parsed;
  }

  // DNS resolution check: every resolved address must be public
  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(bareHost, { all: true, verbatim: true });
  } catch {
    throw new Error('Could not resolve target hostname.');
  }

  if (!records.length) {
    throw new Error('Target hostname returned no DNS records.');
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('Target hostname resolves to a private or reserved IP address.');
    }
  }

  return parsed;
}

export interface SafeFetchResult {
  response: Response;
  finalUrl: string;
}

/**
 * Performs an SSRF-safe HTTPS fetch, manually following redirects (up to MAX_RSS_REDIRECTS)
 * and re-validating every redirect hop against private/reserved IP ranges.
 */
export async function safePublicFetch(
  initialUrl: string,
  options: {
    accept?: string;
    timeoutMs?: number;
    maxRedirects?: number;
  } = {}
): Promise<SafeFetchResult> {
  const maxRedirects = options.maxRedirects ?? MAX_RSS_REDIRECTS;
  const timeoutMs = options.timeoutMs ?? 15_000;
  let currentUrl = (await validateSafePublicUrl(initialUrl)).toString();

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'LunarisSolisRSS/0.7.0 (+https://lunaris-reader.vercel.app)',
          Accept: options.accept || 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html, */*;q=0.8',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('Upstream redirect missing Location header.');
      }
      if (hop === maxRedirects) {
        throw new Error('Too many upstream redirects.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = (await validateSafePublicUrl(nextUrl)).toString();
      continue;
    }

    return { response, finalUrl: currentUrl };
  }

  throw new Error('Too many upstream redirects.');
}

/**
 * Reads a Response body with a strict byte ceiling so large upstream payloads cannot exhaust memory.
 */
export async function readResponseWithLimit(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declaredLength = Number(response.headers.get('content-length') || '0');
  if (declaredLength > maxBytes) {
    throw new Error(`Upstream payload exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`);
  }

  if (!response.body) {
    return new Uint8Array(0);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error(`Upstream payload exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`);
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

/**
 * Reads up to maxBytes from a Response stream and cleanly cancels the remainder.
 * Ideal for huge historical podcast RSS feeds (10+ MB) where the newest 50 items sit at the top.
 */
export async function readResponsePrefix(response: Response, maxBytes: number): Promise<Uint8Array> {
  if (!response.body) {
    return new Uint8Array(0);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    const remaining = maxBytes - total;
    if (value.byteLength >= remaining) {
      chunks.push(value.subarray(0, remaining));
      total += remaining;
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}
