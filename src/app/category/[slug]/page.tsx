import type { Metadata } from 'next';
import Link from 'next/link';
import { Tag } from 'lucide-react';

import { Pagination } from '@/components/Pagination';
import { PostCard } from '@/components/PostCard';
import { SortChips } from '@/components/SortChips';
import { listPosts, type SortKey } from '@/lib/queries';

export const dynamic = 'force-dynamic';

const SORTS: SortKey[] = ['newest', 'trending', 'viewed', 'liked', 'oldest'];
const PAGE_SIZE = 24;

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const label = decodeURIComponent(params.slug).replace(/-[0-9a-f]{7}$/, '').replace(/-/g, ' ');
  return { title: `${label} — tagged posts`, description: `Posts tagged ${label} across the houses Velvet indexes.` };
}

export default async function CategoryPage({
  params, searchParams,
}: {
  params: { slug: string };
  searchParams: { sort?: string; page?: string };
}) {
  const slug = decodeURIComponent(params.slug);
  const label = slug.replace(/-[0-9a-f]{7}$/, '').replace(/-/g, ' ');
  const sort: SortKey = SORTS.includes(searchParams.sort as SortKey) ? (searchParams.sort as SortKey) : 'newest';
  const requestedPage = Math.max(1, Number.parseInt(searchParams.page || '1', 10) || 1);
  const first = await listPosts({ category: slug, sort, page: requestedPage, perPage: PAGE_SIZE });
  const lastPage = Math.max(1, Math.ceil(first.total / PAGE_SIZE));
  const page = requestedPage > lastPage && first.total > 0
    ? await listPosts({ category: slug, sort, page: lastPage, perPage: PAGE_SIZE })
    : first;

  return (
    <div className="mx-auto max-w-[1720px] px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/search" className="text-xs font-bold text-foreground-subtle hover:text-foreground">All tags</Link>
          <h1 className="mt-1 inline-flex items-center gap-2.5 font-display text-3xl font-extrabold capitalize tracking-[-0.04em] sm:text-5xl">
            <Tag className="size-6 text-primary" aria-hidden /> {label}
          </h1>
          <p className="mt-2 text-sm text-foreground-muted">
            {page.total} {page.total === 1 ? 'post' : 'posts'} tagged “{label}”{page.total > PAGE_SIZE ? ` · Page ${page.page} of ${lastPage}` : ''}.
          </p>
        </div>
        <SortChips basePath={`/category/${encodeURIComponent(slug)}`} current={sort} />
      </div>
      <div className="mt-8">
        {page.items.length === 0 ? (
          <p className="rounded-card border border-line bg-surface p-6 text-sm text-foreground-muted">No posts tagged “{label}” yet.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
              {page.items.map((post, i) => <PostCard key={post.id} post={post} priority={page.page === 1 && i < 5} />)}
            </div>
            <Pagination page={page.page} perPage={PAGE_SIZE} total={page.total} basePath={`/category/${encodeURIComponent(slug)}`} query={{ sort }} />
          </>
        )}
      </div>
    </div>
  );
}
