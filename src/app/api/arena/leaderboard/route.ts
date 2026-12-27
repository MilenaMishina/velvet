import { NextResponse } from 'next/server';

import { arenaLeaderboard, arenaUserStats } from '@/lib/arena';
import { getCurrentUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

/** GET /api/arena/leaderboard — top duelists, the caller's own record and how many players are searching. */
export async function GET() {
  try {
    const user = await getCurrentUser().catch(() => null);
    const [board, me] = await Promise.all([
      arenaLeaderboard(10),
      user ? arenaUserStats(user.id).catch(() => null) : Promise.resolve(null),
    ]);
    return NextResponse.json({ data: { top: board.top, me, online: board.online } }, { headers: NO_STORE });
  } catch (error) {
    console.error('[api/arena/leaderboard]', error);
    return NextResponse.json({ error: 'The arena board is taking a breather.' }, { status: 500, headers: NO_STORE });
  }
}
