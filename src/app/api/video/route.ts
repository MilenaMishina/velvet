import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Stream an EroMe video file to the browser.
 *
 * EroMe's video hosts reject requests that do not carry their own Referer.
 * Browsers cannot set a custom Referer for a <video> element, so the app
 * forwards the byte-range request with the required header. Only EroMe video
 * hosts are allowed (never an open proxy).
 */
const ALLOWED_HOST = /^v\d+\.erome\.com$/i;

async function forward(request: NextRequest, method: 'GET' | 'HEAD') {
  const raw = request.nextUrl.searchParams.get('url') || '';
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return NextResponse.json({ error: 'A valid video URL is required.' }, { status: 400 });
  }
  if (target.protocol !== 'https:' || !ALLOWED_HOST.test(target.hostname)) {
    return NextResponse.json({ error: 'That video host is not allowed.' }, { status: 403 });
  }

  const headers: Record<string, string> = {
    Referer: 'https://www.erome.com/',
    Origin: 'https://www.erome.com',
    'User-Agent': request.headers.get('user-agent') || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    Accept: '*/*',
  };
  const range = request.headers.get('range');
  if (range) headers.Range = range;

  let upstream: Response;
  try {
    upstream = await fetch(target.href, {
      method,
      headers,
      redirect: 'follow',
      cache: 'no-store',
      signal: request.signal,
    });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.error('[api/video] upstream failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Could not load this video right now.' }, { status: 502 });
  }

  if (!upstream.ok && upstream.status !== 206 && upstream.status !== 304) {
    return NextResponse.json({ error: `Video host answered ${upstream.status}.` }, { status: upstream.status === 404 ? 404 : 502 });
  }

  const outHeaders = new Headers();
  for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
    const value = upstream.headers.get(name);
    if (value) outHeaders.set(name, value);
  }
  if (!outHeaders.has('content-type')) outHeaders.set('content-type', 'video/mp4');
  if (!outHeaders.has('accept-ranges')) outHeaders.set('accept-ranges', 'bytes');
  outHeaders.set('Cache-Control', 'private, max-age=3600');

  return new Response(method === 'HEAD' ? null : upstream.body, { status: upstream.status, headers: outHeaders });
}

export async function GET(request: NextRequest) {
  return forward(request, 'GET');
}

export async function HEAD(request: NextRequest) {
  return forward(request, 'HEAD');
}
