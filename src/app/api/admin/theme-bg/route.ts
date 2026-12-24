import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { invalidateCaches, setSetting } from '@/lib/db';
import { serverEnv } from '@/lib/env';
import { deleteObject, uploadObject } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const ALLOWED = new Set([
  'video/mp4', 'video/webm', 'video/quicktime', 'video/ogg',
  'image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif',
]);
const MAX_BYTES = 100 * 1024 * 1024; // 100 MB

/**
 * POST /api/admin/theme-bg — multipart upload of the site-wide theme background.
 * Accepts a photo or a video (≤100 MB), stores it in the public `velvet-covers`
 * bucket under `theme-bg/` and wires the URL into settings. Also accepts
 * `{ url }` as JSON to point at an external URL, or `{ clear: true }` to remove.
 */
export async function POST(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const ct = request.headers.get('content-type') || '';

  // JSON control: external URL or clear.
  if (ct.includes('application/json')) {
    const b = (await request.json().catch(() => null)) as { url?: unknown; clear?: unknown; type?: unknown; shader?: unknown; dim?: unknown } | null;
    if (!b) return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });
    if (b.clear === true) {
      await setSetting('theme_bg_type', ''); await setSetting('theme_bg_url', ''); await setSetting('theme_bg_poster', '');
      invalidateCaches();
      return NextResponse.json({ ok: true });
    }
    if (typeof b.url === 'string' && b.url.trim()) {
      const url = b.url.trim();
      const type = b.type === 'video' || b.type === 'image' ? b.type : /\.(mp4|webm|mov|ogv)(\?|#|$)/i.test(url) ? 'video' : 'image';
      await setSetting('theme_bg_type', type); await setSetting('theme_bg_url', url); await setSetting('theme_bg_poster', '');
      invalidateCaches();
      return NextResponse.json({ data: { type, url } });
    }
    return NextResponse.json({ error: 'Nothing to do.' }, { status: 400 });
  }

  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: 'Expected multipart form data.' }, { status: 400 }); }
  const file = form.get('file');
  if (!(file instanceof Blob)) return NextResponse.json({ error: 'No file attached.' }, { status: 400 });
  const type = (file.type || '').toLowerCase();
  if (!ALLOWED.has(type)) return NextResponse.json({ error: 'Upload an MP4/WebM video or a JPEG/PNG/WebP/AVIF/GIF image.' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'File is larger than 100 MB.' }, { status: 400 });
  const isVideo = type.startsWith('video/');
  const ext = type.includes('mp4') ? 'mp4' : type.includes('webm') ? 'webm' : type.includes('quicktime') ? 'mov' : type.includes('ogg') ? 'ogv'
    : type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : type.includes('avif') ? 'avif' : type.includes('gif') ? 'gif' : 'jpg';
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `theme-bg/${id}.${ext}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const up = await uploadObject(serverEnv.coversBucket, path, bytes, type);
  if (!up.ok) return NextResponse.json({ error: up.error }, { status: 500 });

  const prevUrl = (await import('@/lib/db')).getSetting;
  void prevUrl;
  // Remove the previous theme-bg object if it lived in our bucket (ignore failures).
  try {
    const { query } = await import('@/lib/db');
    const old = await query<{ value: string }>(`SELECT value FROM settings WHERE key = 'theme_bg_url'`);
    const oldUrl = old.rows[0]?.value || '';
    const marker = `/storage/v1/object/public/${serverEnv.coversBucket}/`;
    const idx = oldUrl.indexOf(marker);
    if (idx >= 0) await deleteObject(serverEnv.coversBucket, oldUrl.slice(idx + marker.length).split('?')[0]!);
  } catch { /* non-fatal */ }

  await setSetting('theme_bg_type', isVideo ? 'video' : 'image');
  await setSetting('theme_bg_url', up.publicUrl);
  await setSetting('theme_bg_poster', isVideo ? '' : up.publicUrl);
  invalidateCaches();
  return NextResponse.json({ data: { type: isVideo ? 'video' : 'image', url: up.publicUrl } });
}
