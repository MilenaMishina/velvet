import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getLiveRooms } from '@/lib/live';
import { isLiveGender, isLiveSort, isValidCountry, isValidTag, type LiveGender, type LiveSort } from '@/lib/live-shared';

export const dynamic = 'force-dynamic';

/**
 * GET /api/live/rooms?gender=&country=&tag=&sort=&offset=&limit=
 * Filterable live-room directory for the /live page. Calls the Stripchat
 * Models API through the server (cached 20s there); responses are no-store.
 */
export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const genderRaw = sp.get('gender') || 'all';
    const sortRaw = sp.get('sort') || 'popular';
    const countryRaw = (sp.get('country') || '').toLowerCase();
    const tagRaw = sp.get('tag') || '';
    const gender: LiveGender = isLiveGender(genderRaw) ? genderRaw : 'all';
    const sort: LiveSort = isLiveSort(sortRaw) ? sortRaw : 'popular';
    const country = isValidCountry(countryRaw) ? countryRaw : '';
    const tag = tagRaw && isValidTag(tagRaw) ? tagRaw : '';
    const offset = Math.max(0, Number(sp.get('offset')) || 0);
    const limit = Math.min(60, Math.max(1, Number(sp.get('limit')) || 48));

    const feed = await getLiveRooms({ limit, offset, gender, sort, country, tag });
    if (feed.error && feed.rooms.length === 0) {
      return NextResponse.json({ error: feed.error }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ data: feed }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api/live/rooms]', error);
    return NextResponse.json({ error: 'Could not load live rooms right now.' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
