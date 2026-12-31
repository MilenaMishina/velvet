import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Search, Tag } from 'lucide-react';

import { HeroSheen, PageHero } from '@/components/layout/PageHero';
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
    <div>
      <PageHero
        kicker={<><Tag className="size-3.5" aria-hidden /> Tagged across the houses</>}
        title={<HeroSheen className="capitalize">{label}</HeroSheen>}
        subtitle={
          <>
            {page.total.toLocaleString()} {page.total === 1 ? 'post' : 'posts'} tagged &ldquo;{label}&rdquo;
            {page.total > PAGE_SIZE ? <> · Page {page.page} of {lastPage}</> : null} — every house, one feed.
          </>
        }
        actions={<SortChips basePath={`/category/${encodeURIComponent(slug)}`} current={sort} />}
      >
        <Link href="/search" className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground-subtle transition-colors hover:text-primary">
          <ArrowLeft className="size-3.5" aria-hidden /> All tags and houses
        </Link>
      </PageHero>

      <div className="mx-auto max-w-[1720px] px-4 py-9 sm:px-6 lg:px-8">
        {page.items.length === 0 ? (
          <div className="empty-state mx-auto max-w-2xl">
            <span className="empty-state-icon" aria-hidden><Search className="size-7" /></span>
            <h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.03em]">Nothing tagged &ldquo;{label}&rdquo; yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-foreground-muted">
              The tag exists, but no posts carry it right now. Fresh uploads land daily — or search for something close.
            </p>
            <div className="suggest-row mt-6">
              <Link href="/search" className="chip chip-active">Search the index</Link>
              <Link href="/trending" className="chip">What&rsquo;s trending</Link>
            </div>
          </div>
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
