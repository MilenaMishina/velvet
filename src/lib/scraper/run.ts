import { query, one, tx, getSettings } from '@/lib/db';
import { ensureSites } from '@/lib/scraper/sites';
import { runBrowserJob, ScraperError, type JobItem } from '@/lib/scraper/client';
import { applyPostRecords, type ScrapedPostRecord, postIdFor } from '@/lib/scraper/ingest';
import { cloudAdapterOf, runCloudAdapter } from '@/lib/scraper/adapters';

/**
 * Scrape orchestrator — runs one pass over every enabled site:
 *   1. sitemap discovery (new /post/<slug> URLs not in the DB yet)
 *   2. the newest listing pages (/page/1..N) to catch fresh drops immediately
 *   3. post pages fetched through the Browserless key pool (rotates on exhaustion)
 *
 * A run is recorded in `scrape_runs`. It is safe to call concurrently from the
 * scheduler and the admin button: an in-process mutex skips overlapping runs.
 */

declare global {
  // eslint-disable-next-line no-var
  var __velvetScrapeLock: { running: boolean; startedAt: number; label: string } | undefined;
}

export interface SiteRow {
  id: string;
  name: string;
  base_url: string;
  enabled: boolean;
  scrape_config: { sitemap?: string; listingPattern?: string; listingPages?: number; adapter?: string };
}

export function isScrapeRunning(): boolean {
  return Boolean(globalThis.__velvetScrapeLock?.running);
}

export async function listSites(onlyEnabled = false): Promise<SiteRow[]> {
  await ensureSites();
  await query(`UPDATE sites SET scrape_config = COALESCE(scrape_config, '{}'::jsonb)`);
  const res = await query<SiteRow>(`SELECT id, name, base_url, enabled, scrape_config FROM sites ${onlyEnabled ? 'WHERE enabled = TRUE' : ''} ORDER BY position ASC, name ASC`);
  return res.rows;
}

export interface RunSummary {
  runId: number;
  ok: boolean;
  skipped?: boolean;
  perSite: Record<string, { discovered: number; fetched: number; added: number; updated: number; unchanged: number; errors: number }>;
  totals: { fetched: number; added: number; updated: number; errors: number };
  keysUsed: string[];
  message?: string;
}

async function discoverSitemap(site: SiteRow): Promise<string[]> {
  const path = site.scrape_config?.sitemap || '/sitemap.xml';
  const res = await runBrowserJob({ site: site.base_url, items: [{ url: site.base_url.replace(/\/+$/, '') + path, type: 'sitemap' }], concurrency: 1, budgetMs: 30000 });
  const r = res.results?.[0] as { ok?: boolean; urls?: string[] } | undefined;
  return r?.ok && Array.isArray(r.urls) ? r.urls : [];
}

async function discoverListing(site: SiteRow, pages: number): Promise<string[]> {
  const pattern = site.scrape_config?.listingPattern || '/page/{n}';
  const items: JobItem[] = [];
  for (let i = 1; i <= Math.max(1, pages); i++) items.push({ url: site.base_url.replace(/\/+$/, '') + pattern.replace('{n}', String(i)), type: 'listing' });
  const out: string[] = [];
  const res = await runBrowserJob({ site: site.base_url, items, concurrency: 3, budgetMs: 40000 });
  for (const r of res.results || []) {
    const posts = (r as { posts?: Array<{ url?: string }> }).posts || [];
    for (const p of posts) if (p?.url && /\/post\/[^/]+/.test(p.url)) out.push(p.url.split(/[?#]/)[0]!);
  }
  return out;
}

/** Fetch a list of URLs in cloud sessions of `batchSize` items and ingest them. */
async function fetchAndIngest(site: SiteRow, urls: string[], batchSize: number, keysUsed: Set<string>): Promise<{ fetched: number; added: number; updated: number; unchanged: number; errors: number }> {
  const out = { fetched: 0, added: 0, updated: 0, unchanged: 0, errors: 0 };
  const queue = urls.slice();
  let consecutiveFailures = 0;
  while (queue.length) {
    if (consecutiveFailures >= 3) break;
    const batch = queue.slice(0, Math.max(1, batchSize));
    let res;
    try {
      res = await runBrowserJob({ site: site.base_url, items: batch.map((u) => ({ url: u, type: 'post' })), concurrency: 6, budgetMs: 78000 });
    } catch (error) {
      out.errors += batch.length;
      consecutiveFailures++;
      if (error instanceof ScraperError && (error.code === 'no_keys' || error.code === 'invalid')) break;
      continue;
    }
    if (res._keyId) keysUsed.add(`#${res._keyId}${res._keyLabel ? ` ${res._keyLabel}` : ''}`);
    const remaining = new Set((res.remaining || []).map((r) => r.url));
    const doneUrls = new Set((res.results || []).map((r) => String(r.queue_url || r.url)));
    const records: ScrapedPostRecord[] = [];
    for (const r of res.results || []) {
      if (r.ok) records.push(r as unknown as ScrapedPostRecord);
      else out.errors++;
    }
    out.fetched += records.length;
    const applied = await applyPostRecords(site.id, records);
    out.added += applied.added; out.updated += applied.updated; out.unchanged += applied.unchanged;
    queue.splice(0, batch.length);
    const notDone = batch.filter((u) => !doneUrls.has(u) && !remaining.has(u));
    // Re-queue items the session budget didn't reach (bounded by 2 retries via length check).
    for (const u of notDone) queue.push(u);
    if (records.length === 0 && remaining.size > 0) { consecutiveFailures++; } else { consecutiveFailures = 0; }
  }
  return out;
}

export async function runScrape(options: { trigger?: string; siteIds?: string[]; pages?: number; batchSize?: number; skipSitemap?: boolean; backfill?: boolean } = {}): Promise<RunSummary> {
  const lock = globalThis.__velvetScrapeLock;
  if (lock?.running && Date.now() - lock.startedAt < 15 * 60 * 1000) {
    return { runId: 0, ok: false, skipped: true, perSite: {}, totals: { fetched: 0, added: 0, updated: 0, errors: 0 }, keysUsed: [], message: 'A scrape is already running.' };
  }
  globalThis.__velvetScrapeLock = { running: true, startedAt: Date.now(), label: options.trigger || 'manual' };

  const settings = await getSettings();
  const batchSize = options.batchSize ?? (Number(settings.scrape_batch_size) || 120);
  const pages = options.pages ?? (Number(settings.scrape_pages_per_site) || 3);
  const sites = (await listSites(true)).filter((s) => !options.siteIds || options.siteIds.includes(s.id));
  const keysUsed = new Set<string>();
  const perSite: RunSummary['perSite'] = {};
  const totals = { fetched: 0, added: 0, updated: 0, errors: 0 };

  const runRow = await one<{ id: number }>(`INSERT INTO scrape_runs (site_id, trigger) VALUES ($1, $2) RETURNING id`, [sites.length === 1 ? sites[0]!.id : null, options.trigger || 'manual']);
  const runId = runRow!.id;
  let ok = true;
  try {
    for (const site of sites) {
      const stats = { discovered: 0, fetched: 0, added: 0, updated: 0, unchanged: 0, errors: 0 };
      perSite[site.id] = stats;

      // Newer houses use a dedicated Browserless cloud adapter (stealth browser,
      // per-site sitemap / API / listing logic). No local network access is used.
      if (cloudAdapterOf(site)) {
        try {
          // Backfill mode: deep archive walk (big per-pass caps, ~95s cloud budget).
          // Normal mode: refresh the newest listing pages/sitemaps only.
          const backfill = options.backfill === true;
          const limit = backfill ? 2000 : Math.max(batchSize, 240);
          const out = await runCloudAdapter(site, {
            pages,
            limit,
            maxAlbums: backfill ? 3000 : Math.min(limit, Math.max(pages * 10, 24)),
            backfill,
          });
          if (out.keyLabel) keysUsed.add(out.keyLabel);
          const applied = await applyPostRecords(site.id, out.records);
          stats.discovered = out.scanned;
          stats.fetched = out.records.length;
          stats.added = applied.added;
          stats.updated = applied.updated;
          stats.unchanged = applied.unchanged;
          stats.errors += out.errors;
          totals.fetched += out.records.length;
          totals.added += applied.added;
          totals.updated += applied.updated;
          totals.errors += stats.errors;
        } catch (error) {
          stats.errors++;
          totals.errors++;
          console.error(`[scraper] ${site.id} adapter failed:`, error instanceof Error ? error.message : error);
        }
        await query(`UPDATE sites SET last_scraped_at = NOW(), updated_at = NOW() WHERE id = $1`, [site.id]);
        continue;
      }

      // 1) listing pages + sitemap → candidate post URLs not in the DB yet
      let candidates: string[] = [];
      try {
        const listed = await discoverListing(site, pages);
        candidates.push(...listed);
      } catch { stats.errors++; }
      if (!options.skipSitemap) {
        try {
          const sitemapUrls = await discoverSitemap(site);
          const postUrls = sitemapUrls.filter((u) => /\/post\/[^/]+/.test(u)).map((u) => u.split(/[?#]/)[0]!);
          const known = new Set((await query<{ url: string }>(`SELECT url FROM posts WHERE site_id = $1`, [site.id])).rows.map((r) => r.url));
          const fresh = postUrls.filter((u) => !known.has(u));
          // Cap a single run's new-post fetch; the scheduler picks up the rest on later runs.
          candidates.unshift(...fresh.slice(0, Math.max(batchSize, 240)));
          if (fresh.length > 0) stats.discovered = fresh.length;
        } catch { stats.errors++; }
      }
      const uniq = [...new Set(candidates.map((u) => u.split(/[?#]/)[0]!))];
      stats.discovered = Math.max(stats.discovered, uniq.length);
      const result = await fetchAndIngest(site, uniq, batchSize, keysUsed);
      stats.fetched = result.fetched; stats.added = result.added; stats.updated = result.updated; stats.unchanged = result.unchanged; stats.errors += result.errors;
      totals.fetched += result.fetched; totals.added += result.added; totals.updated += result.updated; totals.errors += stats.errors;
      await query(`UPDATE sites SET last_scraped_at = NOW(), updated_at = NOW() WHERE id = $1`, [site.id]);
    }
  } catch (error) {
    ok = false;
    console.error('[scraper] run failed:', error instanceof Error ? error.stack : error);
  } finally {
    globalThis.__velvetScrapeLock = undefined;
    await tx(async (c) => {
      await c.query(
        `UPDATE scrape_runs SET finished_at = NOW(), status = $2, pages = $3, added = $4, updated = $5, errors = $6, notes = $7::jsonb WHERE id = $1`,
        [runId, ok ? 'success' : 'error', pages, totals.added, totals.updated, totals.errors, JSON.stringify({ perSite, keysUsed: [...keysUsed] })],
      );
    });
  }
  return { runId, ok, perSite, totals, keysUsed: [...keysUsed] };
}

/* ------------------------------------------------------------------------- *
 * In-process scheduler: every N hours, scrape the latest posts from every site.
 * ------------------------------------------------------------------------- */

declare global {
  // eslint-disable-next-line no-var
  var __velvetSchedulerTimer: ReturnType<typeof setInterval> | undefined;
  var __velvetSchedulerLast: number | undefined;
}

export function startScheduler(): void {
  if (globalThis.__velvetSchedulerTimer) return;
  const tick = async () => {
    try {
      // Close out runs orphaned by a crash/restart so they cannot block the schedule.
      await query(`UPDATE scrape_runs SET status = 'interrupted', finished_at = COALESCE(finished_at, NOW()) WHERE status = 'running' AND started_at < NOW() - INTERVAL '20 minutes'`);
      // Weekly Arena payouts: idempotent, also triggered lazily by arena reads.
      try {
        const { settleClosedArenaWeeks } = await import('@/lib/arena');
        const settled = await settleClosedArenaWeeks();
        if (settled.length) console.log('[scheduler] arena weekly payouts:', JSON.stringify(settled));
      } catch (error) {
        console.warn('[scheduler] arena settlement failed:', error instanceof Error ? error.message : error);
      }
      const settings = await getSettings();
      if (settings.auto_scrape_enabled === '0') return;
      const hours = Math.max(1, Number(settings.scrape_interval_hours) || 24);
      // Any recent run (success or not) counts — an interrupted run shouldn't cause a retry storm.
      const lastRun = await one<{ started_at: string }>(`SELECT started_at::text FROM scrape_runs ORDER BY id DESC LIMIT 1`);
      const last = lastRun ? Date.parse(lastRun.started_at) : 0;
      if (Date.now() - last < hours * 3600 * 1000) return;
      if (isScrapeRunning()) return;
      console.log('[scheduler] auto scrape starting');
      const r = await runScrape({ trigger: 'auto' });
      console.log('[scheduler] auto scrape done:', JSON.stringify({ added: r.totals.added, updated: r.totals.updated, errors: r.totals.errors }));
    } catch (error) {
      console.warn('[scheduler] tick failed:', error instanceof Error ? error.message : error);
    }
  };
  globalThis.__velvetSchedulerTimer = setInterval(() => { void tick(); }, 5 * 60 * 1000);
  // Don't hold the process open in dev.
  if (typeof globalThis.__velvetSchedulerTimer === 'object' && 'unref' in globalThis.__velvetSchedulerTimer) {
    (globalThis.__velvetSchedulerTimer as { unref?: () => void }).unref?.();
  }
  setTimeout(() => { void tick(); }, 15_000);
}

export { postIdFor };
