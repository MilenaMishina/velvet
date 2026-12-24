import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { serverEnv } from '@/lib/env';
import { invalidateCaches, query } from '@/lib/db';
import { listGallery } from '@/lib/queries';
import { deleteObject, uploadObject } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const items = await listGallery(false);
  return NextResponse.json({ data: { items } }, { headers: { 'Cache-Control': 'no-store' } });
}

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

/** POST /api/admin/gallery — multipart upload: file, title?, caption? → Supabase Storage + gallery_items row. */
export async function POST(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: 'Expected multipart form data.' }, { status: 400 }); }
  const file = form.get('file');
  const title = typeof form.get('title') === 'string' ? String(form.get('title')).trim() : '';
  const caption = typeof form.get('caption') === 'string' ? String(form.get('caption')).trim() : '';
  if (!(file instanceof Blob)) return NextResponse.json({ error: 'No image file attached.' }, { status: 400 });
  const type = file.type || 'application/octet-stream';
  if (!ALLOWED.has(type)) return NextResponse.json({ error: 'Only JPEG, PNG, WebP, GIF or AVIF images are allowed.' }, { status: 400 });
  if (file.size > 8 * 1024 * 1024) return NextResponse.json({ error: 'Image is larger than 8 MB.' }, { status: 400 });
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : type === 'image/gif' ? 'gif' : type === 'image/avif' ? 'avif' : 'jpg';
  const id = randomUUID();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const path = `gallery/${id}.${ext}`;
  const up = await uploadObject(serverEnv.galleryBucket, path, bytes, type);
  if (!up.ok) return NextResponse.json({ error: up.error }, { status: 500 });
  const maxPos = await query<{ m: number }>(`SELECT COALESCE(MAX(position), 0)::int AS m FROM gallery_items`);
  const pos = (maxPos.rows[0]?.m ?? 0) + 1;
  await query(
    `INSERT INTO gallery_items (id, title, caption, image_url, storage_path, position) VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, title || null, caption || null, up.publicUrl, path, pos],
  );
  invalidateCaches();
  return NextResponse.json({ data: { id, imageUrl: up.publicUrl } });
}

/** PATCH { id, status?, position?, title?, caption? } */
export async function PATCH(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = (await request.json()) as Record<string, unknown>; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  const sets: string[] = []; const params: unknown[] = [];
  if (body.status === 'published' || body.status === 'hidden') { params.push(body.status); sets.push(`status = $${params.length}`); }
  if (typeof body.position === 'number' && Number.isFinite(body.position)) { params.push(Math.round(body.position)); sets.push(`position = $${params.length}`); }
  if (typeof body.title === 'string') { params.push(body.title.trim() || null); sets.push(`title = $${params.length}`); }
  if (typeof body.caption === 'string') { params.push(body.caption.trim() || null); sets.push(`caption = $${params.length}`); }
  if (!sets.length) return NextResponse.json({ ok: true });
  params.push(id);
  invalidateCaches();
  await query(`UPDATE gallery_items SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = request.nextUrl.searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  const row = await query<{ storage_path: string | null }>(`DELETE FROM gallery_items WHERE id = $1 RETURNING storage_path`, [id]);
  const path = row.rows[0]?.storage_path;
  if (path) await deleteObject(serverEnv.galleryBucket, path);
  invalidateCaches();
  return NextResponse.json({ ok: true });
}
