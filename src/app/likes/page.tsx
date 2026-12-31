import type { Metadata } from 'next';
import Link from 'next/link';
import { Heart, LockKeyhole, Sparkles } from 'lucide-react';

import { HeroSheen, PageHero } from '@/components/layout/PageHero';
import { PostCard } from '@/components/PostCard';
import { getCurrentUser } from '@/lib/auth';
import { listLikedPosts } from '@/lib/queries';

export const metadata: Metadata = { title: 'Liked posts' };
export const dynamic = 'force-dynamic';

export default async function LikesPage() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <div className="empty-state">
          <span className="empty-state-icon" aria-hidden><Heart className="size-7" /></span>
          <h1 className="mt-5 font-display text-3xl font-extrabold tracking-[-0.03em]">Your likes live behind the door</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-foreground-muted">
            Sign in to heart posts and keep every find in one place — synced across your devices.
          </p>
          <div className="suggest-row mt-6">
            <Link href="/login?next=/likes" className="signal-gradient inline-flex items-center gap-2 rounded-pill px-6 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
              <LockKeyhole className="size-4" aria-hidden /> Sign in
            </Link>
            <Link href="/signup?next=/likes" className="inline-flex items-center gap-2 rounded-pill border border-line px-6 py-2.5 text-sm font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground">
              <Sparkles className="size-4" aria-hidden /> Create a free account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const posts = await listLikedPosts(user.id);

  return (
    <div>
      <PageHero
        kicker={<><Heart className="size-3.5" aria-hidden /> Hearted by you</>}
        title={<HeroSheen>Liked posts</HeroSheen>}
        subtitle={<>{posts.length} {posts.length === 1 ? 'post' : 'posts'} you hearted. The ones you loved, kept in one velvet pile.</>}
      />
      <div className="mx-auto max-w-[1720px] px-4 py-9 sm:px-6 lg:px-8">
        {posts.length ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-5">
            {posts.map((p, i) => <PostCard key={p.id} post={p} priority={i < 5} />)}
          </div>
        ) : (
          <div className="empty-state mx-auto max-w-2xl">
            <span className="empty-state-icon" aria-hidden><Heart className="size-7" /></span>
            <h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.03em]">No likes yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-foreground-muted">
              Tap the heart on any post you enjoy and it will land here, waiting for your next visit.
            </p>
            <div className="suggest-row mt-6">
              <Link href="/trending" className="chip chip-active">Start with what&rsquo;s trending</Link>
              <Link href="/#latest" className="chip">Browse fresh uploads</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
