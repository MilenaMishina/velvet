import Link from 'next/link';
import { ArrowLeft, Info, Play, Sparkles } from 'lucide-react';

import { PostCard } from '@/components/PostCard';
import type { PostCard as PostCardType } from '@/lib/queries';

/**
 * Placeholder watch page shown while Safe mode for videos is on. It never
 * receives a real post: the title, thumbnail and related cards are generated
 * sample data, and no video file is ever requested.
 */
export function SafeWatch({ post, related }: { post: PostCardType; related: PostCardType[] }) {
  return (
    <div className="mx-auto max-w-[1720px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3.5 py-1.5 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-primary"
        >
          <ArrowLeft className="size-3.5" aria-hidden /> Back to home
        </Link>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          {/* Sample stage — the generated thumbnail, no player, no real media */}
          <div className="relative aspect-video w-full overflow-hidden rounded-card border border-line bg-black shadow-lifted ring-1 ring-white/[0.06]">
            {post.thumbnailUrl ? (
              <img src={post.thumbnailUrl} alt="" className="absolute inset-0 size-full object-cover opacity-70" />
            ) : null}
            <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-black/15" />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <span className="signal-gradient grid size-16 place-items-center rounded-full shadow-glow">
                <Play className="size-7 translate-x-[2px] fill-current text-primary-foreground" aria-hidden />
              </span>
              <p className="max-w-md font-display text-xl font-extrabold tracking-[-0.02em] text-white sm:text-2xl">
                Sample video — playback is hidden
              </p>
              <p className="max-w-md text-sm leading-relaxed text-white/70">
                Safe mode is on. Real videos and thumbnails are turned off. This is one of 8 sample cards shown while the site is built or reviewed.
              </p>
            </div>
            <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-pill border border-white/20 bg-black/60 px-3 py-1 text-[0.64rem] font-extrabold uppercase tracking-[0.12em] text-white backdrop-blur-md">
              <Sparkles className="size-3 text-brass" aria-hidden /> Sample · Safe mode
            </span>
          </div>

          <div>
            <h1 className="font-display text-2xl font-extrabold leading-tight tracking-[-0.03em] sm:text-[2rem]">{post.title}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground-muted">
              <span className="rounded-pill px-3 py-1.5 text-white" style={{ background: `linear-gradient(120deg, ${post.siteAccent}, ${post.siteAccent}cc)` }}>
                {post.siteName}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-pill border border-line px-3 py-1.5">Sample video</span>
            </div>
            <p className="mt-4 flex max-w-3xl items-start gap-2 rounded-control border border-line bg-surface/60 px-4 py-3 text-sm leading-relaxed text-foreground-muted">
              <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>An operator turned on Safe mode for videos in the admin console. Every real post and thumbnail is hidden until the switch is turned off.</span>
            </p>
          </div>
        </div>

        <aside className="space-y-4">
          <div>
            <h2 className="font-display text-lg font-extrabold tracking-[-0.02em]">More samples</h2>
            <p className="mt-0.5 text-[0.7rem] font-semibold text-foreground-subtle">Generated cards · no real posts</p>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-5">
            {related.slice(0, 8).map((p) => <PostCard key={p.id} post={p} size="compact" />)}
          </div>
        </aside>
      </div>
    </div>
  );
}
