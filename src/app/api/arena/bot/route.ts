import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { arenaStartBot } from '@/lib/arena';
import { getCurrentUser, isSameOriginRequest } from '@/lib/auth';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

/** POST /api/arena/bot — start a Jiggle Duel against the AI rival right away. Guests are welcome. */
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403, headers: NO_STORE });
  }
  let guestName = '';
  try {
    const body = (await request.json()) as { name?: unknown };
    if (typeof body?.name === 'string') guestName = body.name.trim().slice(0, 24);
  } catch { /* empty body is fine */ }
  const user = await getCurrentUser();
  try {
    const data = await arenaStartBot(user ? { id: user.id, displayName: user.displayName } : null, guestName || 'Guest');
    return NextResponse.json({ data }, { headers: NO_STORE });
  } catch (error) {
    console.error('[api/arena/bot]', error);
    return NextResponse.json({ error: 'The AI rival is warming up. Try again in a moment.' }, { status: 500, headers: NO_STORE });
  }
}
