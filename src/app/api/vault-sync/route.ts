import { NextRequest, NextResponse } from 'next/server';
import { applyApiSecurityHeaders, enforceFetchMetadata } from '@/lib/security/apiGuard';

/**
 * Pure BYOK (Bring Your Own Key) mode:
 * Server-managed Turso database credentials are disabled so no unauthenticated
 * caller can read, overwrite, or delete a shared cloud database.
 * Clients connect directly from the browser to their own Turso LibSQL database
 * using their personal URL, token, and AES-256-GCM passphrase.
 */
export async function GET(request: NextRequest) {
  const blocked = enforceFetchMetadata(request);
  if (blocked) return blocked;

  return applyApiSecurityHeaders(
    NextResponse.json({
      configured: false,
      mode: 'byok',
    })
  );
}

export async function POST(request: NextRequest) {
  const blocked = enforceFetchMetadata(request);
  if (blocked) return blocked;

  return applyApiSecurityHeaders(
    NextResponse.json(
      {
        error:
          'Server-managed cloud sync is disabled (Pure BYOK mode). Configure your personal Turso Database URL, Auth Token, and Encryption Passphrase in Settings.',
        mode: 'byok',
      },
      { status: 403 }
    )
  );
}
