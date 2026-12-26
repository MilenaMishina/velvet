import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowUpRight, Calendar, Film, Images, Layers, Shuffle } from 'lucide-react';

import { BackButton } from '@/components/BackButton';
import { KissIcon } from '@/components/KissIcon';
import { LikeButton } from '@/components/LikeButton';
import { Paywall } from '@/components/Paywall';
import { PhotoGallery } from '@/components/PhotoGallery';
import { PostCard } from '@/components/PostCard';
import { WatchMemory } from '@/components/RecentlyViewed';
import { WatchPlayer } from '@/components/WatchPlayer';
import { isAdminRequest } from '@/lib/admin';
import { getCurrentUser } from '@/lib/auth';
import { formatCompactNumber, formatRelativeTime } from '@/lib/format';
import { getPostById, likedPostIds, relatedPosts } from '@/lib/queries';
import { getBalance, hasUnlocked } from '@/lib/wallet';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const post = await getPostById(params.id);
  if (!post) return { title: 'Post not found' };
  return { title: post.title, description: post.description || undefined, openGraph: { images: post.thumbnailUrl ? [post.thumbnailUrl] : [] } };
}

export default async function WatchPage({ params, searchParams }: { params: { id: string }; searchParams: { v?: string } }) {
  const post = await getPostById(params.id);
  if (!post || post.kind === 'unknown') notFound();
  const [user, related, adminView] = await Promise.all([getCurrentUser(), relatedPosts(post, 8), isAdminRequest()]);
  const likedSet = user ? await likedPostIds(user.id) : new Set<string>();
  const liked = likedSet.has(post.id);

  // A locked post is shown as a blurred paywall until the member pays its Kisses price
  // (site admins and the operator console can preview it freely).
  const unlocked = user ? await hasUnlocked(user.id, post.id) : false;
  const viewerBypass = adminView || user?.role === 'admin';
  const lockedForViewer = Boolean(post.locked) && post.price > 0 && !viewerBypass && !unlocked;
  const balance = user && lockedForViewer ? await getBalance(user.id) : 0;

  // post.photos: every image on a gallery post; on a video post, the extra photos beyond the video posters.
  const photos = post.photos;
  const isGalleryOnly = post.kind === 'gallery' && post.media.length === 0;
  const cover = post.thumbnailUrl || post.media[0]?.thumbnailUrl || null;

  return (
    <div className="mx-auto max-w-[1720px] px-4 py-6 sm:px-6 lg:px-8">
      <WatchMemory post={{ id: post.id, title: post.title, cover, siteName: post.siteName, accent: post.siteAccent, aspect: post.aspectRatio }} />
      <div className="mb-3">
        <BackButton label={`Back to ${post.siteName}`} fallbackHref={`/s/${post.siteId}`} />
      </div>
      <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-foreground-subtle">
        <Link href="/" className="hover:text-foreground">Houses</Link>
        <span aria-hidden>/</span>
        <Link href={`/s/${post.siteId}`} className="hover:text-foreground">{post.siteName}</Link>
        <span aria-hidden>/</span>
        <span className="line-clamp-1 text-foreground-muted">{post.title}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {/* ── Player / paywall / gallery ─────────────────────────────────── */}
          {lockedForViewer ? (
            <>
              <Paywall
                postId={post.id}
                price={post.price}
                balance={balance}
                signedIn={Boolean(user)}
                thumbnailUrl={cover}
                title={post.title}
                kind={post.kind}
              />
              <LikeButton postId={post.id} initialLikes={post.likes} initialLiked={liked} signedIn={Boolean(user)} />
            </>
          ) : isGalleryOnly ? (
            <>
              <PhotoGallery photos={photos} title={post.title} />
              <LikeButton postId={post.id} initialLikes={post.likes} initialLiked={liked} signedIn={Boolean(user)} />
            </>
          ) : (
            <>
              <WatchPlayer
                postId={post.id}
                media={post.media}
                initialMediaId={searchParams.v}
                initialViews={post.views}
                initialLikes={post.likes}
                initialLiked={liked}
                signedIn={Boolean(user)}
              />
              {photos.length > 0 ? (
                <PhotoGallery photos={photos} title={post.title} heading="Photos in this post" compact />
              ) : null}
            </>
          )}

          <div>
            <h1 className="font-display text-2xl font-extrabold leading-tight tracking-[-0.03em] sm:text-[2rem]">{post.title}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground-muted">
              <Link href={`/s/${post.siteId}`} className="rounded-pill px-3 py-1.5 text-white" style={{ background: `linear-gradient(120deg, ${post.siteAccent}, ${post.siteAccent}cc)` }}>{post.siteName}</Link>
              {post.locked && !lockedForViewer ? (
                <span className="inline-flex items-center gap-1.5 rounded-pill border border-primary/35 bg-primary/10 px-3 py-1.5 text-primary">
                  <KissIcon className="size-3.5" /> Unlocked{unlocked ? '' : ' · admin preview'}
                </span>
              ) : null}
              {post.kind === 'video' ? <span className="inline-flex items-center gap-1.5 rounded-pill border border-line px-3 py-1.5"><Film className="size-3.5" aria-hidden />{post.mediaCount} {post.mediaCount === 1 ? 'video' : 'videos'}</span> : null}
              {photos.length > 0 ? <span className="inline-flex items-center gap-1.5 rounded-pill border border-line px-3 py-1.5"><Images className="size-3.5" aria-hidden />{photos.length} {photos.length === 1 ? 'photo' : 'photos'}</span> : null}
              <span className="inline-flex items-center gap-1.5 rounded-pill border border-line px-3 py-1.5"><Calendar className="size-3.5" aria-hidden /><span suppressHydrationWarning>{formatRelativeTime(post.publishedAt ?? post.scrapedAt)}</span></span>
              <a href={post.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 rounded-pill border border-line px-3 py-1.5 transition-colors hover:border-primary/60 hover:text-primary">
                Open on {post.siteDomain} <ArrowUpRight className="size-3" aria-hidden />
              </a>
            </div>
            {post.description ? <p className="mt-4 max-w-3xl text-[0.95rem] leading-relaxed text-foreground-muted">{post.description}</p> : null}
            {post.postDescription && post.postDescription !== post.description ? <p className="mt-3 max-w-3xl whitespace-pre-line text-sm leading-relaxed text-foreground-muted/90">{post.postDescription}</p> : null}

            {post.categories.length > 0 ? (
              <div className="mt-5 flex flex-wrap gap-2">
                {post.categories.map((c) => <Link key={c} href={`/search?q=${encodeURIComponent(c)}`} className="chip">{c}</Link>)}
              </div>
            ) : null}
          </div>
        </div>

        {/* ── Rail ──────────────────────────────────────────────────────── */}
        <aside className="space-y-6">
          <div className="panel rounded-card p-4">
            <p className="text-[0.65rem] font-bold uppercase tracking-[0.12em] text-foreground-subtle">Indexed from</p>
            <p className="mt-1 font-display text-lg font-extrabold">{post.siteName}</p>
            <dl className="mt-3 space-y-1.5 text-xs text-foreground-muted">
              <div className="flex justify-between gap-3"><dt>Published</dt><dd className="font-semibold text-foreground">{formatRelativeTime(post.publishedAt ?? post.scrapedAt)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Indexed</dt><dd className="font-semibold text-foreground">{formatRelativeTime(post.scrapedAt)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Engagement</dt><dd className="font-semibold text-foreground">{formatCompactNumber(post.views)} views · {formatCompactNumber(post.likes)} likes</dd></div>
            </dl>
            <Link href={`/s/${post.siteId}`} className="mt-4 flex items-center justify-center gap-1.5 rounded-control border border-line py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-primary">
              <Layers className="size-3.5" aria-hidden /> More from {post.siteName}
            </Link>
            <Link href="/random" prefetch={false} className="mt-2 flex items-center justify-center gap-1.5 rounded-control border border-line py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-primary">
              <Shuffle className="size-3.5" aria-hidden /> Surprise me
            </Link>
          </div>

          <Link href="/wallet" className="group flex items-center gap-3 rounded-card border border-primary/25 bg-primary/[0.07] p-4 transition-colors hover:border-primary/55">
            <span className="grid size-11 shrink-0 place-items-center rounded-control border border-primary/30 bg-black/30">
              <KissIcon className="size-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-base font-extrabold leading-tight">Velvet Kisses</span>
              <span className="mt-0.5 block text-xs text-foreground-muted">Spend Kisses to unlock locked posts.</span>
            </span>
            <ArrowUpRight className="size-4 shrink-0 text-foreground-subtle transition-colors group-hover:text-primary" aria-hidden />
          </Link>

          {related.length > 0 ? (
            <section>
              <h2 className="mb-3 font-display text-lg font-extrabold tracking-[-0.02em]">More like this</h2>
              <div className="grid grid-cols-2 gap-x-3 gap-y-5">
                {related.slice(0, 6).map((p) => <PostCard key={p.id} post={p} size="compact" />)}
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
