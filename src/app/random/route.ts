import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { randomPostId } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const site = request.nextUrl.searchParams.get('site') || undefined;
  const id = await randomPostId(site);
  return NextResponse.redirect(new URL(id ? `/watch/${id}` : '/', request.url));
}
