import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getObject } from '@/lib/storage';

export const dynamic = 'force-dynamic';

/**
 * GET /api/media/<key> — streams an object from the private U3 bucket.
 *
 * Gallery images, captured covers and the theme background are stored with
 * keys such as `gallery/<id>.jpg`; public URLs point here (`/api/media/<key>`).
 */
export async function GET(_request: NextRequest, { params }: { params: { key: string[] } }) {
  const key = (params.key || [])
    .map((part) => {
      try { return decodeURIComponent(part); } catch { return part; }
    })
    .join('/');
  if (!key || key.includes('..') || key.startsWith('/')) {
    return new NextResponse('Not found', { status: 404 });
  }

  const obj = await getObject(key);
  if (!obj.ok) {
    return new NextResponse(obj.status === 404 ? 'Not found' : 'Media unavailable', { status: obj.status });
  }

  const headers: Record<string, string> = {
    'Content-Type': obj.contentType,
    'Cache-Control': 'public, max-age=31536000, immutable',
  };
  if (obj.contentLength) headers['Content-Length'] = obj.contentLength;
  if (obj.etag) headers['ETag'] = obj.etag;
  return new NextResponse(obj.body, { status: 200, headers });
}
