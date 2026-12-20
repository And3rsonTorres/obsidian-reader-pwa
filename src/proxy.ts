import { NextRequest, NextResponse } from 'next/server';

/**
 * Next.js 16 Proxy: generates a fresh cryptographic nonce on every HTML navigation
 * and enforces a strict nonce + 'strict-dynamic' Content-Security-Policy with
 * zero 'unsafe-inline' in script-src.
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';

  const cspHeader = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data: https://covers.openlibrary.org https://*.mzstatic.com",
    "font-src 'self' data:",
    "media-src 'self' blob: data:",
    "worker-src 'self' blob:",
    "connect-src 'self' blob: https://*.turso.io wss://*.turso.io https://openlibrary.org https://covers.openlibrary.org https://itunes.apple.com https://generativelanguage.googleapis.com",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', cspHeader);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set('Content-Security-Policy', cspHeader);

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all HTML document routes, excluding API routes, static bundles,
     * service worker, icons, vendor polyfills, and manifest files.
     */
    {
      source:
        '/((?!api|_next/static|_next/image|favicon.ico|sw\\.js|boot-init\\.js|pdf\\.worker\\.min\\.mjs|manifest\\.webmanifest|writer-manifest\\.webmanifest|icons/|vendor/).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
