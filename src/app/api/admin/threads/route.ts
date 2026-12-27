import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { invalidateCaches, query } from '@/lib/db';
import { listThreads } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const threads = await listThreads(false);
  return NextResponse.json({ data: { threads } }, { headers: { 'Cache-Control': 'no-store' } });
}

/** PATCH { id, title?, body?, pinned?, status? } — edit, pin/unpin, hide/publish. */
export async function PATCH(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = (await request.json()) as Record<string, unknown>; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  const sets: string[] = [];
  const params: unknown[] = [];
  if (typeof body.title === 'string') {
    const title = body.title.trim();
    if (title.length < 4 || title.length > 120) return NextResponse.json({ error: 'Title must be 4–120 characters.' }, { status: 400 });
    params.push(title); sets.push(`title = $${params.length}`);
  }
  if (typeof body.body === 'string') {
    const text = body.body.trim();
    if (text.length < 2 || text.length > 5000) return NextResponse.json({ error: 'Body must be 2–5000 characters.' }, { status: 400 });
    params.push(text); sets.push(`body = $${params.length}`);
  }
  if (typeof body.pinned === 'boolean') sets.push(body.pinned ? 'pinned_at = NOW()' : 'pinned_at = NULL');
  if (body.status === 'published' || body.status === 'hidden') { params.push(body.status); sets.push(`status = $${params.length}`); }
  if (!sets.length) return NextResponse.json({ ok: true });
  params.push(id);
  sets.push('updated_at = NOW()');
  try {
    const res = await query(`UPDATE threads SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING id`, params);
    if (!res.rowCount) return NextResponse.json({ error: 'Thread not found.' }, { status: 404 });
    invalidateCaches();
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api/admin/threads] PATCH', error);
    return NextResponse.json({ error: 'Could not update the thread.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = request.nextUrl.searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  try {
    await query(`DELETE FROM thread_replies WHERE thread_id = $1`, [id]);
    await query(`DELETE FROM threads WHERE id = $1`, [id]);
    invalidateCaches();
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api/admin/threads] DELETE', error);
    return NextResponse.json({ error: 'Could not delete the thread.' }, { status: 500 });
  }
}
