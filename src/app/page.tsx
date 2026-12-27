import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, Flame, MessagesSquare, Pin, Radio, Sparkles, TrendingUp } from 'lucide-react';

import { HeroFX } from '@/components/HeroFX';
import { Pagination } from '@/components/Pagination';
import { PostCard } from '@/components/PostCard';
import { RecentlyViewed } from '@/components/RecentlyViewed';
import { Reveal } from '@/components/Reveal';
import { SiteCard } from '@/components/SiteCard';
import { getSettings } from '@/lib/db';
import { formatCompactNumber } from '@/lib/format';
import { getHomeData, listPosts, listThreads } from '@/lib/queries';

const HOME_PAGE_SIZE = 24;

export const metadata: Metadata = {
  title: 'Velvet — every house, one index',
  description: 'Browse the adult video houses Velvet indexes — DesiHub, DesiBabe, SheeshFans, ENF CMNF, EroMe and more, newest first.',
};

export const dynamic = 'force-dynamic';

export default async function HomePage({ searchParams }: { searchParams: { page?: string } }) {
  const requestedPage = Math.max(1, Number.parseInt(searchParams.page || '1', 10) || 1);
  const [data, threadsAll, settings, firstPage] = await Promise.all([
    getHomeData(),
    listThreads(true).catch(() => []),
    getSettings(),
    listPosts({ sort: 'newest', page: requestedPage, perPage: HOME_PAGE_SIZE, excludePinned: true }),
  ]);
  const lastPage = Math.max(1, Math.ceil(firstPage.total / HOME_PAGE_SIZE));
  const latest = requestedPage > lastPage && firstPage.total > 0
    ? await listPosts({ sort: 'newest', page: lastPage, perPage: HOME_PAGE_SIZE, excludePinned: true })
    : firstPage;
  const totalPages = Math.max(1, Math.ceil(latest.total / HOME_PAGE_SIZE));
  const showHero = settings.hero_enabled !== '0';
  const threads = threadsAll.slice(0, 4);
  const trending = data.trending.slice(0, 10);
  const houses = data.sites.filter((s) => s.enabled);
  const featured = data.trending.slice(0, 1).map((p) => ({ id: p.id, title: p.title, thumb: p.media[0]?.thumbnailUrl || p.thumbnailUrl }));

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
        {/* ── Pick up where you left off ─────────────────────────────────────── */}
        <RecentlyViewed />

        {/* ── Houses ──────────────────────────────────────────────────────────── */}
        <section id="houses" aria-labelledby="houses-heading" className="scroll-mt-24 space-y-4">
          <Reveal className="flex items-end justify-between gap-4">
            <div>
              <h2 id="houses-heading" className="font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">The houses</h2>
              <p className="mt-1 text-sm text-foreground-muted">Tap a house to open its own Velvet page — only that site’s posts.</p>
            </div>
          </Reveal>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {houses.map((site, i) => (
              <Reveal key={site.id} delay={i * 90}>
                <SiteCard site={site} index={i} />
              </Reveal>
            ))}
            {/* Coming-soon slot keeps the grid honest about scale (10 houses planned). */}
            <Reveal delay={houses.length * 90} className="relative flex min-h-[15.5rem] flex-col justify-between overflow-hidden rounded-card border border-dashed border-line-strong/70 bg-surface/40 p-5 sm:p-6">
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
            </Reveal>
          </div>
        </section>

        {/* ── Trending today ─────────────────────────────────────────────────── */}
        {trending.length > 0 ? (
          <Reveal as="section" aria-labelledby="trending-heading" className="mt-14">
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
          </Reveal>
        ) : null}

        {/* ── Pinned ─────────────────────────────────────────────────────────── */}
        {data.pinned.length > 0 ? (
          <Reveal as="section" aria-labelledby="pinned-heading" className="mt-14">
            <div className="mb-4 flex items-end justify-between gap-4">
              <h2 id="pinned-heading" className="font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">Pinned by the editors</h2>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-6">
              {data.pinned.map((post) => <PostCard key={post.id} post={post} size="compact" />)}
            </div>
          </Reveal>
        ) : null}

        {/* ── Threads teaser ─────────────────────────────────────────────────── */}
        <Reveal as="section" aria-labelledby="threads-heading" className="mt-16">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <p className="kicker mb-2"><MessagesSquare className="size-3.5" aria-hidden /> The room is talking</p>
              <h2 id="threads-heading" className="font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">
                Threads <span className="signal-text">after dark</span>
              </h2>
              <p className="mt-1 text-sm text-foreground-muted">Finds, favourites and confessions from Velvet members. Start your own.</p>
            </div>
            <Link href="/threads" className="group inline-flex items-center gap-1 text-xs font-bold text-foreground-subtle transition-colors hover:text-primary">
              Open threads <ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </div>
          {threads.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {threads.map((t) => (
                <Link key={t.id} href={`/threads/${t.id}`} className="group/thread home-thread-card">
                  {t.imageUrl ? (
                    <img src={t.imageUrl} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-700 group-hover/thread:scale-105" />
                  ) : (
                    <span aria-hidden className="absolute inset-0 bg-[radial-gradient(120%_90%_at_20%_0%,hsl(342_92%_58%/0.38),transparent_58%),radial-gradient(90%_80%_at_100%_100%,hsl(278_88%_62%/0.32),transparent_60%)]" />
                  )}
                  <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
                  <span className="relative flex h-full flex-col justify-between gap-4 p-4">
                    <span className="flex items-center justify-between gap-2 text-[0.62rem] font-bold text-white/75">
                      <span className="rounded-pill bg-black/45 px-2.5 py-1 backdrop-blur-sm">{t.authorName}</span>
                      {t.pinnedAt ? <span className="inline-flex items-center gap-1 rounded-pill bg-brass/90 px-2 py-1 text-black"><Pin className="size-2.5" aria-hidden /> Pinned</span> : null}
                    </span>
                    <span>
                      <span className="line-clamp-2 font-display text-lg font-extrabold leading-tight text-white">{t.title}</span>
                      <span className="mt-1.5 block text-[0.7rem] font-semibold text-white/70">{t.replyCount} {t.replyCount === 1 ? 'reply' : 'replies'}</span>
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <Link href="/threads" className="thread-empty group block !mt-0 hover:border-primary/50">
              <span className="mx-auto grid size-12 place-items-center rounded-full border border-primary/35 bg-primary/10"><MessagesSquare className="size-5 text-primary" aria-hidden /></span>
              <p className="mt-3 font-display text-lg font-extrabold">The room is quiet. Open the first thread.</p>
              <p className="mt-1 text-sm text-foreground-muted">Sign in, say what is on your mind, and start the conversation.</p>
            </Link>
          )}
        </Reveal>

        {/* ── Live teaser ────────────────────────────────────────────────────── */}
        <Reveal as="section" className="mt-14">
          <Link href="/live" className="group relative flex flex-col justify-between gap-4 overflow-hidden rounded-card border border-line bg-surface p-6 transition-colors hover:border-primary/50 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <span className="relative grid size-12 shrink-0 place-items-center rounded-full border border-line bg-surface-raised">
                <Radio className="size-5 text-primary" aria-hidden />
                <span className="absolute inset-0 rounded-full border border-primary/60 animate-pulse-ring" aria-hidden />
              </span>
              <div>
                <p className="font-display text-xl font-extrabold tracking-[-0.02em]">Velvet Live</p>
                <p className="mt-0.5 text-sm text-foreground-muted">Live rooms are on now — step into tonight’s streams.</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-foreground-subtle transition-colors group-hover:text-primary">
              Peek inside <ArrowUpRight className="size-3.5" aria-hidden />
            </span>
          </Link>
        </Reveal>

        {/* ── Fresh uploads (24 per page, no infinite scroll) ─────────────────── */}
        <Reveal as="section" aria-labelledby="latest-heading" id="latest" className="mt-14 scroll-mt-24">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="latest-heading" className="inline-flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">
                <Flame className="size-5 text-primary" aria-hidden />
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
