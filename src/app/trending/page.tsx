import type { Metadata } from 'next';
import Link from 'next/link';
import { Flame, Heart, Play, TrendingUp } from 'lucide-react';

import { PostCard } from '@/components/PostCard';
import { formatCompactNumber } from '@/lib/format';
import { getTrendingToday, listSitesWithCounts } from '@/lib/queries';

export const metadata: Metadata = {
  title: 'Trending today',
  description: 'The posts everyone is watching and liking right now on Velvet.',
};

export const dynamic = 'force-dynamic';

export default async function TrendingPage() {
  const [items, sites] = await Promise.all([getTrendingToday(30), listSitesWithCounts()]);
  const top = items.slice(0, 10);
  const rest = items.slice(10);

  return (
    <div className="mx-auto max-w-[1720px] px-4 py-10 sm:px-6 lg:px-8">
      <div className="max-w-2xl">
        <h1 className="inline-flex items-center gap-2.5 font-display text-3xl font-extrabold tracking-[-0.04em] sm:text-5xl">
          <TrendingUp className="size-7 text-brass" aria-hidden />
          Trending today
        </h1>
        <p className="mt-3 text-foreground-muted">
          Ranked by real engagement from the last 24 hours — a view only counts after five seconds of playback, and only signed-in members can like.
        </p>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {sites.filter((s) => s.enabled).map((s) => (
          <Link key={s.id} href={`/s/${s.id}?sort=trending`} className="chip">{s.name}</Link>
        ))}
      </div>

      {top.length === 0 ? (
        <p className="mt-10 rounded-card border border-line bg-surface p-6 text-sm text-foreground-muted">No engagement yet today — be the first to watch something.</p>
      ) : (
        <>
          {/* Top 3 podium */}
          <section className="mt-10 grid gap-4 md:grid-cols-[1.5fr_1fr]">
            <ol className="space-y-2">
              {top.map((post, i) => (
                <li key={post.id}>
                  <Link href={`/watch/${post.id}`} className="group flex items-center gap-4 rounded-card border border-line bg-surface p-3 transition-colors hover:border-primary/50">
                    <span className="w-8 shrink-0 text-center font-display text-2xl font-extrabold tabular-nums text-brass/80 group-hover:text-brass">{i + 1}</span>
                    <span className="relative block h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-surface-sunken">
                      {post.media[0]?.thumbnailUrl || post.thumbnailUrl ? <img src={post.media[0]?.thumbnailUrl || post.thumbnailUrl || ''} alt="" className="size-full object-cover" loading="lazy" /> : null}
                      <span className="absolute left-1 top-1 rounded bg-black/70 px-1 py-0.5 text-[0.55rem] font-bold uppercase text-white/90">{post.siteName}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-sm font-semibold leading-snug group-hover:text-primary">{post.title}</span>
                      <span className="mt-1 flex items-center gap-3 text-xs text-foreground-subtle">
                        <span className="inline-flex items-center gap-1"><Play className="size-3" aria-hidden />{formatCompactNumber(post.views)}</span>
                        <span className="inline-flex items-center gap-1 text-primary"><Heart className="size-3" aria-hidden />{formatCompactNumber(post.likes)}</span>
                        <span>{post.kind === 'gallery' ? (post.photoCount === 1 ? '1 photo' : `${post.photoCount} photos`) : post.mediaCount > 1 ? `${post.mediaCount} videos${post.photoCount > 0 ? ` · ${post.photoCount} photos` : ''}` : post.photoCount > 0 ? `video · ${post.photoCount} photos` : 'video'}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
            <aside className="panel h-fit rounded-card p-5">
              <h2 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><Flame className="size-4 text-primary" aria-hidden /> How ranking works</h2>
              <ul className="mt-3 space-y-2 text-sm text-foreground-muted">
                <li>A view is counted once per visitor per day, only after 5 seconds of playback.</li>
                <li>Likes come from signed-in accounts and weigh heavier than views.</li>
                <li>The board re-scores as engagement arrives — check back later for a different order.</li>
              </ul>
            </aside>
          </section>

          {rest.length > 0 ? (
            <section className="mt-12">
              <h2 className="mb-4 font-display text-2xl font-extrabold tracking-[-0.03em]">Next up</h2>
              <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-5">
                {rest.map((post, i) => <PostCard key={post.id} post={post} rank={i + 11} />)}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
