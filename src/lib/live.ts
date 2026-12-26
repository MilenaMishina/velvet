import { serverEnv } from '@/lib/env';

/**
 * Stripchat live rooms via Stripcash's Models API (Stripchat's official affiliate
 * program). The public feed works with no key; set STRIPCASH_API_TOKEN in the app
 * environment (free token from stripcash.com → API) for the extended server-side API.
 * Data refreshes every 30 seconds on their side; we cache for 30s too.
 */

export interface LiveRoom {
  id: number;
  username: string;
  snapshotUrl: string;
  streamUrl: string;
  viewers: number;
  hd: boolean;
  isNew: boolean;
  gender: string;
}

export interface LiveFeed {
  rooms: LiveRoom[];
  total: number;
  error?: string;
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
  broadcastHD?: boolean;
  isNew?: boolean;
  broadcastGender?: string;
  gender?: string;
  stream?: { url?: string; urls?: Record<string, string> } | null;
}

function toRoom(m: RawModel): LiveRoom | null {
  if (!m || typeof m.username !== 'string' || !m.username) return null;
  if (m.status !== 'public') return null;
  const variants = m.stream?.urls;
  const streamUrl = typeof m.stream?.url === 'string' ? m.stream.url : (variants?.['480p'] || variants?.['original'] || '');
  if (!streamUrl) return null;
  const snapshotUrl = m.verifiedPopularSnapshotUrl || m.popularSnapshotUrl || m.snapshotUrl || m.widgetPreviewUrl || m.previewUrlThumbBig || m.previewUrl || m.avatarUrl || '';
  return {
    id: Number(m.id ?? 0) || 0,
    username: m.username,
    snapshotUrl,
    streamUrl,
    viewers: Math.max(0, Number(m.viewersCount ?? 0) || 0),
    hd: Boolean(m.broadcastHD),
    isNew: Boolean(m.isNew),
    gender: String(m.broadcastGender || m.gender || ''),
  };
}

export async function getLiveRooms(limit = 48): Promise<LiveFeed> {
  const url = `${serverEnv.stripcashApiBase}?limit=${Math.max(1, Math.min(100, limit))}`;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (serverEnv.stripcashApiToken) headers.Authorization = `Bearer ${serverEnv.stripcashApiToken}`;
  try {
    const res = await fetch(url, { headers, next: { revalidate: 30 }, signal: AbortSignal.timeout(9000) });
    if (!res.ok) return { rooms: [], total: 0, error: `The live feed answered ${res.status}.` };
    const json = (await res.json()) as { models?: RawModel[]; total?: number };
    const all = Array.isArray(json.models) ? json.models : [];
    const rooms = all
      .map(toRoom)
      .filter((r): r is LiveRoom => Boolean(r))
      .sort((a, b) => b.viewers - a.viewers)
      .slice(0, 30);
    return { rooms, total: Number(json.total ?? rooms.length) || rooms.length };
  } catch {
    return { rooms: [], total: 0, error: 'The live feed is not answering right now.' };
  }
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
