import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { randomPostId } from '@/lib/queries';

export const dynamic = 'force-dynamic';

/**
 * Relative redirect so the Location header never points at the internal
 * proxy host (for example http://0.0.0.0:PORT) when a request arrives through
 * Altare's reverse proxy.
 */
export async function GET(request: NextRequest) {
  const site = request.nextUrl.searchParams.get('site') || undefined;
  let id: string | null = null;
  try {
    id = await randomPostId(site);
  } catch (error) {
    console.error('[random]', error);
  }
  const location = id ? `/watch/${id}` : '/';
  return new NextResponse(null, {
    status: 302,
    headers: {
      Location: location,
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    },
  });
}
