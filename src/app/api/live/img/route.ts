import type { NextRequest } from 'next/server';

import { getSettings } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * GET /api/live/img?u=... — image proxy for Stripchat snapshots.
 *
 * Stripchat's CDN answers cross-origin requests with CORP: same-origin on many
 * edge nodes, which makes <img> loads fail in the browser. Streaming the snapshot
 * through our own origin fixes every room card and preview.
 */
const HOST_RE = /(^|\.)(doppiocdn\.com|strpst\.com|stripchat\.com|stripcdn\.com|growcdnssedge\.com)$/i;

export async function GET(request: NextRequest) {
  // Safe mode for Live: never proxy a real snapshot image.
  const settings = await getSettings().catch(() => ({} as Record<string, string>));
  if (settings.safe_mode_live === '1') return new Response('Hidden in Safe mode', { status: 404 });
  const raw = request.nextUrl.searchParams.get('u') || '';
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return new Response('Bad image URL', { status: 400 });
  }
  if (target.protocol !== 'https:' || !HOST_RE.test(target.hostname)) {
    return new Response('Host not allowed', { status: 403 });
  }
  try {
    const res = await fetch(target.toString(), {
      headers: {
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        Referer: 'https://stripchat.com/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok || !res.body) return new Response('Image unavailable', { status: res.status === 404 ? 404 : 502 });
    const type = res.headers.get('content-type') || 'image/jpeg';
    if (!type.startsWith('image/')) return new Response('Not an image', { status: 502 });
    return new Response(res.body, {
      status: 200,
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=120, s-maxage=600, stale-while-revalidate=600',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      },
    });
  } catch {
    return new Response('Image unavailable', { status: 502 });
  }
}
