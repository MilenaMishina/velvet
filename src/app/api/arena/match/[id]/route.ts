import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { arenaGetMatch, arenaSubmitScore } from '@/lib/arena';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

interface Ctx { params: { id: string } }

/** GET /api/arena/match/[id]?token=… — current match state for one player. */
export async function GET(request: NextRequest, { params }: Ctx) {
  const token = request.nextUrl.searchParams.get('token') || '';
  try {
    const view = await arenaGetMatch(params.id, token);
    if (!view) return NextResponse.json({ error: 'Match not found.' }, { status: 404, headers: NO_STORE });
    return NextResponse.json({ data: view }, { headers: NO_STORE });
  } catch (error) {
    console.error('[api/arena/match GET]', error);
    return NextResponse.json({ error: 'Could not read the match.' }, { status: 500, headers: NO_STORE });
  }
}

/** POST /api/arena/match/[id] — submit the current score and receive the latest state. */
export async function POST(request: NextRequest, { params }: Ctx) {
  let body: { token?: unknown; score?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Malformed request.' }, { status: 400, headers: NO_STORE });
  }
  const token = typeof body?.token === 'string' ? body.token : '';
  try {
    const view = await arenaSubmitScore(params.id, token, body?.score);
    if (!view) return NextResponse.json({ error: 'Match not found.' }, { status: 404, headers: NO_STORE });
    return NextResponse.json({ data: view }, { headers: NO_STORE });
  } catch (error) {
    console.error('[api/arena/match POST]', error);
    return NextResponse.json({ error: 'Could not update the match.' }, { status: 500, headers: NO_STORE });
  }
}
