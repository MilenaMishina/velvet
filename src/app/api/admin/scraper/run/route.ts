import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { invalidateCaches, many } from '@/lib/db';
import { isScrapeRunning, runScrape } from '@/lib/scraper/run';

export const dynamic = 'force-dynamic';

/** GET — recent runs + whether one is in flight. */
export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const runs = await many<Record<string, unknown>>(
    `SELECT id, site_id, trigger, started_at::text, finished_at::text, status, pages, added, updated, errors, notes
     FROM scrape_runs ORDER BY id DESC LIMIT 15`,
  );
  return NextResponse.json({ data: { runs, running: isScrapeRunning() } }, { headers: { 'Cache-Control': 'no-store' } });
}

/** POST — trigger a scrape now. Body: { siteIds?: string[], pages?: number } */
export async function POST(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (isScrapeRunning()) return NextResponse.json({ error: 'A scrape is already running.' }, { status: 409 });
  let body: { siteIds?: unknown; pages?: unknown; backfill?: unknown } = {};
  try { body = (await request.json().catch(() => ({}))) as typeof body; } catch { /* optional */ }
  const siteIds = Array.isArray(body.siteIds) ? body.siteIds.filter((x): x is string => typeof x === 'string') : undefined;
  const pages = typeof body.pages === 'number' && Number.isFinite(body.pages) ? Math.max(1, Math.min(20, Math.floor(body.pages))) : undefined;
  const backfill = body.backfill === true;
  try {
    const summary = await runScrape({ trigger: 'manual', siteIds, pages, backfill });
    invalidateCaches();
    return NextResponse.json({ data: summary });
  } catch (error) {
    console.error('[admin scrape]', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Scrape failed' }, { status: 500 });
  }
}
