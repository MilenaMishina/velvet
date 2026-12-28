import { query } from '@/lib/db';
import { runBrowserCode } from '@/lib/scraper/client';
import { SITE_ADAPTER_CODE } from '@/lib/scraper/cloud-code';
import type { ScrapedPostRecord } from '@/lib/scraper/ingest';

/**
 * Cloud adapters for the newer houses. Every network request (origin warm-up,
 * bot-challenge clearance, listing/sitemap/API fetch) runs inside Browserless.
 */

export type CloudAdapter = 'sheeshfans' | 'enfcmnf' | 'erome' | 'videocelebs';

export interface AdapterSite {
  id: string;
  base_url: string;
  scrape_config?: { adapter?: string; listingPages?: number } | null;
}

export function cloudAdapterOf(site: AdapterSite): CloudAdapter | null {
  const raw = site.scrape_config?.adapter;
  return raw === 'sheeshfans' || raw === 'enfcmnf' || raw === 'erome' || raw === 'videocelebs' ? raw : null;
}

interface AdapterOutput {
  records?: ScrapedPostRecord[];
  scanned?: number;
  scannedMaps?: number;
  albumsFound?: number;
  errors?: number;
  warmTitle?: string;
  warmMs?: number;
  elapsedMs?: number;
}

export interface CloudAdapterResult {
  records: ScrapedPostRecord[];
  scanned: number;
  errors: number;
  keyLabel?: string;
  elapsedMs?: number;
}

export async function runCloudAdapter(
  site: AdapterSite,
  opts: { pages: number; limit: number; maxAlbums: number; backfill?: boolean },
): Promise<CloudAdapterResult> {
  const adapter = cloudAdapterOf(site);
  if (!adapter) throw new Error('Site has no cloud adapter.');
  const origin = site.base_url.replace(/\/+$/, '');

  // Send only the URLs we already store for this house so the cloud job can skip
  // them and walk deeper into the sitemap / archive on the next run.
  // Backfills of very large archives (SheeshFans ~27k videos) need the full list.
  const known = await query<{ url: string }>(
    `SELECT url FROM posts WHERE site_id = $1 ORDER BY scraped_at DESC LIMIT 50000`,
    [site.id],
  );
  const backfill = opts.backfill === true;

  const res = await runBrowserCode<AdapterOutput>(
    SITE_ADAPTER_CODE,
    {
      adapter,
      origin,
      pages: backfill ? 30 : Math.max(1, Math.min(20, Math.floor(opts.pages))),
      limit: backfill ? 2000 : Math.max(1, opts.limit),
      maxAlbums: backfill ? 3000 : Math.max(1, opts.maxAlbums),
      knownUrls: known.rows.map((r) => r.url),
      budgetMs: backfill ? 95000 : 75000,
      backfill,
    },
    { stealth: true },
  );

  const keyLabel = res._keyId ? `#${res._keyId}${res._keyLabel ? ` ${res._keyLabel}` : ''}` : undefined;
  return {
    records: Array.isArray(res.records) ? res.records : [],
    scanned: Number(res.scanned || 0),
    errors: Number(res.errors || 0),
    keyLabel,
    elapsedMs: Number(res.elapsedMs || 0),
  };
}
