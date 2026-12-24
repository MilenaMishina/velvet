import { NextResponse } from 'next/server';

import { ensureBooted } from '@/lib/boot';
import { one } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** Liveness + DB readiness. */
export async function GET() {
  try {
    await ensureBooted();
    const row = await one<{ posts: number }>(`SELECT COUNT(*)::int AS posts FROM posts WHERE status = 'published'`);
    return NextResponse.json({ status: 'ok', posts: row?.posts ?? 0, uptimeSeconds: Math.round(process.uptime()) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ status: 'error', detail: error instanceof Error ? error.message : 'database unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
