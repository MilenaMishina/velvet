import type { Metadata } from 'next';
import Link from 'next/link';
import { Tag } from 'lucide-react';

import { PostFeed } from '@/components/PostFeed';
import { SortChips } from '@/components/SortChips';
import { listPosts, type SortKey } from '@/lib/queries';

export const dynamic = 'force-dynamic';

const SORTS: SortKey[] = ['newest', 'trending', 'viewed', 'liked', 'oldest'];

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const label = decodeURIComponent(params.slug).replace(/-[0-9a-f]{7}$/, '').replace(/-/g, ' ');
  return { title: `${label} — tagged posts`, description: `Posts tagged ${label} across the houses Velvet indexes.` };
}

export default async function CategoryPage({ params, searchParams }: { params: { slug: string }; searchParams: { sort?: string } }) {
  const slug = decodeURIComponent(params.slug);
  const label = slug.replace(/-[0-9a-f]{7}$/, '').replace(/-/g, ' ');
  const sort: SortKey = SORTS.includes(searchParams.sort as SortKey) ? (searchParams.sort as SortKey) : 'newest';
  const page = await listPosts({ category: slug, sort, page: 1, perPage: 24 });
  return (
    <div className="mx-auto max-w-[1720px] px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/search" className="text-xs font-bold text-foreground-subtle hover:text-foreground">All tags</Link>
          <h1 className="mt-1 inline-flex items-center gap-2.5 font-display text-3xl font-extrabold capitalize tracking-[-0.04em] sm:text-5xl">
            <Tag className="size-6 text-primary" aria-hidden /> {label}
          </h1>
          <p className="mt-2 text-sm text-foreground-muted">{page.total} {page.total === 1 ? 'post' : 'posts'} tagged “{label}”.</p>
        </div>
        <SortChips basePath={`/category/${encodeURIComponent(slug)}`} current={sort} />
      </div>
      <div className="mt-8">
        <PostFeed key={`${slug}:${sort}`} initial={page} query={{ category: slug, sort, perPage: 24 }} empty={<p className="rounded-card border border-line bg-surface p-6 text-sm text-foreground-muted">No posts tagged “{label}” yet.</p>} />
      </div>
    </div>
  );
}
