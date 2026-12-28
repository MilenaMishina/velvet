import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { countryName } from '@/lib/live-shared';

export const dynamic = 'force-dynamic';

/**
 * GET /api/geo — best-effort country of the visitor.
 * First from CDN/proxy headers (Cloudflare, Vercel, Altare), then from a free
 * IP lookup using the forwarded client address. The browser also asks ipwho.is
 * directly when this route cannot tell, so the live strip still matches the
 * visitor's real country.
 */
export async function GET(request: NextRequest) {
  const h = request.headers;
  const headerCode = (
    h.get('cf-ipcountry') || h.get('x-vercel-ip-country') || h.get('x-country-code') || h.get('x-geo-country') || h.get('x-country') || ''
  ).trim().toLowerCase();
  const valid = (code: string) => /^[a-z]{2}$/.test(code) && code !== 'xx' && code !== 't1';

  if (valid(headerCode)) {
    return NextResponse.json(
      { data: { code: headerCode, name: countryName(headerCode), source: 'header' } },
      { headers: { 'Cache-Control': 'private, max-age=300' } },
    );
  }

  const forwarded = (h.get('x-forwarded-for') || '').split(',')[0]?.trim() || '';
  const ip = /^[0-9a-fA-F:.]{3,45}$/.test(forwarded) ? forwarded : '';
  try {
    const res = await fetch(`https://ipwho.is/${ip ? encodeURIComponent(ip) : ''}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const j = (await res.json()) as { success?: boolean; country_code?: string };
      const code = String(j?.country_code || '').toLowerCase();
      if (j?.success !== false && valid(code)) {
        return NextResponse.json(
          { data: { code, name: countryName(code), source: ip ? 'ip' : 'self' } },
          { headers: { 'Cache-Control': 'private, max-age=300' } },
        );
      }
    }
  } catch { /* fall through */ }

  return NextResponse.json({ data: { code: '', name: '', source: 'unknown' } }, { headers: { 'Cache-Control': 'no-store' } });
}
