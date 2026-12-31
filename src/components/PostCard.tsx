import Link from 'next/link';
import { Check, Heart, Images, LockKeyhole, Play } from 'lucide-react';

import { KissIcon } from '@/components/KissIcon';
import { formatCompactNumber, formatRelativeTime } from '@/lib/format';
import type { PostCard as PostCardType } from '@/lib/queries';

export interface PostCardProps {
  post: PostCardType;
  priority?: boolean;
  /** Rank number for trending boards. */
  rank?: number;
  size?: 'default' | 'compact';
  /** The viewer already paid for this locked post (e.g. in the wallet). */
  unlocked?: boolean;
}

/**
 * Post card. Poster aspect follows the site's declared shape (portrait for both
 * current houses), with a gradient scrim carrying the play glyph and a single
 * meta row underneath.
 */
export function PostCard({ post, priority, rank, size = 'default', unlocked }: PostCardProps) {
  const cover = post.media[0]?.thumbnailUrl || post.thumbnailUrl;
  const isGallery = post.kind === 'gallery';
  const isLocked = post.locked && !unlocked;
  const aspect = post.aspectRatio && post.aspectRatio > 0.4 && post.aspectRatio < 1.8 ? post.aspectRatio : 0.75;
  const posted = formatRelativeTime(post.publishedAt ?? post.scrapedAt);

  return (
    <article className="group/card relative flex min-w-0 flex-col gap-2">
      <Link href={`/watch/${post.id}`} aria-label={post.title} className="lux-card relative block overflow-hidden rounded-card bg-surface-sunken ring-1 ring-white/[0.05] card-lift focus-visible:ring-2 focus-visible:ring-primary">
        <div style={{ aspectRatio: String(aspect) }} className="relative w-full">
          {cover ? (
            <img
              src={cover}
              alt=""
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              fetchPriority={priority ? 'high' : 'auto'}
              className={`absolute inset-0 size-full object-cover transition-transform duration-[600ms] ease-out group-hover/card:scale-[1.04] ${isLocked ? 'opacity-80 blur-[1.5px]' : ''}`}
            />
          ) : (
            <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-surface-raised to-surface-sunken p-4">
              <span className="line-clamp-3 text-center text-xs font-medium text-foreground-subtle">{post.title}</span>
            </div>
          )}

          <div aria-hidden className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />

          {rank != null ? (
            <span className="absolute left-2 top-2 grid size-8 place-items-center rounded-full bg-black/75 font-display text-sm font-extrabold text-brass shadow-[0_0_16px_-4px_hsl(36_78%_60%/0.7)] ring-1 ring-brass/50 backdrop-blur-sm">
              {rank}
            </span>
          ) : (
            <span className="absolute left-2 top-2 max-w-[68%] truncate rounded-md bg-black/65 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.08em] text-white/90 ring-1 ring-white/10 backdrop-blur-sm">
              {post.siteName}
            </span>
          )}

          {isLocked ? (
            <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/78 px-1.5 py-0.5 text-[0.63rem] font-extrabold text-white backdrop-blur-sm">
              <KissIcon className="size-3" />
              {post.price > 0 ? post.price : 10}
            </span>
          ) : unlocked && post.locked ? (
            <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-success/85 px-1.5 py-0.5 text-[0.63rem] font-extrabold text-black backdrop-blur-sm">
              <Check className="size-3" aria-hidden /> Unlocked
            </span>
          ) : post.kind === 'gallery' ? (
            post.photoCount >= 1 ? (
              <span className="absolute right-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[0.63rem] font-bold text-white backdrop-blur-sm">
                {post.photoCount} {post.photoCount === 1 ? 'photo' : 'photos'}
              </span>
            ) : null
          ) : post.mediaCount > 1 || post.photoCount > 0 ? (
            <span className="absolute right-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[0.63rem] font-bold text-white backdrop-blur-sm">
              {post.mediaCount} {post.mediaCount === 1 ? 'video' : 'videos'}{post.photoCount > 0 ? ` · ${post.photoCount} ${post.photoCount === 1 ? 'photo' : 'photos'}` : ''}
            </span>
          ) : null}

          {isLocked ? (
            <>
              <span aria-hidden className="absolute inset-0 bg-black/25 transition-colors duration-300 group-hover/card:bg-black/10" />
              <span className="absolute inset-0 grid place-items-center">
                <span className="inline-flex items-center gap-1.5 rounded-pill border border-white/20 bg-black/65 px-3 py-1.5 text-[0.66rem] font-extrabold text-white shadow-lifted backdrop-blur-md transition-transform duration-300 group-hover/card:scale-105">
                  <LockKeyhole className="size-3.5 text-primary" aria-hidden /> Locked
                </span>
              </span>
            </>
          ) : (
            <span aria-hidden className="absolute inset-0 grid place-items-center opacity-0 transition-opacity duration-300 group-hover/card:opacity-100">
              <span className="signal-gradient grid size-12 place-items-center rounded-full shadow-glow">
                {isGallery ? <Images className="size-5 text-primary-foreground" aria-hidden /> : <Play className="size-5 translate-x-[1px] text-primary-foreground" fill="currentColor" aria-hidden />}
              </span>
            </span>
          )}
        </div>
      </Link>

      <div className="min-w-0 space-y-1 px-0.5">
        <h3 className={size === 'compact' ? 'line-clamp-1 text-[0.82rem] font-semibold leading-snug' : 'line-clamp-2 text-[0.86rem] font-semibold leading-snug'}>
          <Link href={`/watch/${post.id}`} className="transition-colors group-hover/card:text-primary">
            {post.title || 'Untitled'}
          </Link>
        </h3>
        <p className="flex flex-wrap items-center gap-x-1.5 text-[0.7rem] leading-4 text-foreground-subtle">
          {post.views > 0 ? <span className="font-medium text-foreground-muted">{formatCompactNumber(post.views)} views</span> : null}
          {post.views > 0 && posted ? <span aria-hidden>·</span> : null}
          {post.likes > 0 ? (
            <>
              <span className="inline-flex items-center gap-0.5 font-medium text-primary"><Heart className="size-3" aria-hidden />{formatCompactNumber(post.likes)}</span>
              <span aria-hidden>·</span>
            </>
          ) : null}
          {posted ? <span suppressHydrationWarning>{posted}</span> : null}
        </p>
      </div>
    </article>
  );
}
