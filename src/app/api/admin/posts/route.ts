import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { invalidateCaches, many, one, query } from '@/lib/db';

export const dynamic = 'force-dynamic';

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
    `SELECT p.id, p.site_id, p.title, p.slug, p.kind, p.thumbnail_url, p.views, p.likes, p.media_count, p.status, p.published_at::text, p.scraped_at::text, p.pinned_at::text
     FROM posts p ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY (p.pinned_at IS NOT NULL) DESC, p.pinned_at DESC NULLS LAST, COALESCE(p.published_at, p.scraped_at) DESC LIMIT $${params.length}`,
    params,
  );
  return NextResponse.json({ data: { posts: rows } }, { headers: { 'Cache-Control': 'no-store' } });
}

/** PATCH { id, status?, pinned? } */
export async function PATCH(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: { id?: unknown; status?: unknown; pinned?: unknown };
  try { body = (await request.json()) as typeof body; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  if (body.status === 'published' || body.status === 'hidden') await query(`UPDATE posts SET status = $1 WHERE id = $2`, [body.status, id]);
  if (typeof body.pinned === 'boolean') await query(`UPDATE posts SET pinned_at = ${body.pinned ? 'NOW()' : 'NULL'} WHERE id = $1`, [id]);
  invalidateCaches();
  const row = await one(`SELECT id, status, pinned_at::text FROM posts WHERE id = $1`, [id]);
  return NextResponse.json({ data: { post: row } });
}
