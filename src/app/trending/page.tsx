import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Flame, Heart, LockKeyhole, Play, Sparkles, TrendingUp } from 'lucide-react';

import { KissIcon } from '@/components/KissIcon';
import { PostCard } from '@/components/PostCard';
import { formatCompactNumber } from '@/lib/format';
import type { PostCard as PostCardType } from '@/lib/queries';
import { getTrendingToday, listSitesWithCounts } from '@/lib/queries';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Trending today',
  description: 'The posts everyone is watching and liking right now on Velvet.',
};

export const dynamic = 'force-dynamic';

function coverOf(post: PostCardType): string {
  return post.media[0]?.thumbnailUrl || post.thumbnailUrl || '';
}

function metaLine(post: PostCardType): string {
  if (post.kind === 'gallery') return post.photoCount === 1 ? '1 photo' : `${post.photoCount} photos`;
  if (post.mediaCount > 1) return `${post.mediaCount} videos${post.photoCount > 0 ? ` · ${post.photoCount} photos` : ''}`;
  return post.photoCount > 0 ? `video · ${post.photoCount} photos` : 'video';
}

function SpotlightCard({ post, rank, large = false }: { post: PostCardType; rank: number; large?: boolean }) {
  const cover = coverOf(post);
  const locked = post.locked;
  return (
    <Link
      href={`/watch/${post.id}`}
      aria-label={post.title}
      className={cn(
        'group relative isolate flex flex-col justify-end overflow-hidden rounded-[1.8rem] border border-line-strong/70 bg-surface shadow-lifted transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/60',
        large ? 'min-h-[25rem] sm:min-h-[29rem]' : 'min-h-[12.5rem] sm:min-h-[13.75rem]',
      )}
    >
      {cover ? (
        <img
          src={cover}
          alt=""
          loading={rank === 1 ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={rank === 1 ? 'high' : 'auto'}
          className={cn(
            'absolute inset-0 -z-20 size-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.05]',
            locked ? 'opacity-65 blur-[1.5px]' : 'opacity-90',
          )}
        />
      ) : (
        <div aria-hidden className="absolute inset-0 -z-20 bg-gradient-to-br from-primary/25 via-surface-raised to-surface-sunken" />
      )}
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/55 to-black/10" />
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-28 bg-gradient-to-b from-black/55 to-transparent" />

      {/* Top row: rank + site */}
      <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-4 sm:p-5">
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-pill border px-3 py-1.5 font-display font-extrabold uppercase tracking-[0.12em] backdrop-blur-md',
            rank === 1
              ? 'border-brass/50 bg-brass/20 text-brass'
              : 'border-white/20 bg-black/55 text-white/90',
            large ? 'text-xs' : 'text-[0.66rem]',
          )}
        >
          {rank === 1 ? <Flame className="size-3.5" aria-hidden /> : <TrendingUp className="size-3.5" aria-hidden />}
          No. {rank}
        </span>
        <span className="inline-flex max-w-[55%] items-center gap-1.5 truncate rounded-pill border border-white/15 bg-black/55 px-2.5 py-1.5 text-[0.62rem] font-extrabold uppercase tracking-[0.1em] text-white/90 backdrop-blur-md">
          {post.siteName}
        </span>
      </div>

      {locked ? (
        <span className="absolute right-4 top-14 inline-flex items-center gap-1 rounded-pill border border-white/15 bg-black/65 px-2.5 py-1 text-[0.66rem] font-extrabold text-white backdrop-blur-md sm:right-5 sm:top-16">
          <LockKeyhole className="size-3 text-primary" aria-hidden />
          {post.price > 0 ? post.price : 10}
          <KissIcon className="size-3.5" />
        </span>
      ) : null}

      {/* Bottom content */}
      <div className={cn('relative p-4 sm:p-5', large ? 'sm:p-7' : '')}>
        <h2
          className={cn(
            'font-display font-extrabold leading-tight tracking-[-0.025em] text-white transition-colors group-hover:text-primary',
            large ? 'line-clamp-3 text-2xl sm:text-[2.1rem]' : 'line-clamp-2 text-lg sm:text-xl',
          )}
        >
          {post.title || 'Untitled'}
        </h2>
        <div className={cn('mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-semibold text-white/75', large ? 'mt-3.5 text-sm' : '')}>
          <span className="inline-flex items-center gap-1.5">
            <Play className="size-3.5 text-primary" aria-hidden />
            <span className="tabular-nums text-white">{formatCompactNumber(post.views)}</span> views
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Heart className="size-3.5 text-primary" aria-hidden />
            <span className="tabular-nums text-white">{formatCompactNumber(post.likes)}</span> likes
          </span>
          <span className="text-white/55">{metaLine(post)}</span>
          {large ? (
            <span className="ml-auto hidden items-center gap-1.5 rounded-pill bg-white/10 px-4 py-2 text-xs font-extrabold text-white backdrop-blur-md transition-colors group-hover:bg-primary group-hover:text-primary-foreground sm:inline-flex">
              Watch now <ArrowRight className="size-3.5" aria-hidden />
            </span>
          ) : null}
        </div>
      </div>
    </Link>
  );
}

export default async function TrendingPage() {
  const [items, sites] = await Promise.all([getTrendingToday(30), listSitesWithCounts()]);
  const featured = items.slice(0, 3);
  const heat = items.slice(3, 10);
  const rest = items.slice(10);
  const enabledSites = sites.filter((s) => s.enabled);

  return (
    <div className="relative">
      {/* ambient glow */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[32rem] overflow-hidden">
        <div className="hero-aurora absolute inset-0 opacity-55" />
        <div className="hero-grid absolute inset-0 opacity-45" />
        <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-background to-transparent" />
      </div>

      <div className="mx-auto max-w-[1500px] px-4 py-8 sm:px-6 lg:px-8">
        <header className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="inline-flex items-center gap-2 rounded-pill border border-brass/40 bg-brass/10 px-3 py-1 text-[0.62rem] font-extrabold uppercase tracking-[0.18em] text-brass">
              <Flame className="size-3.5" aria-hidden /> Hot right now
            </p>
            <h1 className="mt-3 inline-flex items-center gap-3 font-display text-4xl font-extrabold tracking-[-0.045em] sm:text-6xl">
              <TrendingUp className="size-8 text-brass sm:size-10" aria-hidden />
              <span className="signal-text bg-[length:200%_auto] animate-[brandSheen_7s_ease-in-out_infinite]">Trending today</span>
            </h1>
          </div>

          <nav aria-label="Browse trending by house" className="flex flex-wrap gap-2">
            {enabledSites.map((s) => (
              <Link
                key={s.id}
                href={`/s/${s.id}?sort=trending`}
                className="group inline-flex items-center gap-2 rounded-pill border border-line-strong/80 bg-surface/70 px-4 py-2 text-xs font-bold text-foreground-muted backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:text-foreground"
              >
                <span className="size-2 rounded-full" style={{ background: `linear-gradient(135deg, ${s.accent}, ${s.accent2})` }} aria-hidden />
                {s.name}
                <ArrowRight className="size-3.5 opacity-40 transition-all group-hover:translate-x-0.5 group-hover:text-primary group-hover:opacity-100" aria-hidden />
              </Link>
            ))}
          </nav>
        </header>

        {items.length === 0 ? (
          <div className="mt-10 rounded-[1.8rem] border border-dashed border-line-strong bg-surface/50 px-6 py-14 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-full border border-line bg-surface">
              <TrendingUp className="size-6 text-brass" aria-hidden />
            </span>
            <p className="mt-4 font-display text-2xl font-extrabold">Nothing is heating up yet</p>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-foreground-muted">
              As soon as people start watching and liking posts, the first trends will land here. Be early — open something fresh.
            </p>
            <Link
              href="/#latest"
              className="signal-gradient mt-5 inline-flex items-center gap-2 rounded-pill px-6 py-3 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:scale-[1.02]"
            >
              <Sparkles className="size-4" aria-hidden /> Explore fresh uploads
            </Link>
          </div>
        ) : (
          <>
            {/* Top 3 spotlight */}
            <section aria-label="Top three trending posts" className="mt-7 grid gap-4 lg:grid-cols-[1.45fr_1fr]">
              {featured[0] ? <SpotlightCard post={featured[0]} rank={1} large /> : null}
              <div className="grid gap-4">
                {featured[1] ? <SpotlightCard post={featured[1]} rank={2} /> : null}
                {featured[2] ? <SpotlightCard post={featured[2]} rank={3} /> : null}
              </div>
            </section>

            {/* Ranks 4–10 */}
            {heat.length > 0 ? (
              <section aria-labelledby="heat-heading" className="mt-10">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 id="heat-heading" className="inline-flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.03em]">
                      <Flame className="size-5 text-primary" aria-hidden /> The heat list
                    </h2>
                    <p className="mt-1 text-sm text-foreground-muted">Ranks 4 to {3 + heat.length} — still climbing fast.</p>
                  </div>
                  <span className="rounded-pill border border-line bg-surface/70 px-3 py-1.5 text-[0.62rem] font-extrabold uppercase tracking-[0.14em] text-foreground-subtle">
                    Top 10
                  </span>
                </div>

                <ol className="grid gap-2.5 md:grid-cols-2">
                  {heat.map((post, i) => {
                    const rank = i + 4;
                    const cover = coverOf(post);
                    return (
                      <li key={post.id}>
                        <Link
                          href={`/watch/${post.id}`}
                          className="group flex items-center gap-3.5 rounded-[1.2rem] border border-line/80 bg-surface/70 p-2.5 backdrop-blur-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/55 hover:bg-surface-raised/70 sm:gap-4 sm:p-3"
                        >
                          <span className="w-9 shrink-0 text-center font-display text-2xl font-extrabold tabular-nums text-brass/75 transition-colors group-hover:text-brass sm:text-3xl">
                            {rank}
                          </span>
                          <span className="relative block h-[4.5rem] w-16 shrink-0 overflow-hidden rounded-xl bg-surface-sunken ring-1 ring-white/[0.06] sm:w-[5.5rem]">
                            {cover ? (
                              <img
                                src={cover}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.06]"
                              />
                            ) : null}
                            <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/20 opacity-0 transition-opacity group-hover:opacity-100">
                              <span className="signal-gradient grid size-8 place-items-center rounded-full shadow-glow">
                                <Play className="size-3.5 translate-x-[1px] fill-current text-primary-foreground" aria-hidden />
                              </span>
                            </span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-2 block text-sm font-bold leading-snug transition-colors group-hover:text-primary">
                              {post.title || 'Untitled'}
                            </span>
                            <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.7rem] font-semibold text-foreground-subtle">
                              <span className="rounded-pill bg-surface-raised px-2 py-0.5 text-[0.6rem] font-extrabold uppercase tracking-[0.08em] text-foreground-muted">{post.siteName}</span>
                              <span className="inline-flex items-center gap-1"><Play className="size-3" aria-hidden /><span className="tabular-nums text-foreground-muted">{formatCompactNumber(post.views)}</span></span>
                              <span className="inline-flex items-center gap-1 text-primary"><Heart className="size-3" aria-hidden /><span className="tabular-nums">{formatCompactNumber(post.likes)}</span></span>
                              {post.locked ? (
                                <span className="inline-flex items-center gap-1 text-brass"><LockKeyhole className="size-3" aria-hidden /> Locked</span>
                              ) : null}
                            </span>
                          </span>
                          <ArrowRight className="mr-1 size-4 shrink-0 text-foreground-subtle opacity-0 transition-all group-hover:translate-x-0.5 group-hover:text-primary group-hover:opacity-100" aria-hidden />
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ) : null}

            {/* Ranks 11+ */}
            {rest.length > 0 ? (
              <section aria-labelledby="rising-heading" className="mt-12">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 id="rising-heading" className="font-display text-2xl font-extrabold tracking-[-0.03em]">More rising now</h2>
                    <p className="mt-1 text-sm text-foreground-muted">Ranks {11} to {10 + rest.length}, refreshed as new engagement lands.</p>
                  </div>
                  <Link href="/#latest" className="inline-flex items-center gap-1.5 rounded-pill border border-line px-3.5 py-1.5 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-primary">
                    Fresh uploads <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
                  {rest.map((post, i) => <PostCard key={post.id} post={post} rank={i + 11} />)}
                </div>
              </section>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
