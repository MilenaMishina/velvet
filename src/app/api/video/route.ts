import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getSettings, one } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Stream an EroMe or VideoCelebs video file to the browser.
 *
 * Their video hosts reject requests that do not carry their own Referer.
 * Browsers cannot set a custom Referer for a <video> element, so the app
 * forwards the byte-range request with the required header. Only these two
 * video hosts are allowed (never an open proxy).
 *
 * VideoCelebs file links carry short-lived, IP-bound tokens, so for those the
 * route takes `?post=<id>` and resolves a fresh file URL from the post's watch
 * page on every cache miss before streaming it.
 */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ALLOWED_HOSTS: Array<{ test: RegExp; referer: string; origin: string }> = [
  { test: /^v\d+\.erome\.com$/i, referer: 'https://www.erome.com/', origin: 'https://www.erome.com' },
  { test: /^(www\.)?videocelebs\.net$/i, referer: 'https://videocelebs.net/', origin: 'https://videocelebs.net' },
];

const RESOLVE_TTL_MS = 8 * 60 * 1000;
const resolveCache = new Map<string, { url: string; at: number }>();

async function resolveVideoCelebs(postId: string, signal: AbortSignal): Promise<string | null> {
  const hit = resolveCache.get(postId);
  if (hit && Date.now() - hit.at < RESOLVE_TTL_MS) return hit.url;
  try {
    const row = await one<{ site_id: string; url: string }>('SELECT site_id, url FROM posts WHERE id = $1', [postId]);
    if (!row || row.site_id !== 'videocelebs' || !row.url) return null;
    const res = await fetch(row.url, {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', Referer: 'https://videocelebs.net/' },
      cache: 'no-store',
      signal,
    });
    if (!res.ok) return null;
    const html = await res.text();
    const grab = (key: string) => {
      const m = html.match(new RegExp(key + ":\\s*'([^']*)'"));
      return m ? m[1]!.replace(/&amp;/g, '&').trim() : '';
    };
    for (const key of ['video_alt_url', 'video_url']) {
      const raw = grab(key);
      if (!raw) continue;
      try {
        const u = new URL(raw, 'https://videocelebs.net/');
        if (u.protocol === 'https:' && /(^|\.)videocelebs\.net$/i.test(u.hostname) && /\.(mp4|m4v|webm|mov)(\/|$)/i.test(u.pathname)) {
          resolveCache.set(postId, { url: u.href, at: Date.now() });
          if (resolveCache.size > 300) {
            const oldest = resolveCache.keys().next().value;
            if (oldest) resolveCache.delete(oldest);
          }
          return u.href;
        }
      } catch {
        /* try the next candidate */
      }
    }
  } catch (error) {
    if (!signal.aborted) console.warn('[api/video] resolve failed:', error instanceof Error ? error.message : error);
  }
  return null;
}

async function forward(request: NextRequest, method: 'GET' | 'HEAD') {
  // Safe mode for videos: never resolve or stream a real file.
  const settings = await getSettings().catch(() => ({} as Record<string, string>));
  if (settings.safe_mode_videos === '1') {
    return NextResponse.json({ error: 'Video playback is hidden in Safe mode.' }, { status: 403 });
  }
  const params = request.nextUrl.searchParams;
  const raw = params.get('url') || '';
  const postId = params.get('post') || '';

  let target: URL | null = null;
  if (/^[a-f0-9]{24}$/i.test(postId)) {
    const fresh = await resolveVideoCelebs(postId, request.signal);
    if (fresh) {
      try { target = new URL(fresh); } catch { target = null; }
    }
  }
  if (!target) {
    try {
      target = new URL(raw);
    } catch {
      return NextResponse.json({ error: 'A valid video URL is required.' }, { status: 400 });
    }
  }
  const allowed = ALLOWED_HOSTS.find((h) => h.test.test(target.hostname));
  if (target.protocol !== 'https:' || !allowed) {
    return NextResponse.json({ error: 'That video host is not allowed.' }, { status: 403 });
  }

  const headers: Record<string, string> = {
    Referer: allowed.referer,
    Origin: allowed.origin,
    'User-Agent': request.headers.get('user-agent') || UA,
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
    // A cached VideoCelebs token can go stale before its TTL — resolve once more and retry.
    if (resolveCache.has(postId) && (upstream.status === 403 || upstream.status === 404 || upstream.status === 410)) {
      resolveCache.delete(postId);
      const fresh = await resolveVideoCelebs(postId, request.signal);
      if (fresh) {
        try {
          upstream = await fetch(fresh, { method, headers, redirect: 'follow', cache: 'no-store', signal: request.signal });
        } catch {
          /* fall through to the error below */
        }
      }
    }
    if (!upstream.ok && upstream.status !== 206 && upstream.status !== 304) {
      return NextResponse.json({ error: `Video host answered ${upstream.status}.` }, { status: upstream.status === 404 ? 404 : 502 });
    }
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
