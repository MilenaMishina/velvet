import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { ensureSchema, invalidateCaches, many, one, tx } from '@/lib/db';

export const dynamic = 'force-dynamic';

const MAX_PRICE = 100000;

/** GET — latest posts for the moderation table. */
export async function GET(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sp = request.nextUrl.searchParams;
  const q = (sp.get('q') || '').trim();
  const site = sp.get('site') || '';
  const where: string[] = []; const params: unknown[] = [];
  if (q) { params.push(`%${q}%`); where.push(`(p.title ILIKE $${params.length} OR p.slug ILIKE $${params.length})`); }
  if (site) { params.push(site); where.push(`p.site_id = $${params.length}`); }
  params.push(Math.min(200, Number(sp.get('limit')) || 60));
  const rows = await many<Record<string, unknown>>(
    `SELECT p.id, p.site_id, p.title, p.slug, p.kind, p.thumbnail_url, p.views, p.likes, p.media_count, p.status, p.locked, p.price, p.published_at::text, p.scraped_at::text, p.pinned_at::text
     FROM posts p ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY (p.pinned_at IS NOT NULL) DESC, p.pinned_at DESC NULLS LAST, COALESCE(p.published_at, p.scraped_at) DESC LIMIT $${params.length}`,
    params,
  );
  return NextResponse.json({ data: { posts: rows } }, { headers: { 'Cache-Control': 'no-store' } });
}

/** PATCH { id, status?, pinned?, locked?, price? } */
export async function PATCH(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: { id?: unknown; status?: unknown; pinned?: unknown; locked?: unknown; price?: unknown };
  try { body = (await request.json()) as typeof body; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  await ensureSchema();
  const current = await one<{ locked: boolean; price: number }>(`SELECT locked, price FROM posts WHERE id = $1`, [id]);
  if (!current) return NextResponse.json({ error: 'Post not found.' }, { status: 404 });

  if (body.status === 'published' || body.status === 'hidden') {
    await many(`UPDATE posts SET status = $1 WHERE id = $2`, [body.status, id]);
  }
  if (typeof body.pinned === 'boolean') {
    await many(`UPDATE posts SET pinned_at = ${body.pinned ? 'NOW()' : 'NULL'} WHERE id = $1`, [id]);
  }

  // Lock / unlock and price. A locked post always costs at least 1 Kiss.
  const wantsLock = typeof body.locked === 'boolean' ? body.locked : undefined;
  const wantsPrice = body.price !== undefined && body.price !== null && body.price !== '';
  if (wantsLock !== undefined || wantsPrice) {
    let price = current.price;
    if (wantsPrice) {
      const n = Math.round(Number(body.price));
      if (!Number.isFinite(n) || n < 0) return NextResponse.json({ error: 'Price must be a whole number of Kisses.' }, { status: 400 });
      price = Math.min(MAX_PRICE, n);
    }
    const locked = wantsLock ?? current.locked;
    if (locked && price < 1) price = 10;
    if (!locked) price = price > 0 ? price : 0;
    await many(`UPDATE posts SET locked = $1, price = $2 WHERE id = $3`, [locked, price, id]);
  }

  invalidateCaches();
  const row = await one(`SELECT id, status, locked, price, pinned_at::text FROM posts WHERE id = $1`, [id]);
  return NextResponse.json({ data: { post: row } });
}

/** DELETE ?id=... — remove a post and its engagement rows for good. */
export async function DELETE(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = request.nextUrl.searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  await ensureSchema();
  try {
    const deleted = await tx(async (c) => {
      await c.query(`DELETE FROM post_unlocks WHERE post_id = $1`, [id]);
      await c.query(`DELETE FROM post_views WHERE post_id = $1`, [id]);
      await c.query(`DELETE FROM likes WHERE post_id = $1`, [id]);
      const res = await c.query<{ id: string }>(`DELETE FROM posts WHERE id = $1 RETURNING id`, [id]);
      return res.rows[0]?.id ?? null;
    });
    if (!deleted) return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    invalidateCaches();
    return NextResponse.json({ data: { id: deleted } });
  } catch (error) {
    console.error('[admin/posts] delete', error);
    return NextResponse.json({ error: 'Could not delete the post.' }, { status: 500 });
  }
}
