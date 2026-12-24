'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

import { PostCard } from '@/components/PostCard';
import type { PostCard as PostCardType } from '@/lib/queries';

export interface PostFeedProps {
  initial: { items: PostCardType[]; hasMore: boolean; total: number; page: number; perPage: number };
  /** Query params forwarded to /api/posts (site, sort, q, category, kind). */
  query: Record<string, string | number | undefined>;
  empty?: React.ReactNode;
}

/** Endless grid: server-rendered first page, then "Load more" (auto when it scrolls into view). */
export function PostFeed({ initial, query, empty }: PostFeedProps) {
  const [items, setItems] = useState<PostCardType[]>(initial.items);
  const [page, setPage] = useState(initial.page);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sentinel = useRef<HTMLDivElement | null>(null);
  const key = JSON.stringify(query);

  // Reset when the query (site/sort/search) changes.
  const firstKey = useRef(key);
  useEffect(() => {
    if (firstKey.current !== key) {
      firstKey.current = key;
      setItems(initial.items);
      setPage(initial.page);
      setHasMore(initial.hasMore);
      setError(null);
    }
  }, [key, initial]);

  const loadMore = useCallback(async () => {
    if (loading || !hasMore) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') params.set(k, String(v));
      params.set('page', String(page + 1));
      const res = await fetch(`/api/posts?${params.toString()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Request failed');
      const json = await res.json();
      const next: PostCardType[] = json?.data?.items ?? [];
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...next.filter((p) => !seen.has(p.id))];
      });
      setPage(page + 1);
      setHasMore(Boolean(json?.data?.hasMore));
    } catch {
      setError('Could not load more right now.');
    } finally {
      setLoading(false);
    }
  }, [loading, hasMore, page, query]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const obs = new IntersectionObserver((entries) => { if (entries[0]?.isIntersecting) void loadMore(); }, { rootMargin: '600px 0px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [loadMore, hasMore]);

  if (items.length === 0) return <>{empty ?? null}</>;

  return (
    <div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
        {items.map((post, i) => <PostCard key={post.id} post={post} priority={i < 5} />)}
      </div>
      <div ref={sentinel} className="flex justify-center py-10">
        {hasMore ? (
          <button type="button" onClick={() => void loadMore()} disabled={loading} className="inline-flex items-center gap-2 rounded-pill border border-line px-5 py-2.5 text-sm font-semibold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground disabled:opacity-60">
            {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {loading ? 'Loading…' : 'Load more'}
          </button>
        ) : (
          <p className="text-xs font-semibold text-foreground-subtle">You have reached the end.</p>
        )}
        {error ? <p className="ml-3 text-xs text-danger">{error}</p> : null}
      </div>
    </div>
  );
}
