import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getCurrentUser, isSameOriginRequest } from '@/lib/auth';
import { invalidateCaches, query } from '@/lib/db';
import { THREAD_CATEGORIES, THREAD_PREFIXES } from '@/lib/forum';
import { listThreads } from '@/lib/queries';

export const dynamic = 'force-dynamic';

/** GET /api/threads — public published threads (pinned first). */
export async function GET() {
  try {
    const threads = await listThreads(true);
    return NextResponse.json({ data: { threads } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api/threads] GET', error);
    return NextResponse.json({ error: 'Could not load threads.' }, { status: 500 });
  }
}

/** POST /api/threads { title, body, imageUrl?, category?, prefix? } — signed-in members start a thread. */
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Sign in to start a thread.' }, { status: 401 });
  if (user.suspended) return NextResponse.json({ error: 'This account is suspended.' }, { status: 403 });
  const payload = (await request.json().catch(() => null)) as { title?: unknown; body?: unknown; imageUrl?: unknown; category?: unknown; prefix?: unknown } | null;
  const title = typeof payload?.title === 'string' ? payload.title.trim() : '';
  const body = typeof payload?.body === 'string' ? payload.body.trim() : '';
  const imageUrl = typeof payload?.imageUrl === 'string' && (/\/api\/media\//.test(payload.imageUrl) || /^https:\/\//.test(payload.imageUrl)) ? payload.imageUrl : null;
  const rawCategory = typeof payload?.category === 'string' ? payload.category.trim().toLowerCase() : 'general';
  const category = (THREAD_CATEGORIES as readonly string[]).includes(rawCategory) ? rawCategory : 'general';
  const rawPrefix = typeof payload?.prefix === 'string' ? payload.prefix.trim() : '';
  const prefix = (THREAD_PREFIXES as readonly string[]).includes(rawPrefix) ? rawPrefix : null;
  if (title.length < 4) return NextResponse.json({ error: 'Give the thread a title of at least 4 characters.' }, { status: 400 });
  if (title.length > 120) return NextResponse.json({ error: 'Keep the title under 120 characters.' }, { status: 400 });
  if (body.length < 2) return NextResponse.json({ error: 'Write a little more before posting.' }, { status: 400 });
  if (body.length > 5000) return NextResponse.json({ error: 'Keep the post under 5000 characters.' }, { status: 400 });
  const id = randomUUID();
  try {
    await query(
      `INSERT INTO threads (id, user_id, author_name, title, body, image_url, category, prefix) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, user.id, user.displayName, title, body, imageUrl, category, prefix],
    );
    invalidateCaches();
    return NextResponse.json({ data: { id } }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api/threads] POST', error);
    return NextResponse.json({ error: 'Could not publish the thread. Try again.' }, { status: 500 });
  }
}
