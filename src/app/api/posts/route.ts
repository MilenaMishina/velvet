import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { listPosts, type SortKey } from '@/lib/queries';

export const dynamic = 'force-dynamic';

const SORTS: SortKey[] = ['newest', 'trending', 'viewed', 'liked', 'oldest'];

/** GET /api/posts?site=&sort=&q=&category=&kind=&page=&perPage= — feed page for PostFeed. */
export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const sort = SORTS.includes(sp.get('sort') as SortKey) ? (sp.get('sort') as SortKey) : 'newest';
    const page = await listPosts({
      siteId: sp.get('site') || undefined,
      q: sp.get('q') || undefined,
      category: sp.get('category') || undefined,
      kind: sp.get('kind') === 'video' || sp.get('kind') === 'gallery' ? (sp.get('kind') as 'video' | 'gallery') : undefined,
      sort,
      page: Math.max(1, Number(sp.get('page')) || 1),
      perPage: Math.min(48, Math.max(1, Number(sp.get('perPage')) || 24)),
    });
    // Locked posts never ship media URLs to the browser — the watch page unlocks them.
    const items = page.items.map((post) => (post.locked ? { ...post, media: [], images: [], photos: [] } : post));
    return NextResponse.json({ data: { ...page, items } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api/posts]', error);
    return NextResponse.json({ error: 'Could not load posts.' }, { status: 500 });
  }
}
