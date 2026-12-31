import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { getSettings, invalidateCaches, setSetting } from '@/lib/db';

export const dynamic = 'force-dynamic';

const ALLOWED = new Set([
  'auto_scrape_enabled', 'scrape_interval_hours', 'scrape_pages_per_site', 'scrape_batch_size',
  'live_enabled', 'live_heading', 'live_message', 'live_affiliate_url', 'site_notice', 'gallery_heading', 'gallery_subheading', 'threads_heading', 'threads_subheading',
  'maintenance_mode', 'maintenance_message', 'welcome_kisses', 'hero_enabled', 'arena_leaderboard_enabled',
  'safe_mode_videos', 'safe_mode_live',
  'theme_bg_type', 'theme_bg_url', 'theme_bg_poster', 'theme_bg_shader', 'theme_bg_dim',
  'chat_enabled', 'chat_name', 'chat_persona', 'chat_greeting', 'chat_system_prompt',
]);

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ data: { settings: await getSettings() } }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = (await request.json()) as Record<string, unknown>; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  for (const [k, v] of Object.entries(body)) {
    if (!ALLOWED.has(k)) continue;
    await setSetting(k, String(v ?? '').slice(0, 4000));
  }
  invalidateCaches();
  return NextResponse.json({ data: { settings: await getSettings() } });
}
