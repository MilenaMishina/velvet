import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Flame, LayoutGrid, Shuffle, TrendingUp } from 'lucide-react';

import { Pagination } from '@/components/Pagination';
import { PostCard } from '@/components/PostCard';
import { SortChips } from '@/components/SortChips';
import { formatCompactNumber, formatRelativeTime } from '@/lib/format';
import { getSite, listPosts, listSitesWithCounts, type SortKey } from '@/lib/queries';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const SORTS: SortKey[] = ['newest', 'trending', 'viewed', 'liked', 'oldest'];
const PAGE_SIZE = 24;

export async function generateMetadata({ params }: { params: { siteId: string } }): Promise<Metadata> {
  const site = await getSite(params.siteId);
  if (!site) return { title: 'House not found' };
  return {
    title: `${site.name} — every post`,
    description: site.description || site.tagline || `${site.name} posts indexed on Velvet.`,
  };
}

export default async function SitePage({
  params, searchParams,
}: {
  params: { siteId: string };
  searchParams: { sort?: string; q?: string; category?: string; page?: string };
}) {
  const site = await getSite(params.siteId);
  if (!site) notFound();
  const sort: SortKey = SORTS.includes(searchParams.sort as SortKey) ? (searchParams.sort as SortKey) : 'newest';
  const requestedPage = Math.max(1, Number.parseInt(searchParams.page || '1', 10) || 1);
  const [sites, firstPage, top] = await Promise.all([
    listSitesWithCounts(),
    listPosts({ siteId: site.id, sort, page: requestedPage, perPage: PAGE_SIZE, q: searchParams.q, category: searchParams.category }),
    listPosts({ siteId: site.id, sort: 'trending', page: 1, perPage: 6 }),
  ]);

  // Clamp an out-of-range page to the last real page.
  const lastPage = Math.max(1, Math.ceil(firstPage.total / PAGE_SIZE));
  const page = requestedPage > lastPage && firstPage.total > 0
    ? await listPosts({ siteId: site.id, sort, page: lastPage, perPage: PAGE_SIZE, q: searchParams.q, category: searchParams.category })
    : firstPage;

  const accent = site.accent;
  const accent2 = site.accent2;
  const houses = sites.filter((s) => s.enabled);
  const totalPages = Math.max(1, Math.ceil(page.total / PAGE_SIZE));
  const showHotRail = sort === 'newest' && page.page === 1 && !searchParams.q && !searchParams.category && top.items.length > 0;

  return (
    <div>
      {/* ── House banner ───────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-line">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: `radial-gradient(70rem 26rem at 12% -20%, ${accent}33, transparent 62%), radial-gradient(50rem 24rem at 92% 0%, ${accent2}22, transparent 60%)` }}
        />
        <div aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: `linear-gradient(90deg, ${accent}, ${accent2})` }} />
        <div className="relative mx-auto max-w-[1720px] px-4 pb-8 pt-7 sm:px-6 lg:px-8">
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground-subtle transition-colors hover:text-foreground">
            <ArrowLeft className="size-3.5" aria-hidden /> All houses
          </Link>
          <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4 sm:gap-5">
              <span className="grid size-[4.5rem] shrink-0 place-items-center overflow-hidden rounded-2xl bg-white shadow-card ring-2 sm:size-24" style={{ ['--tw-ring-color' as string]: `${accent}99` }}>
                {site.logoUrl ? <img src={site.logoUrl} alt={`${site.name} logo`} className="size-full object-cover" /> : <span className="font-display text-2xl font-extrabold" style={{ color: accent }}>{site.name.slice(0, 2)}</span>}
              </span>
              <div className="min-w-0">
                <h1 className="font-display text-[2.1rem] font-extrabold leading-none tracking-[-0.045em] sm:text-5xl">{site.name}</h1>
                <p className="mt-1.5 text-sm font-semibold text-foreground-muted">{site.domain} · {site.tagline}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link href={`/random?site=${encodeURIComponent(site.id)}`} prefetch={false} title={`Random post from ${site.name}`} className="group inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-4 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground">
                <Shuffle className="size-3.5 transition-transform duration-300 group-hover:rotate-12" aria-hidden /> Random
              </Link>
              <Link href={`/s/${site.id}?sort=trending`} className="signal-gradient inline-flex items-center gap-1.5 rounded-pill px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-glow">
                <TrendingUp className="size-3.5" aria-hidden /> Hot in {site.name}
              </Link>
            </div>
          </div>

          {/* House switcher — jump between every house's own page */}
          {houses.length > 1 ? (
            <nav aria-label="Houses" className="mt-6 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[0.64rem] font-extrabold uppercase tracking-[0.14em] text-foreground-subtle">
                <LayoutGrid className="size-3.5" aria-hidden /> Houses
              </span>
              {houses.map((h) => (
                <Link key={h.id} href={`/s/${h.id}`} aria-current={h.id === site.id ? 'page' : undefined} className={cn('chip', h.id === site.id && 'chip-active')}>
                  {h.name}
                </Link>
              ))}
              <Link href="/search" className="chip">All tags</Link>
            </nav>
          ) : null}

          <dl className="mt-7 grid max-w-2xl grid-cols-3 gap-3 text-center sm:text-left">
            <div className="rounded-control border border-line bg-surface/60 px-4 py-3">
              <dt className="text-[0.65rem] font-bold uppercase tracking-[0.1em] text-foreground-subtle">Posts</dt>
              <dd className="mt-0.5 font-display text-2xl font-extrabold tabular-nums">{formatCompactNumber(site.postCount)}</dd>
            </div>
            <div className="rounded-control border border-line bg-surface/60 px-4 py-3">
              <dt className="text-[0.65rem] font-bold uppercase tracking-[0.1em] text-foreground-subtle">Videos</dt>
              <dd className="mt-0.5 font-display text-2xl font-extrabold tabular-nums">{formatCompactNumber(site.videoCount)}</dd>
            </div>
            <div className="rounded-control border border-line bg-surface/60 px-4 py-3">
              <dt className="text-[0.65rem] font-bold uppercase tracking-[0.1em] text-foreground-subtle">Last scrape</dt>
              <dd className="mt-1 text-sm font-bold" suppressHydrationWarning>{site.lastScrapedAt ? formatRelativeTime(site.lastScrapedAt) : 'pending'}</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="mx-auto max-w-[1720px] px-4 sm:px-6 lg:px-8">
        {/* ── Hot-in-house rail (first page only) ───────────────────────────── */}
        {showHotRail ? (
          <section aria-labelledby="hot-house" className="mt-8">
            <h2 id="hot-house" className="mb-3 inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-[-0.02em]">
              <Flame className="size-4.5" style={{ color: accent }} aria-hidden /> Hot on {site.name}
            </h2>
            <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
              {top.items.map((post) => (
                <div key={post.id} className="w-[10.5rem] shrink-0 snap-start sm:w-[11.5rem]">
                  <PostCard post={post} size="compact" />
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* ── All posts (24 per page) ───────────────────────────────────────── */}
        <section id="posts" className="mt-10 space-y-5 pb-6 scroll-mt-24">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-extrabold tracking-[-0.03em]">
                {searchParams.q || searchParams.category ? 'Filtered posts' : 'Every post'}
              </h2>
              <p className="mt-1 text-sm text-foreground-muted">
                {page.total.toLocaleString()} {page.total === 1 ? 'post' : 'posts'}
                {totalPages > 1 ? <> · Page {page.page} of {totalPages} · {PAGE_SIZE} per page</> : null}
              </p>
            </div>
            <SortChips basePath={`/s/${site.id}`} current={sort} extra={{ q: searchParams.q, category: searchParams.category }} />
          </div>

          {page.items.length === 0 ? (
            <p className="rounded-card border border-line bg-surface p-6 text-sm text-foreground-muted">
              {searchParams.q || searchParams.category ? `No posts match on ${site.name}.` : `No posts on ${site.name} yet.`}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
                {page.items.map((post, i) => <PostCard key={post.id} post={post} priority={page.page === 1 && i < 5} />)}
              </div>
              <Pagination
                page={page.page}
                perPage={PAGE_SIZE}
                total={page.total}
                basePath={`/s/${site.id}`}
                query={{ sort, q: searchParams.q, category: searchParams.category }}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
