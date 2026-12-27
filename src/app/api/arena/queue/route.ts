import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { arenaJoinQueue, arenaLeaveQueue, arenaQueueStatus } from '@/lib/arena';
import { getCurrentUser, isSameOriginRequest } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** GET /api/arena/queue — heartbeat while searching; returns a match when paired or when the AI steps in. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Sign in to search for live players.' }, { status: 401, headers: NO_STORE });
  }
  try {
    const data = await arenaQueueStatus(user);
    return NextResponse.json({ data }, { headers: NO_STORE });
  } catch (error) {
    console.error('[api/arena/queue GET]', error);
    return NextResponse.json({ error: 'Matchmaking had a problem. Try again.' }, { status: 500, headers: NO_STORE });
  }
}

/** POST /api/arena/queue — join the live queue (signed-in players only). */
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Sign in to search for live players.' }, { status: 401, headers: NO_STORE });
  }
  try {
    const data = await arenaJoinQueue(user);
    return NextResponse.json({ data }, { headers: NO_STORE });
  } catch (error) {
    console.error('[api/arena/queue POST]', error);
    return NextResponse.json({ error: 'Matchmaking had a problem. Try again.' }, { status: 500, headers: NO_STORE });
  }
}

/** DELETE /api/arena/queue — leave the live queue. */
export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ data: { ok: true } }, { headers: NO_STORE });
  try {
    await arenaLeaveQueue(user.id);
    return NextResponse.json({ data: { ok: true } }, { headers: NO_STORE });
  } catch (error) {
    console.error('[api/arena/queue DELETE]', error);
    return NextResponse.json({ error: 'Could not leave the queue.' }, { status: 500, headers: NO_STORE });
  }
}
