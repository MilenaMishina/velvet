import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Search, SearchX, Sparkles, Tag } from 'lucide-react';

import { HeroSheen, PageHero } from '@/components/layout/PageHero';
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
    <div>
      <PageHero
        kicker={<><Search className="size-3.5" aria-hidden /> Find anything</>}
        title={q ? <>Results for <HeroSheen>&ldquo;{q}&rdquo;</HeroSheen></> : <>Search the <HeroSheen>index.</HeroSheen></>}
        subtitle={
          q
            ? page
              ? <>{page.total.toLocaleString()} {page.total === 1 ? 'post' : 'posts'} matched{lastPage > 1 ? ` · Page ${page.page} of ${lastPage}` : ''}. Rank them however you like.</>
              : 'Matching posts across every house.'
            : 'Titles, models and tags across every house Velvet indexes — or start from a house or a tag below.'
        }
        actions={q ? <SortChips basePath="/search" current={sort} extra={{ q }} /> : undefined}
      >
        {!q ? (
          <form action="/search" method="get" role="search" className="search-hero">
            <Search className="size-5 shrink-0 text-foreground-subtle" aria-hidden />
            <input name="q" type="search" defaultValue="" placeholder="Search titles, models, tags…" aria-label="Search Velvet" autoComplete="off" spellCheck={false} />
            <button type="submit" aria-label="Search" className="search-hero-go signal-gradient">
              <ArrowRight className="size-4" aria-hidden />
            </button>
          </form>
        ) : null}
      </PageHero>

      <div className="mx-auto max-w-[1720px] px-4 py-9 sm:px-6 lg:px-8">
        {!q ? (
          <div className="space-y-9">
            <section aria-labelledby="search-houses">
              <h2 id="search-houses" className="inline-flex items-center gap-2 font-display text-lg font-extrabold tracking-[-0.02em]">
                <Sparkles className="size-4 text-primary" aria-hidden /> Or jump straight into a house
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {sites.filter((s) => s.enabled).map((s) => (
                  <Link key={s.id} href={`/s/${s.id}`} className="chip">{s.name}</Link>
                ))}
              </div>
            </section>
            {cats.length > 0 ? (
              <section aria-labelledby="search-tags">
                <h2 id="search-tags" className="inline-flex items-center gap-2 font-display text-lg font-extrabold tracking-[-0.02em]">
                  <Tag className="size-4 text-primary" aria-hidden /> Hot tags right now
                </h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  {cats.map((c) => (
                    <Link key={c.slug} href={`/search?q=${encodeURIComponent(c.label)}`} className="chip">
                      {c.label} <span className="opacity-60">{c.count}</span>
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        ) : (
          <div className="space-y-5">
            {page && page.items.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 lg:hidden">
                  <p className="text-sm text-foreground-muted">{page.total.toLocaleString()} {page.total === 1 ? 'post' : 'posts'} found</p>
                  <SortChips basePath="/search" current={sort} extra={{ q }} />
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
                  {page.items.map((post, i) => <PostCard key={post.id} post={post} priority={page.page === 1 && i < 5} />)}
                </div>
                <Pagination page={page.page} perPage={PAGE_SIZE} total={page.total} basePath="/search" query={{ q, sort }} />
              </>
            ) : (
              <div className="empty-state mx-auto max-w-2xl">
                <span className="empty-state-icon" aria-hidden><SearchX className="size-7" /></span>
                <h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.03em]">Nothing matched &ldquo;{q}&rdquo;</h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-foreground-muted">
                  Try a shorter term, check the spelling, or browse a house directly — the index is deep, but it is not infinite.
                </p>
                <div className="suggest-row mt-6">
                  {cats.slice(0, 8).map((c) => (
                    <Link key={c.slug} href={`/search?q=${encodeURIComponent(c.label)}`} className="chip">{c.label}</Link>
                  ))}
                  <Link href="/trending" className="chip chip-active">What&rsquo;s trending</Link>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
