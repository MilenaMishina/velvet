import type { Metadata } from 'next';
import Link from 'next/link';
import { Search } from 'lucide-react';

import { PostFeed } from '@/components/PostFeed';
import { listCategories, listPosts, listSitesWithCounts } from '@/lib/queries';

export const metadata: Metadata = { title: 'Search' };
export const dynamic = 'force-dynamic';

export default async function SearchPage({ searchParams }: { searchParams: { q?: string; sort?: string; site?: string } }) {
  const q = (searchParams.q || '').trim();
  const sort = (['newest', 'trending', 'viewed', 'liked', 'oldest'].includes(searchParams.sort || '') ? searchParams.sort : 'newest') as 'newest' | 'trending' | 'viewed' | 'liked' | 'oldest';
  const [page, cats, sites] = await Promise.all([
    q ? listPosts({ q: q.split(',')[0]?.trim(), sort, page: 1, perPage: 24 }) : Promise.resolve(null),
    listCategories(18),
    listSitesWithCounts(),
  ]);
  return (
    <div className="mx-auto max-w-[1720px] px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="inline-flex items-center gap-2.5 font-display text-3xl font-extrabold tracking-[-0.04em] sm:text-5xl">
        <Search className="size-7 text-primary" aria-hidden /> Search
      </h1>
      {q ? <p className="mt-2 text-foreground-muted">Results for <span className="font-semibold text-foreground">“{q}”</span>{page ? ` · ${page.total} posts` : ''}</p> : <p className="mt-2 text-foreground-muted">Search titles, models and categories — or start from a tag below.</p>}

      {!q ? (
        <div className="mt-8 space-y-6">
          <div className="flex flex-wrap gap-2">
            {sites.filter((s) => s.enabled).map((s) => <Link key={s.id} href={`/s/${s.id}`} className="chip">{s.name}</Link>)}
          </div>
          <div className="flex flex-wrap gap-2">
            {cats.map((c) => <Link key={c.slug} href={`/search?q=${encodeURIComponent(c.label)}`} className="chip">{c.label} <span className="opacity-60">{c.count}</span></Link>)}
          </div>
        </div>
      ) : (
        <div className="mt-8">
          <PostFeed key={`${q}:${sort}`} initial={page!} query={{ q: q.split(',')[0]?.trim(), sort, perPage: 24 }} empty={<p className="rounded-card border border-line bg-surface p-6 text-sm text-foreground-muted">Nothing matched “{q}”. Try a shorter term.</p>} />
        </div>
      )}
    </div>
  );
}
