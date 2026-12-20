# Security Policy

## Security Model (Pure BYOK & Local-First)

Lunaris & Solis operate in **Pure BYOK (Bring Your Own Key)** mode:

- **Zero shared server secrets:** Cloud database sync and optional Google Gemini features require the user's own credentials configured inside browser Settings. Server-managed Turso proxy access (`/api/vault-sync`) and the ephemeral relay (`/api/device-sync`) are disabled. Plaintext `OBSYNC1_` handoffs are retired; device pairing uses encrypted `OBSYNC2_` tokens with mandatory expiration.
- **Client-side encryption:** Synced notes, book records, binary book chunks, highlights, habit logs, Solis writing state, and `OBSYNC2_` device-pairing QR/Magic Link payloads are encrypted in the browser with Web Crypto **AES-256-GCM** using **PBKDF2-HMAC-SHA256** (`600,000` iterations on v2 payloads and v2 chunks with backward v1 decrypt support, random 128-bit salts, and fresh 96-bit IVs).
- **Zero-network import by default:** External cover/metadata lookup (Open Library / iTunes) is **OFF by default** (opt-in toggle in Settings, or on-demand *Get Cover Only* / *Search All* in Thumbnail & Metadata).
- **Sanitized HTML rendering:** Untrusted EPUB XHTML and Markdown previews are sanitized via the native browser Sanitizer API (`Element.prototype.setHTML()`) with a lazy-loaded DOMPurify fallback, alongside parse-time DOM pruning and ZIP archive entry/size limits.
- **Browser & transport isolation:** HTML routes use dynamic SSR with a per-request cryptographic nonce (`src/proxy.ts`) enforcing `script-src 'self' 'nonce-…' 'strict-dynamic'` (zero `'unsafe-inline'` in `script-src`, boot script externalized to `/boot-init.js`), alongside `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy: camera=(self), geolocation=(), microphone=(), payment=()`, and Fetch Metadata `Sec-Fetch-Site` checks on API routes.

## Supported Versions

Only the latest deployment on the `main` branch receives security fixes.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for suspected security vulnerabilities.

Instead, report vulnerabilities privately through GitHub's **Security Advisories** (*Security → Report a vulnerability*) on this repository with:

1. A clear description of the vulnerability and affected file(s) or route(s).
2. Steps to reproduce or a minimal non-destructive proof of concept.
3. Expected impact and any suggested mitigation.

You can expect an acknowledgment within 5 business days and a coordinated disclosure timeline once verified.
