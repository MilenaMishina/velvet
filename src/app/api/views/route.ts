import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isSameOriginRequest } from '@/lib/auth';
import { recordView } from '@/lib/queries';

export const dynamic = 'force-dynamic';

const COOKIE = 'velvet_visitor';

/**
 * POST /api/views { postId } — called by the player after 5 seconds of playback.
 * Every call inserts a new post_views row and increments the counter, so
 * watching the same video again always adds a view.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403 });
    }
    const body = (await request.json().catch(() => null)) as { postId?: unknown } | null;
    const postId = typeof body?.postId === 'string' ? body.postId : '';
    if (!postId) return NextResponse.json({ error: 'postId required' }, { status: 400 });

    let visitor = request.cookies.get(COOKIE)?.value;
    if (!visitor) visitor = randomUUID();
    const result = await recordView(postId, visitor);
    if (!result.found) return NextResponse.json({ error: 'Post not found.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    const response = NextResponse.json({ data: { counted: result.counted, views: result.views } }, { headers: { 'Cache-Control': 'no-store' } });
    response.cookies.set(COOKIE, visitor, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 365 * 24 * 3600, path: '/' });
    return response;
  } catch (error) {
    console.error('[api/views]', error);
    return NextResponse.json({ error: 'Could not record view.' }, { status: 500 });
  }
}
