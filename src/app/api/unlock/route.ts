import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getCurrentUser, isSameOriginRequest } from '@/lib/auth';
import { unlockPost } from '@/lib/wallet';

export const dynamic = 'force-dynamic';

/** POST /api/unlock { postId } — pay the Kisses price once and open the post forever. */
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Sign in to unlock this post.' }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { postId?: unknown } | null;
  const postId = typeof body?.postId === 'string' ? body.postId : '';
  if (!postId) return NextResponse.json({ error: 'postId required' }, { status: 400 });
  try {
    const result = await unlockPost(user.id, postId);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, balance: result.balance },
        { status: result.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { data: { balance: result.balance, price: result.price } },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[api/unlock]', error);
    return NextResponse.json({ error: 'Could not unlock the post right now. Try again.' }, { status: 500 });
  }
}
