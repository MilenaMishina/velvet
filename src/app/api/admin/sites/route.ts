import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { invalidateCaches, many } from '@/lib/db';
import { ensureSites } from '@/lib/scraper/sites';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  await ensureSites();
  const sites = await many<Record<string, unknown>>(`SELECT id, name, domain, base_url, tagline, description, logo_url, accent, accent_2, enabled, position, aspect_ratio, scrape_config, last_scraped_at::text FROM sites ORDER BY position ASC, name ASC`);
  return NextResponse.json({ data: { sites } }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = (await request.json()) as Record<string, unknown>; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  const id = typeof body.id === 'string' ? body.id.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-') : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const domain = typeof body.domain === 'string' ? body.domain.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '') : '';
  if (!id || !name || !domain) return NextResponse.json({ error: 'id, name and domain are required.' }, { status: 400 });
  const baseUrl = typeof body.base_url === 'string' && body.base_url.trim() ? body.base_url.trim().replace(/\/+$/, '') : `https://${domain}`;
  const cfg = typeof body.scrape_config === 'object' && body.scrape_config ? body.scrape_config : { sitemap: '/sitemap.xml', listingPattern: '/page/{n}', listingPages: 3 };
  await many(
    `INSERT INTO sites (id, name, domain, base_url, tagline, description, logo_url, accent, accent_2, enabled, position, aspect_ratio, scrape_config)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)
     ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, domain=EXCLUDED.domain, base_url=EXCLUDED.base_url, tagline=EXCLUDED.tagline,
       description=EXCLUDED.description, logo_url=COALESCE(EXCLUDED.logo_url, sites.logo_url), accent=EXCLUDED.accent, accent_2=EXCLUDED.accent_2,
       enabled=EXCLUDED.enabled, position=EXCLUDED.position, aspect_ratio=EXCLUDED.aspect_ratio, scrape_config=EXCLUDED.scrape_config, updated_at=NOW()
     RETURNING id`,
    [id, name, domain, baseUrl, typeof body.tagline === 'string' ? body.tagline : null, typeof body.description === 'string' ? body.description : null,
      typeof body.logo_url === 'string' && body.logo_url ? body.logo_url : null, typeof body.accent === 'string' ? body.accent : '#FF3D7F',
      typeof body.accent_2 === 'string' ? body.accent_2 : '#FFA94D', body.enabled !== false, typeof body.position === 'number' ? body.position : 50,
      typeof body.aspect_ratio === 'number' ? body.aspect_ratio : 0.75, JSON.stringify(cfg)],
  );
  invalidateCaches();
  return NextResponse.json({ ok: true, data: { id } });
}

export async function PATCH(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: { id?: unknown; enabled?: unknown; name?: unknown; tagline?: unknown; description?: unknown; accent?: unknown; accent_2?: unknown; position?: unknown; logo_url?: unknown; listingPages?: unknown };
  try { body = (await request.json()) as typeof body; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  const sets: string[] = []; const params: unknown[] = [];
  const set = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };
  if (typeof body.enabled === 'boolean') set('enabled', body.enabled);
  if (typeof body.name === 'string') set('name', body.name.trim());
  if (typeof body.tagline === 'string') set('tagline', body.tagline.trim());
  if (typeof body.description === 'string') set('description', body.description.trim());
  if (typeof body.accent === 'string') set('accent', body.accent);
  if (typeof body.accent_2 === 'string') set('accent_2', body.accent_2);
  if (typeof body.logo_url === 'string') set('logo_url', body.logo_url || null);
  if (typeof body.position === 'number') set('position', body.position);
  if (typeof body.listingPages === 'number') {
    params.push(JSON.stringify({ listingPages: Math.max(1, Math.min(50, Math.floor(body.listingPages))) }));
    sets.push(`scrape_config = COALESCE(scrape_config, '{}'::jsonb) || $${params.length}::jsonb`);
  }
  if (!sets.length) return NextResponse.json({ ok: true });
  invalidateCaches();
  params.push(id);
  await many(`UPDATE sites SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${params.length} RETURNING id`, params);
  return NextResponse.json({ ok: true });
}
