import { serverEnv } from '@/lib/env';
import { demoLiveRooms, safeMode } from '@/lib/safe-mode';
import {
  isLiveGender,
  isLiveSort,
  isValidCountry,
  isValidTag,
  type LiveFeed,
  type LiveGender,
  type LiveRoom,
  type LiveSort,
} from '@/lib/live-shared';

export type { LiveFeed, LiveGender, LiveRoom, LiveSort } from '@/lib/live-shared';

/**
 * Stripchat live rooms via Stripcash's Models API (Stripchat's official affiliate
 * program). The public feed works with no key; set STRIPCASH_API_TOKEN in the app
 * environment (free token from stripcash.com → API) for the extended server-side API.
 *
 * Supported params (verified against the live API):
 *   limit (max 100), offset, gender=female, modelsCountry=<iso2>, tag=<girls/slug>,
 *   sortBy=viewersCount|favoritedCount, sortOrder=desc
 */

export interface LiveQuery {
  limit?: number;
  offset?: number;
  country?: string;
  gender?: LiveGender;
  tag?: string;
  sort?: LiveSort;
}

interface RawModel {
  id?: number | string;
  username?: string;
  status?: string;
  snapshotUrl?: string;
  verifiedPopularSnapshotUrl?: string;
  popularSnapshotUrl?: string;
  widgetPreviewUrl?: string;
  previewUrlThumbBig?: string;
  previewUrl?: string;
  avatarUrl?: string;
  viewersCount?: number;
  favoritedCount?: number;
  broadcastHD?: boolean;
  isNew?: boolean;
  broadcastGender?: string;
  gender?: string;
  modelsCountry?: string | null;
  country?: string | null;
  languages?: string[];
  stream?: { url?: string; urls?: Record<string, string> } | null;
}

function toRoom(m: RawModel): LiveRoom | null {
  if (!m || typeof m.username !== 'string' || !m.username) return null;
  if (m.status !== 'public') return null;
  const variants = m.stream?.urls;
  const streamUrl = typeof m.stream?.url === 'string' ? m.stream.url : (variants?.['480p'] || variants?.['original'] || '');
  if (!streamUrl) return null;
  const snapshotUrl = m.verifiedPopularSnapshotUrl || m.popularSnapshotUrl || m.snapshotUrl || m.widgetPreviewUrl || m.previewUrlThumbBig || m.previewUrl || m.avatarUrl || '';
  const countryRaw = String(m.modelsCountry || m.country || '').toLowerCase();
  return {
    id: Number(m.id ?? 0) || 0,
    username: m.username,
    snapshotUrl,
    streamUrl,
    viewers: Math.max(0, Number(m.viewersCount ?? 0) || 0),
    favorites: Math.max(0, Number(m.favoritedCount ?? 0) || 0),
    hd: Boolean(m.broadcastHD),
    isNew: Boolean(m.isNew),
    gender: String(m.broadcastGender || m.gender || '').toLowerCase(),
    country: /^[a-z]{2}$/.test(countryRaw) ? countryRaw : '',
    languages: Array.isArray(m.languages) ? m.languages.map(String).slice(0, 6) : [],
  };
}

function isNonFemale(room: LiveRoom): boolean {
  return room.gender === 'group' || room.gender === 'couple' || room.gender === 'male' || room.gender === 'trans' || room.gender === 'tranny';
}

export async function getLiveRooms(query: LiveQuery = {}): Promise<LiveFeed> {
  const limit = Math.max(1, Math.min(60, query.limit ?? 48));
  const offset = Math.max(0, Math.min(5000, Math.round(query.offset ?? 0)));
  const gender: LiveGender = query.gender && isLiveGender(query.gender) ? query.gender : 'all';
  const sort: LiveSort = query.sort && isLiveSort(query.sort) ? query.sort : 'popular';
  const country = query.country && isValidCountry(query.country) ? query.country : '';
  const tag = query.tag && isValidTag(query.tag) ? query.tag : '';

  // Safe mode for Live: real rooms are hidden, only generated sample rooms remain
  // (generated thumbnails, no stream URL). Nothing is fetched from Stripchat.
  const safe = await safeMode().catch(() => ({ videos: false, live: false }));
  if (safe.live) {
    const all = demoLiveRooms(country);
    const rooms = offset > 0 ? [] : all.slice(0, limit);
    return { rooms, total: all.length, nextOffset: offset + rooms.length, hasMore: false };
  }

  // The API's gender parameter only filters girls reliably; "couples & groups"
  // is served by over-fetching the mixed feed and filtering non-female rooms here.
  const coupleMode = gender === 'couple';
  const apiLimit = coupleMode ? 100 : limit;

  const params = new URLSearchParams();
  params.set('limit', String(apiLimit));
  params.set('offset', String(offset));
  if (gender === 'female') params.set('gender', 'female');
  if (country) params.set('modelsCountry', country);
  if (tag) params.set('tag', tag);
  if (sort === 'viewed') { params.set('sortBy', 'viewersCount'); params.set('sortOrder', 'desc'); }
  if (sort === 'followed') { params.set('sortBy', 'favoritedCount'); params.set('sortOrder', 'desc'); }

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (serverEnv.stripcashApiToken) headers.Authorization = `Bearer ${serverEnv.stripcashApiToken}`;
  // The Stripcash feed rotates between mirror domains; try the configured base,
  // then the main go.stripchat.com alias, so one dead mirror never blanks Live.
  const bases = Array.from(new Set([serverEnv.stripcashApiBase, 'https://go.stripchat.com/api/models'].filter(Boolean)));
  let lastStatus = 0;
  for (const base of bases) {
    try {
      const res = await fetch(`${base}?${params.toString()}`, { headers, next: { revalidate: 20 }, signal: AbortSignal.timeout(9000) });
      if (!res.ok) { lastStatus = res.status; continue; }
      const json = (await res.json()) as { models?: RawModel[]; total?: number };
      const raw = Array.isArray(json.models) ? json.models : [];
      let rooms = raw.map(toRoom).filter((r): r is LiveRoom => Boolean(r));
      if (coupleMode) rooms = rooms.filter(isNonFemale);
      rooms = rooms.slice(0, limit);
      const nextOffset = offset + raw.length;
      return {
        rooms,
        total: Number(json.total ?? rooms.length) || rooms.length,
        nextOffset,
        hasMore: raw.length >= apiLimit,
      };
    } catch {
      // try the next mirror
    }
  }
  return {
    rooms: [], total: 0, nextOffset: offset, hasMore: false,
    error: lastStatus ? `The live feed answered ${lastStatus}.` : 'The live feed is not answering right now.',
  };
}

export function stripchatProfileUrl(username: string, affiliateBase = ''): string {
  const base = affiliateBase.trim();
  if (base) {
    try {
      const u = new URL(base);
      if (!u.searchParams.has('model')) u.searchParams.set('model', username);
      return u.toString();
    } catch { /* fall through */ }
  }
  return `https://stripchat.com/${encodeURIComponent(username)}`;
}
