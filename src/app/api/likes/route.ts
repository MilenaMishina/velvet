import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getCurrentUser, isSameOriginRequest } from '@/lib/auth';
import { toggleLike } from '@/lib/queries';

export const dynamic = 'force-dynamic';

/** POST /api/likes { postId } — toggle a like. Signed-in accounts only. */
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Sign in to like posts.' }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { postId?: unknown } | null;
  const postId = typeof body?.postId === 'string' ? body.postId : '';
  if (!postId) return NextResponse.json({ error: 'postId required' }, { status: 400 });
  try {
    const result = await toggleLike(postId, user.id);
    if (!result.found) return NextResponse.json({ error: 'Post not found.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.json({ data: { liked: result.liked, likes: result.likes } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api/likes]', error);
    return NextResponse.json({ error: 'Could not save your like.' }, { status: 500 });
  }
}
