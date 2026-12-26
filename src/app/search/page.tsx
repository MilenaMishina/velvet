import type { Metadata } from 'next';
import Link from 'next/link';
import { Search } from 'lucide-react';

import { Pagination } from '@/components/Pagination';
import { PostCard } from '@/components/PostCard';
import { SortChips } from '@/components/SortChips';
import { listCategories, listPosts, listSitesWithCounts, type SortKey } from '@/lib/queries';

export const metadata: Metadata = { title: 'Search' };
export const dynamic = 'force-dynamic';

const SORTS: SortKey[] = ['newest', 'trending', 'viewed', 'liked', 'oldest'];
const PAGE_SIZE = 24;

export default async function SearchPage({ searchParams }: { searchParams: { q?: string; sort?: string; page?: string } }) {
  const q = (searchParams.q || '').trim();
  const term = q.split(',')[0]?.trim() || '';
  const sort: SortKey = SORTS.includes(searchParams.sort as SortKey) ? (searchParams.sort as SortKey) : 'newest';
  const requestedPage = Math.max(1, Number.parseInt(searchParams.page || '1', 10) || 1);

  const [first, cats, sites] = await Promise.all([
    term ? listPosts({ q: term, sort, page: requestedPage, perPage: PAGE_SIZE }) : Promise.resolve(null),
    listCategories(18),
    listSitesWithCounts(),
  ]);
  const lastPage = first ? Math.max(1, Math.ceil(first.total / PAGE_SIZE)) : 1;
  const page = first && requestedPage > lastPage && first.total > 0
    ? await listPosts({ q: term, sort, page: lastPage, perPage: PAGE_SIZE })
    : first;

  return (
    <div className="mx-auto max-w-[1720px] px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="inline-flex items-center gap-2.5 font-display text-3xl font-extrabold tracking-[-0.04em] sm:text-5xl">
        <Search className="size-7 text-primary" aria-hidden /> Search
      </h1>
      {q ? (
        <p className="mt-2 text-foreground-muted">
          Results for <span className="font-semibold text-foreground">“{q}”</span>
          {page ? <> · {page.total} {page.total === 1 ? 'post' : 'posts'}{lastPage > 1 ? ` · Page ${page.page} of ${lastPage}` : ''}</> : null}
        </p>
      ) : (
        <p className="mt-2 text-foreground-muted">Search titles, models and categories — or start from a tag below.</p>
      )}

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
        <div className="mt-8 space-y-5">
          {page && page.items.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-foreground-muted">{page.total.toLocaleString()} {page.total === 1 ? 'post' : 'posts'} found</p>
                <SortChips basePath="/search" current={sort} extra={{ q }} />
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
                {page.items.map((post, i) => <PostCard key={post.id} post={post} priority={page.page === 1 && i < 5} />)}
              </div>
              <Pagination page={page.page} perPage={PAGE_SIZE} total={page.total} basePath="/search" query={{ q, sort }} />
            </>
          ) : (
            <p className="rounded-card border border-line bg-surface p-6 text-sm text-foreground-muted">Nothing matched “{q}”. Try a shorter term.</p>
          )}
        </div>
      )}
    </div>
  );
}
