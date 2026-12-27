import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getCurrentUser, isSameOriginRequest } from '@/lib/auth';
import { uploadObject } from '@/lib/storage';

export const dynamic = 'force-dynamic';

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

/** POST /api/threads/upload — one optional image for a member's thread. */
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Sign in to add a photo.' }, { status: 401 });
  if (user.suspended) return NextResponse.json({ error: 'This account is suspended.' }, { status: 403 });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: 'Expected multipart form data.' }, { status: 400 }); }
  const file = form.get('file');
  if (!(file instanceof Blob)) return NextResponse.json({ error: 'No image attached.' }, { status: 400 });
  const type = file.type || 'application/octet-stream';
  if (!ALLOWED.has(type)) return NextResponse.json({ error: 'Use a JPEG, PNG, WebP, GIF or AVIF image.' }, { status: 400 });
  if (file.size > 8 * 1024 * 1024) return NextResponse.json({ error: 'The image is larger than 8 MB.' }, { status: 400 });
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : type === 'image/gif' ? 'gif' : type === 'image/avif' ? 'avif' : 'jpg';
  const id = randomUUID();
  const path = `threads/${id}.${ext}`;
  try {
    const up = await uploadObject(path, new Uint8Array(await file.arrayBuffer()), type);
    if (!up.ok) return NextResponse.json({ error: up.error }, { status: 500 });
    return NextResponse.json({ data: { url: up.publicUrl } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api/threads/upload]', error);
    return NextResponse.json({ error: 'Upload failed. Try again.' }, { status: 500 });
  }
}
