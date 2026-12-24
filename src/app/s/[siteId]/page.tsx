import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Flame, Shuffle, TrendingUp } from 'lucide-react';

import { PostCard } from '@/components/PostCard';
import { PostFeed } from '@/components/PostFeed';
import { SortChips } from '@/components/SortChips';
import { formatCompactNumber, formatRelativeTime } from '@/lib/format';
import { getSite, listPosts, type SortKey } from '@/lib/queries';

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

export default async function SitePage({ params, searchParams }: { params: { siteId: string }; searchParams: { sort?: string; q?: string; category?: string } }) {
  const site = await getSite(params.siteId);
  if (!site) notFound();
  const sort: SortKey = SORTS.includes(searchParams.sort as SortKey) ? (searchParams.sort as SortKey) : 'newest';
  const [page, top] = await Promise.all([
    listPosts({ siteId: site.id, sort, page: 1, perPage: PAGE_SIZE, q: searchParams.q, category: searchParams.category }),
    listPosts({ siteId: site.id, sort: 'trending', page: 1, perPage: 6 }),
  ]);

  const accent = site.accent;
  const accent2 = site.accent2;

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
              <Link href="/random" prefetch={false} className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-4 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground">
                <Shuffle className="size-3.5" aria-hidden /> Random
              </Link>
              <Link href={`/s/${site.id}?sort=trending`} className="signal-gradient inline-flex items-center gap-1.5 rounded-pill px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-glow">
                <TrendingUp className="size-3.5" aria-hidden /> Hot in {site.name}
              </Link>
            </div>
          </div>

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
        {/* ── Hot-in-house rail ─────────────────────────────────────────────── */}
        {top.items.length > 0 && sort === 'newest' ? (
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

        {/* ── All posts ─────────────────────────────────────────────────────── */}
        <section className="mt-10 space-y-4 pb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-extrabold tracking-[-0.03em]">Every post</h2>
            <SortChips basePath={`/s/${site.id}`} current={sort} extra={{ q: searchParams.q, category: searchParams.category }} />
          </div>
          <PostFeed
            key={`${site.id}:${sort}:${searchParams.q ?? ''}:${searchParams.category ?? ''}`}
            initial={page}
            query={{ site: site.id, sort, perPage: PAGE_SIZE, q: searchParams.q, category: searchParams.category }}
            empty={<p className="rounded-card border border-line bg-surface p-6 text-sm text-foreground-muted">No posts match on {site.name} yet.</p>}
          />
        </section>
      </div>
    </div>
  );
}
