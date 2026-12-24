import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { ensureBooted } from '@/lib/boot';
import { serverEnv } from '@/lib/env';
import { runScrape } from '@/lib/scraper/run';

export const dynamic = 'force-dynamic';

/**
 * GET /api/cron/scrape?secret=... — external scheduler hook (GitHub Actions etc.).
 * The in-process scheduler already runs every `scrape_interval_hours`; this is the belt-and-braces path.
 */
export async function GET(request: NextRequest) {
  await ensureBooted();
  const secret = request.nextUrl.searchParams.get('secret') || request.headers.get('x-cron-secret') || '';
  if (!serverEnv.cronSecret || secret !== serverEnv.cronSecret) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const pages = Math.max(1, Math.min(20, Number(request.nextUrl.searchParams.get('pages')) || 0)) || undefined;
  const summary = await runScrape({ trigger: 'cron', pages });
  return NextResponse.json({ data: summary }, { headers: { 'Cache-Control': 'no-store' } });
}
