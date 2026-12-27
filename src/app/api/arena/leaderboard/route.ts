import { NextResponse } from 'next/server';

import { arenaLeaderboard, arenaUserStats } from '@/lib/arena';
import { getCurrentUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * GET /api/arena/leaderboard
 * Returns the public top-duelists board, the weekly (all-games) board with
 * the caller's own rank, the caller's all-time record and live queue count.
 * When the admin turns the public leaderboard off, enabled is false and the
 * boards are empty.
 */
export async function GET() {
  try {
    const user = await getCurrentUser().catch(() => null);
    const board = await arenaLeaderboard(10, user?.id);
    const me = board.enabled && user ? await arenaUserStats(user.id).catch(() => null) : null;
    return NextResponse.json(
      { data: { enabled: board.enabled, top: board.top, me, online: board.online, weekly: board.weekly } },
      { headers: NO_STORE },
    );
  } catch (error) {
    console.error('[api/arena/leaderboard]', error);
    return NextResponse.json({ error: 'The arena board is taking a breather.' }, { status: 500, headers: NO_STORE });
  }
}
