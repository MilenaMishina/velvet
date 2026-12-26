import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { randomPostId } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const site = request.nextUrl.searchParams.get('site') || undefined;
  const id = await randomPostId(site);
  // 302 + no-store so every click really jumps to a new random post (from any house).
  const url = request.nextUrl.clone();
  url.pathname = id ? `/watch/${id}` : '/';
  url.search = '';
  const res = NextResponse.redirect(url, 302);
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  return res;
}
