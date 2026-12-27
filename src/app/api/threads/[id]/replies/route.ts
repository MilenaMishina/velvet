import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getCurrentUser, isSameOriginRequest } from '@/lib/auth';
import { invalidateCaches, one, query } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** POST /api/threads/[id]/replies { body } — signed-in members reply to a published thread. */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Sign in to reply.' }, { status: 401 });
  if (user.suspended) return NextResponse.json({ error: 'This account is suspended.' }, { status: 403 });
  const payload = (await request.json().catch(() => null)) as { body?: unknown } | null;
  const body = typeof payload?.body === 'string' ? payload.body.trim() : '';
  if (body.length < 1) return NextResponse.json({ error: 'Write a reply first.' }, { status: 400 });
  if (body.length > 2000) return NextResponse.json({ error: 'Keep replies under 2000 characters.' }, { status: 400 });
  try {
    const thread = await one<{ id: string }>(`SELECT id FROM threads WHERE id = $1 AND status = 'published'`, [params.id]);
    if (!thread) return NextResponse.json({ error: 'Thread not found.' }, { status: 404 });
    const id = randomUUID();
    await query(
      `INSERT INTO thread_replies (id, thread_id, user_id, author_name, body) VALUES ($1, $2, $3, $4, $5)`,
      [id, params.id, user.id, user.displayName, body],
    );
    await query(`UPDATE threads SET reply_count = reply_count + 1, updated_at = NOW() WHERE id = $1`, [params.id]);
    invalidateCaches();
    return NextResponse.json({ data: { id } }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api/threads/replies]', error);
    return NextResponse.json({ error: 'Could not post the reply. Try again.' }, { status: 500 });
  }
}
