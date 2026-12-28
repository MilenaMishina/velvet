import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isValidUsername, normalizeUsername, usernameTaken } from '@/lib/accounts';

export const dynamic = 'force-dynamic';

/** GET /api/profile/username?u=handle — live availability check for the signup + profile forms. */
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('u') || '';
  const username = normalizeUsername(raw);
  if (!isValidUsername(username)) {
    return NextResponse.json(
      { data: { username, available: false, reason: 'Use 3-20 lowercase letters, numbers or underscores.' } },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const taken = await usernameTaken(username).catch(() => false);
  return NextResponse.json(
    { data: { username, available: !taken, reason: taken ? 'That username is already taken.' : '' } },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
