import type { Metadata } from 'next';
import Link from 'next/link';
import { Heart } from 'lucide-react';

import { PostCard } from '@/components/PostCard';
import { getCurrentUser } from '@/lib/auth';
import { listLikedPosts } from '@/lib/queries';

export const metadata: Metadata = { title: 'Liked posts' };
export const dynamic = 'force-dynamic';

export default async function LikesPage() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <Heart className="mx-auto size-8 text-primary" aria-hidden />
        <h1 className="mt-4 font-display text-3xl font-extrabold">Your likes</h1>
        <p className="mt-2 text-foreground-muted">Sign in to like posts and see everything you’ve hearted here.</p>
        <Link href="/login?next=/likes" className="signal-gradient mt-6 inline-flex rounded-pill px-6 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow">Sign in</Link>
      </div>
    );
  }
  const posts = await listLikedPosts(user.id);
  return (
    <div className="mx-auto max-w-[1720px] px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="inline-flex items-center gap-2.5 font-display text-3xl font-extrabold tracking-[-0.04em] sm:text-5xl"><Heart className="size-7 text-primary" fill="currentColor" aria-hidden /> Liked posts</h1>
      <p className="mt-2 text-foreground-muted">{posts.length} {posts.length === 1 ? 'post' : 'posts'} you hearted.</p>
      {posts.length ? (
        <div className="mt-8 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-5">{posts.map((p) => <PostCard key={p.id} post={p} />)}</div>
      ) : <p className="mt-8 rounded-card border border-line bg-surface p-6 text-sm text-foreground-muted">No likes yet — tap the heart on any post you enjoy.</p>}
    </div>
  );
}
