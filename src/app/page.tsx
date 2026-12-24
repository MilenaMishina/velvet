import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, Flame, Radio, Sparkles, TrendingUp } from 'lucide-react';

import { PostCard } from '@/components/PostCard';
import { PostFeed } from '@/components/PostFeed';
import { SiteCard } from '@/components/SiteCard';
import { formatCompactNumber } from '@/lib/format';
import { getHomeData, listGallery } from '@/lib/queries';

export const metadata: Metadata = {
  title: 'Velvet — every house, one index',
  description: 'Browse the adult video houses Velvet indexes — DesiHub, DesiBabe and more, newest first.',
};

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const data = await getHomeData();
  const gallery = (await listGallery(true)).slice(0, 4);
  const trending = data.trending.slice(0, 10);
  const houses = data.sites.filter((s) => s.enabled);

  return (
    <div className="mx-auto max-w-[1720px] px-4 sm:px-6 lg:px-8">
      {/* ── Statement band ─────────────────────────────────────────────────── */}
      <section aria-labelledby="hero-heading" className="relative overflow-hidden pb-8 pt-10 sm:pt-14">
        <div className="max-w-3xl">
          <p className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface/70 px-3 py-1 text-xs font-semibold text-foreground-muted">
            <span className="signal-gradient size-1.5 rounded-full" aria-hidden />
            {formatCompactNumber(data.stats.posts)} posts · {formatCompactNumber(data.stats.videos)} videos · {data.stats.sites} houses
          </p>
          <h1 id="hero-heading" className="mt-5 font-display text-[2.4rem] font-extrabold leading-[0.98] tracking-[-0.045em] sm:text-6xl lg:text-7xl">
            The after-hours index
            <span className="block text-foreground-muted">of the houses you follow.</span>
          </h1>
          <p className="mt-5 max-w-xl text-[0.95rem] leading-relaxed text-foreground-muted sm:text-base">
            Pick a house to browse its full catalogue, or scroll the wall of fresh uploads from every site.
            {data.stats.today > 0 ? ` ${formatCompactNumber(data.stats.today)} new posts landed in the last 24 hours.` : ''}
          </p>
        </div>
      </section>

      {/* ── Houses ─────────────────────────────────────────────────────────── */}
      <section aria-labelledby="houses-heading" className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="houses-heading" className="font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">The houses</h2>
            <p className="mt-1 text-sm text-foreground-muted">Tap a house to open its own Velvet page — only that site’s posts.</p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {houses.map((site, i) => <SiteCard key={site.id} site={site} index={i} />)}
          {/* Coming-soon slot keeps the grid honest about scale (10 houses planned). */}
          <div className="relative flex min-h-[15.5rem] flex-col justify-between overflow-hidden rounded-card border border-dashed border-line-strong/70 bg-surface/40 p-5 sm:p-6">
            <div className="flex items-center gap-3.5">
              <span className="grid size-14 place-items-center rounded-2xl border border-dashed border-line-strong text-foreground-subtle sm:size-16">
                <Sparkles className="size-5" aria-hidden />
              </span>
              <div>
                <p className="font-display text-xl font-extrabold tracking-[-0.03em] text-foreground-muted">More houses</p>
                <p className="mt-0.5 text-xs font-semibold text-foreground-subtle">Added from the admin console</p>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-foreground-subtle">
              New sites slot in here automatically and get their own page, scrape schedule and house colour.
            </p>
          </div>
        </div>
      </section>

      {/* ── Trending today ─────────────────────────────────────────────────── */}
      {trending.length > 0 ? (
        <section aria-labelledby="trending-heading" className="mt-14">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <h2 id="trending-heading" className="inline-flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">
                <TrendingUp className="size-5 text-brass" aria-hidden />
                Trending today
              </h2>
              <p className="mt-1 text-sm text-foreground-muted">Ranked by watch time and likes in the last 24 hours.</p>
            </div>
            <Link href="/trending" className="inline-flex items-center gap-1 text-xs font-bold text-foreground-subtle transition-colors hover:text-primary">
              Full board <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {trending.map((post, i) => (
              <div key={post.id} className="w-[10.5rem] shrink-0 snap-start sm:w-[11.5rem]">
                <PostCard post={post} rank={i + 1} size="compact" />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* ── Pinned ─────────────────────────────────────────────────────────── */}
      {data.pinned.length > 0 ? (
        <section aria-labelledby="pinned-heading" className="mt-14">
          <div className="mb-4 flex items-end justify-between gap-4">
            <h2 id="pinned-heading" className="font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">Pinned by the editors</h2>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-6">
            {data.pinned.map((post) => <PostCard key={post.id} post={post} size="compact" />)}
          </div>
        </section>
      ) : null}

      {/* ── Gallery teaser ─────────────────────────────────────────────────── */}
      {gallery.length > 0 ? (
        <section aria-labelledby="gallery-heading" className="mt-14">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <h2 id="gallery-heading" className="inline-flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">
                <Sparkles className="size-5 text-brass" aria-hidden />
                Gallery
              </h2>
              <p className="mt-1 text-sm text-foreground-muted">Hand-picked photo sets from the Velvet editors.</p>
            </div>
            <Link href="/gallery" className="inline-flex items-center gap-1 text-xs font-bold text-foreground-subtle transition-colors hover:text-primary">
              Open gallery <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {gallery.map((g) => (
              <Link key={g.id} href="/gallery" className="group relative block aspect-[4/5] overflow-hidden rounded-card border border-line bg-surface-sunken">
                <img src={g.imageUrl} alt={g.title || 'Gallery photo'} loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/75 to-transparent" />
                {g.title ? <p className="absolute inset-x-3 bottom-2.5 line-clamp-1 text-xs font-semibold text-white">{g.title}</p> : null}
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* ── Live teaser ────────────────────────────────────────────────────── */}
      <section className="mt-14">
        <Link href="/live" className="group relative flex flex-col justify-between gap-4 overflow-hidden rounded-card border border-line bg-surface p-6 transition-colors hover:border-primary/50 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <span className="relative grid size-12 shrink-0 place-items-center rounded-full border border-line bg-surface-raised">
              <Radio className="size-5 text-primary" aria-hidden />
              <span className="absolute inset-0 rounded-full border border-primary/60 animate-pulse-ring" aria-hidden />
            </span>
            <div>
              <p className="font-display text-xl font-extrabold tracking-[-0.02em]">Velvet Live</p>
              <p className="mt-0.5 text-sm text-foreground-muted">Live rooms are in the works — coming to Velvet next.</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-foreground-subtle transition-colors group-hover:text-primary">
            Peek inside <ArrowUpRight className="size-3.5" aria-hidden />
          </span>
        </Link>
      </section>

      {/* ── Fresh uploads ──────────────────────────────────────────────────── */}
      <section aria-labelledby="latest-heading" className="mt-14">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 id="latest-heading" className="inline-flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">
              <Flame className="size-5 text-primary" aria-hidden />
              Fresh uploads
            </h2>
            <p className="mt-1 text-sm text-foreground-muted">Newest posts across every house, ordered by publish date.</p>
          </div>
        </div>
        <PostFeed
          initial={{ items: data.newest, hasMore: data.stats.posts > data.newest.length, total: data.stats.posts, page: 1, perPage: 18 }}
          query={{ sort: 'newest', perPage: 18 }}
          empty={<p className="text-sm text-foreground-muted">Nothing indexed yet — run a scrape from the admin console.</p>}
        />
      </section>
    </div>
  );
}
