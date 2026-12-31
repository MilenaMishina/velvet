import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { ArrowUpRight, Eye, Flame, Heart, Play, Sparkles, TrendingUp } from 'lucide-react';

import { HeroFX } from '@/components/HeroFX';
import { HomeLiveStrip } from '@/components/HomeLiveStrip';
import { Pagination } from '@/components/Pagination';
import { PostCard } from '@/components/PostCard';
import { RecentlyViewed } from '@/components/RecentlyViewed';
import { Reveal } from '@/components/Reveal';
import { SiteCard } from '@/components/SiteCard';
import { getSettings } from '@/lib/db';
import { formatCompactNumber } from '@/lib/format';
import { getHomeData, listPosts } from '@/lib/queries';
import { safeMode } from '@/lib/safe-mode';

const HOME_PAGE_SIZE = 24;

export const metadata: Metadata = {
  title: 'Velvet — every house, one index',
  description: 'Browse the adult video houses Velvet indexes — VideoCelebs, SheeshFans, ENF CMNF, DesiHub, DesiBabe, EroMe and more, newest first.',
};

export const dynamic = 'force-dynamic';

export default async function HomePage({ searchParams }: { searchParams: { page?: string } }) {
  const requestedPage = Math.max(1, Number.parseInt(searchParams.page || '1', 10) || 1);
  const [data, settings, firstPage, safe] = await Promise.all([
    getHomeData(),
    getSettings(),
    listPosts({ sort: 'newest', page: requestedPage, perPage: HOME_PAGE_SIZE, excludePinned: true }),
    safeMode(),
  ]);
  const lastPage = Math.max(1, Math.ceil(firstPage.total / HOME_PAGE_SIZE));
  const latest = requestedPage > lastPage && firstPage.total > 0
    ? await listPosts({ sort: 'newest', page: lastPage, perPage: HOME_PAGE_SIZE, excludePinned: true })
    : firstPage;
  const totalPages = Math.max(1, Math.ceil(latest.total / HOME_PAGE_SIZE));
  // Safe mode hides the showcase hero too: its deck must never show real photos.
  const showHero = settings.hero_enabled !== '0' && !safe.videos;
  const trending = data.trending.slice(0, 10);
  const houses = data.sites.filter((s) => s.enabled);
  const featured = data.trending.slice(0, 1).map((p) => ({ id: p.id, title: p.title, thumb: p.media[0]?.thumbnailUrl || p.thumbnailUrl }));

  const reqHeaders = headers();
  const headerCountry = (reqHeaders.get('cf-ipcountry') || reqHeaders.get('x-vercel-ip-country') || reqHeaders.get('x-country-code') || '').toLowerCase();
  const serverCountry = /^[a-z]{2}$/.test(headerCountry) && headerCountry !== 'xx' ? headerCountry : '';

  // Older pages show only the numbered archive list — hero, houses and teasers stay on page 1.
  if (latest.page > 1) {
    return (
      <div className="mx-auto max-w-[1720px] px-4 pt-8 sm:px-6 lg:px-8">
        <section id="latest" aria-labelledby="latest-heading" className="scroll-mt-24">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <Link href="/#latest" scroll className="mb-4 inline-flex items-center gap-1.5 text-xs font-bold text-foreground-subtle transition-colors hover:text-primary">
                <ArrowUpRight className="size-3.5 rotate-[-135deg]" aria-hidden /> Back to home
              </Link>
              <h1 id="latest-heading" className="inline-flex items-center gap-2 font-display text-3xl font-extrabold tracking-[-0.035em] sm:text-4xl">
                <Flame className="size-6 text-primary" aria-hidden />
                Fresh uploads
              </h1>
              <p className="mt-1.5 text-sm text-foreground-muted">
                Page {latest.page} of {totalPages} · {HOME_PAGE_SIZE} per page · newest posts across every house.
              </p>
            </div>
            <Link href="/#latest" scroll className="inline-flex items-center gap-1 rounded-pill border border-line px-3.5 py-1.5 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-primary">
              Back to page 1
            </Link>
          </div>
          {latest.items.length === 0 ? (
            <p className="text-sm text-foreground-muted">No posts on this page.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
                {latest.items.map((post) => <PostCard key={post.id} post={post} />)}
              </div>
              <Pagination page={latest.page} perPage={HOME_PAGE_SIZE} total={latest.total} basePath="/" anchor="latest" />
            </>
          )}
        </section>
      </div>
    );
  }

  const top = trending[0];
  const topThumb = (top?.media[0]?.thumbnailUrl || top?.thumbnailUrl) ?? null;
  const runnersUp = trending.slice(1, 9);

  return (
    <div>
      {/* ── Hero stage: aurora shader + kinetic photo showcase deck (admin can hide it) ── */}
      {showHero ? (
        <HeroFX
          stats={data.stats}
          houses={houses.map((h) => ({ id: h.id, name: h.name, accent: h.accent, accent2: h.accent2 }))}
          featured={featured}
        />
      ) : null}

      <div className={`mx-auto max-w-[1720px] px-4 sm:px-6 lg:px-8 ${showHero ? '' : 'pt-8'}`}>
        {/* ── Pick up where you left off (never in Safe mode: it stores real covers) ── */}
        {!safe.videos ? <RecentlyViewed /> : null}

        {/* ── Houses ──────────────────────────────────────────────────────────── */}
        <section id="houses" aria-labelledby="houses-heading" className="scroll-mt-24">
          <Reveal className="mb-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="kicker">The index</p>
              <h2 id="houses-heading" className="mt-2 font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">The houses</h2>
              <p className="mt-1 text-sm text-foreground-muted">Tap a house to open its own Velvet page — only that site’s posts.</p>
            </div>
            <span className="rounded-pill border border-line px-3 py-1 text-[0.66rem] font-extrabold uppercase tracking-[0.12em] text-foreground-subtle">
              {houses.length} {houses.length === 1 ? 'house' : 'houses'} · {formatCompactNumber(data.stats.posts)} posts
            </span>
          </Reveal>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {houses.map((site, i) => (
              <Reveal key={site.id} delay={i * 60}>
                <SiteCard site={site} index={i} />
              </Reveal>
            ))}
          </div>
        </section>

        {/* ── Trending board ─────────────────────────────────────────────────── */}
        {top ? (
          <Reveal as="section" aria-labelledby="trending-heading" className="mt-12">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="kicker"><TrendingUp className="size-3.5" aria-hidden /> The board</p>
                <h2 id="trending-heading" className="mt-2 inline-flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">
                  Trending today
                </h2>
                <p className="mt-1 text-sm text-foreground-muted">Ranked by watch time and likes in the last 24 hours.</p>
              </div>
              <Link href="/trending" className="inline-flex items-center gap-1 rounded-pill border border-line px-3.5 py-1.5 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-primary">
                Full board <ArrowUpRight className="size-3.5" aria-hidden />
              </Link>
            </div>

            <div className="trending-board">
              <Link
                href={`/watch/${top.id}`}
                className="trend-spotlight group/trend"
                style={{ ['--ta' as string]: top.siteAccent }}
                aria-label={`#1 trending: ${top.title}`}
              >
                {topThumb ? (
                  <img src={topThumb} alt="" className="trend-spotlight-bg" loading="eager" decoding="async" />
                ) : null}
                <div className="relative z-[1] flex items-center gap-2">
                  <span className="live-badge !static"><Flame className="size-3" aria-hidden /> #1 right now</span>
                  <span className="rounded-pill px-2.5 py-1 text-[0.6rem] font-extrabold uppercase tracking-[0.08em] text-white" style={{ background: top.siteAccent }}>{top.siteName}</span>
                </div>
                <h3 className="relative z-[1] mt-3 line-clamp-3 max-w-xl text-balance font-display text-2xl font-extrabold leading-[1.02] tracking-[-0.035em] text-white sm:text-[2rem]">
                  {top.title}
                </h3>
                <div className="relative z-[1] mt-3 flex flex-wrap items-center gap-3 text-xs font-semibold text-white/75">
                  <span className="inline-flex items-center gap-1"><Eye className="size-3.5" aria-hidden />{formatCompactNumber(top.views)} views</span>
                  <span className="inline-flex items-center gap-1 text-primary"><Heart className="size-3.5" aria-hidden />{formatCompactNumber(top.likes)}</span>
                  <span className="ml-auto signal-gradient inline-flex items-center gap-1.5 rounded-pill px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-glow transition-transform group-hover/trend:scale-105">
                    <Play className="size-3.5" fill="currentColor" aria-hidden /> Watch now
                  </span>
                </div>
              </Link>

              {runnersUp.length > 0 ? (
                <ol className="trend-rows">
                  {runnersUp.map((post, i) => {
                    const thumb = post.media[0]?.thumbnailUrl || post.thumbnailUrl || null;
                    return (
                      <li key={post.id}>
                        <Link href={`/watch/${post.id}`} className="trend-row group/row" style={{ ['--ta' as string]: post.siteAccent }}>
                          <span className="trend-row-num" aria-hidden>{i + 2}</span>
                          <span className="trend-row-thumb">
                            {thumb ? <img src={thumb} alt="" loading="lazy" decoding="async" /> : null}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-[0.84rem] font-bold leading-snug text-foreground transition-colors group-hover/row:text-white">{post.title}</span>
                            <span className="mt-0.5 flex items-center gap-2 text-[0.64rem] font-semibold text-foreground-subtle">
                              <span style={{ color: post.siteAccent }}>{post.siteName}</span>
                              <span aria-hidden>·</span>
                              <span>{formatCompactNumber(post.views)} views</span>
                            </span>
                          </span>
                          <span className="hidden items-center gap-1 text-[0.68rem] font-bold text-primary sm:inline-flex">
                            <Heart className="size-3" aria-hidden />{formatCompactNumber(post.likes)}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              ) : null}
            </div>
          </Reveal>
        ) : null}

        {/* ── Live in the visitor's country ─────────────────────────────────── */}
        <HomeLiveStrip serverCountry={serverCountry} />

        {/* ── Pinned ─────────────────────────────────────────────────────────── */}
        {data.pinned.length > 0 ? (
          <Reveal as="section" aria-labelledby="pinned-heading" className="mt-12">
            <div className="mb-4 flex items-end justify-between gap-4">
              <div>
                <p className="kicker"><Sparkles className="size-3.5" aria-hidden /> Editor&rsquo;s picks</p>
                <h2 id="pinned-heading" className="mt-2 font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">Pinned by the editors</h2>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-6">
              {data.pinned.map((post) => <PostCard key={post.id} post={post} size="compact" />)}
            </div>
          </Reveal>
        ) : null}

        {/* ── Fresh uploads (24 per page, no infinite scroll) ─────────────────── */}
        <Reveal as="section" aria-labelledby="latest-heading" id="latest" className="mt-12 scroll-mt-24">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="kicker"><Flame className="size-3.5" aria-hidden /> Just in</p>
              <h2 id="latest-heading" className="mt-2 inline-flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">
                Fresh uploads
              </h2>
              <p className="mt-1 text-sm text-foreground-muted">
                {formatCompactNumber(data.stats.today)} new in the last 24h · newest posts across every house
                {totalPages > 1 ? <> · Page {latest.page} of {totalPages} · {HOME_PAGE_SIZE} per page</> : null}.
              </p>
            </div>
            {latest.page > 1 ? (
              <Link href="/#latest" scroll className="inline-flex items-center gap-1 rounded-pill border border-line px-3.5 py-1.5 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-primary">
                Back to page 1
              </Link>
            ) : null}
          </div>
          {latest.items.length === 0 ? (
            <p className="text-sm text-foreground-muted">Nothing indexed yet — run a scrape from the admin console.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
                {latest.items.map((post, i) => <PostCard key={post.id} post={post} priority={latest.page === 1 && i < 5} />)}
              </div>
              <Pagination page={latest.page} perPage={HOME_PAGE_SIZE} total={latest.total} basePath="/" anchor="latest" />
            </>
          )}
        </Reveal>
      </div>
    </div>
  );
}
