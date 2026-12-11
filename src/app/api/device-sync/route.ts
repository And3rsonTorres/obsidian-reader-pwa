import { NextRequest, NextResponse } from 'next/server';
import { applyApiSecurityHeaders, enforceFetchMetadata } from '@/lib/security/apiGuard';

const RETIRED_PAYLOAD = {
  error:
    'The ephemeral /api/device-sync relay has been retired in v0.3.0. Pair devices directly using self-contained AES-256-GCM encrypted QR codes / #sync= Magic Links (OBSYNC2_) with the built-in scanner.',
  mode: 'byok',
  retired: true,
};

export async function GET(request: NextRequest) {
  const blocked = enforceFetchMetadata(request);
  if (blocked) return blocked;
  return applyApiSecurityHeaders(NextResponse.json(RETIRED_PAYLOAD, { status: 410 }));
}

export async function POST(request: NextRequest) {
  const blocked = enforceFetchMetadata(request);
  if (blocked) return blocked;
  return applyApiSecurityHeaders(NextResponse.json(RETIRED_PAYLOAD, { status: 410 }));
}
