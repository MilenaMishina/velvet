import type { Metadata } from 'next';

import { AdminDashboard } from '@/components/admin/AdminDashboard';
import { AdminLogin } from '@/components/admin/AdminLogin';
import { isAdminRequest } from '@/lib/admin';
import { listProviders, PROVIDER_KINDS } from '@/lib/ai';
import { adminUserRows } from '@/lib/auth';
import { getSettings, many, one } from '@/lib/db';
import { adminStats, listGallery, listSitesWithCounts } from '@/lib/queries';
import { keyPoolSummary, listMaskedKeys } from '@/lib/scraper/keys';

export const metadata: Metadata = { title: 'Admin — Velvet', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  if (!(await isAdminRequest())) return <AdminLogin />;

  const [stats, sites, usersRes, runs, keys, pool, settings, gallery, posts, recentEngagement, providers] = await Promise.all([
    adminStats(),
    listSitesWithCounts(),
    adminUserRows(200),
    many<Record<string, unknown>>(`SELECT id, site_id, trigger, started_at::text, finished_at::text, status, pages, added, updated, errors, notes FROM scrape_runs ORDER BY id DESC LIMIT 20`),
    listMaskedKeys(),
    keyPoolSummary(),
    getSettings(),
    listGallery(false),
    many<Record<string, unknown>>(`SELECT p.id, p.site_id, s.name AS site_name, p.title, p.slug, p.kind, p.thumbnail_url, p.views, p.likes, p.media_count, p.status, p.locked, p.price, p.published_at::text, p.scraped_at::text, p.pinned_at::text FROM posts p JOIN sites s ON s.id = p.site_id ORDER BY (p.pinned_at IS NOT NULL) DESC, p.pinned_at DESC NULLS LAST, COALESCE(p.published_at, p.scraped_at) DESC LIMIT 80`),
    one<{ views24: number; likes24: number; top_today: string | null }>(`
      SELECT (SELECT COUNT(*) FROM post_views WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS views24,
             (SELECT COUNT(*) FROM likes WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS likes24,
             (SELECT p.title FROM posts p ORDER BY p.views DESC NULLS LAST LIMIT 1) AS top_today`),
    listProviders(),
  ]);

  const users = usersRes.ok ? usersRes.data : [];
  const userError = usersRes.ok ? null : usersRes.error;

  return (
    <AdminDashboard
      initial={{
        stats,
        sites,
        users,
        userError,
        runs: runs.map((r) => ({
          id: Number(r.id), siteId: r.site_id ? String(r.site_id) : null, trigger: String(r.trigger), startedAt: String(r.started_at), finishedAt: r.finished_at ? String(r.finished_at) : null,
          status: String(r.status), pages: Number(r.pages ?? 0), added: Number(r.added ?? 0), updated: Number(r.updated ?? 0), errors: Number(r.errors ?? 0), notes: r.notes ?? {},
        })),
        keys,
        pool,
        settings,
        providers: providers.map((p) => ({ ...p, api_key: p.api_key ? `${p.api_key.slice(0, 5)}…${p.api_key.slice(-4)}` : '' })),
        providerKinds: PROVIDER_KINDS,
        gallery,
        posts: posts.map((p) => ({
          id: String(p.id), siteId: String(p.site_id), siteName: String(p.site_name), title: String(p.title), slug: String(p.slug), kind: String(p.kind),
          thumbnailUrl: p.thumbnail_url ? String(p.thumbnail_url) : null, views: Number(p.views ?? 0), likes: Number(p.likes ?? 0), mediaCount: Number(p.media_count ?? 0),
          status: String(p.status), locked: Boolean(p.locked), price: Number(p.price ?? 0),
          publishedAt: p.published_at ? String(p.published_at) : null, scrapedAt: String(p.scraped_at), pinnedAt: p.pinned_at ? String(p.pinned_at) : null,
        })),
        engagement: { views24: recentEngagement?.views24 ?? 0, likes24: recentEngagement?.likes24 ?? 0 },
      }}
    />
  );
}
