import { getSettings } from '@/lib/db';
import type { LiveRoom } from '@/lib/live-shared';
import type { PostCard } from '@/lib/queries';

/**
 * Safe mode ("build without explicit media").
 *
 * Two admin switches live in `settings`:
 *   safe_mode_videos = '1' → every real post and thumbnail is hidden. Only a
 *                            handful of sample cards with random, generated
 *                            thumbnails remain (listing pages + watch page).
 *   safe_mode_live   = '1' → every real live room is hidden. A handful of
 *                            sample rooms with random thumbnails remain and
 *                            no stream plays.
 *
 * The sample thumbnails come from /api/placeholder — a seeded, generated SVG
 * gradient — so no photo, poster or video frame is ever shipped in this mode.
 */

export const SAFE_VIDEO_SETTING = 'safe_mode_videos';
export const SAFE_LIVE_SETTING = 'safe_mode_live';

/** Number of sample videos shown while Safe mode is on (the brief: 5–10). */
export const SAFE_DEMO_POST_COUNT = 8;
/** Number of sample live rooms shown while Safe mode for Live is on. */
export const SAFE_DEMO_LIVE_COUNT = 8;

export interface SafeModeState {
  videos: boolean;
  live: boolean;
}

export async function safeMode(): Promise<SafeModeState> {
  try {
    const s = await getSettings();
    return { videos: s[SAFE_VIDEO_SETTING] === '1', live: s[SAFE_LIVE_SETTING] === '1' };
  } catch {
    return { videos: false, live: false };
  }
}

/** Deterministic, generated thumbnail URL (no external image, no real poster). */
export function placeholderUrl(seed: string): string {
  return `/api/placeholder?seed=${encodeURIComponent(seed)}`;
}

interface DemoHouse { name: string; accent: string; domain: string }

const DEMO_HOUSES: Record<string, DemoHouse> = {
  videocelebs: { name: 'VideoCelebs', accent: '#FFB020', domain: 'videocelebs.net' },
  sheeshfans: { name: 'SheeshFans', accent: '#FF4F8B', domain: 'sheeshfans.com' },
  enfcmnf: { name: 'ENF CMNF', accent: '#9B6DFF', domain: 'enfcmnf.com' },
  desihub: { name: 'DesiHub', accent: '#FF3D7F', domain: 'desihub.com' },
  desibabe: { name: 'DesiBabe', accent: '#B26BFF', domain: 'desibabe.com' },
  erome: { name: 'EroMe', accent: '#38BDF8', domain: 'erome.com' },
};

/** Which house each sample card belongs to (two houses get two samples). */
const DEMO_HOUSE_ORDER = ['videocelebs', 'sheeshfans', 'enfcmnf', 'desihub', 'desibabe', 'erome', 'videocelebs', 'desihub'];

/**
 * The sample videos shown in Safe mode. They are NOT database rows: every field
 * is generated here, and every thumbnail is a random placeholder gradient.
 */
export function demoPosts(): PostCard[] {
  const now = Date.now();
  const hour = 3_600_000;
  return DEMO_HOUSE_ORDER.map((siteId, i) => {
    const house = DEMO_HOUSES[siteId] ?? { name: siteId, accent: '#FF3D7F', domain: 'example.com' };
    const n = String(i + 1).padStart(2, '0');
    const thumb = placeholderUrl(`video-${n}`);
    const at = new Date(now - (i + 1) * 4 * hour).toISOString();
    return {
      id: `sample-${n}`,
      siteId,
      siteName: house.name,
      siteAccent: house.accent,
      slug: `sample-clip-${n}`,
      url: `https://example.com/sample-clip-${n}`,
      kind: 'video',
      title: `Sample clip ${n}`,
      description: null,
      thumbnailUrl: thumb,
      mediaCount: 1,
      media: [{ id: `sample-${n}-m1`, kind: 'video', embedUrl: '', videoUrl: null, host: 'sample', thumbnailUrl: thumb, durationSeconds: null }],
      images: [],
      photos: [],
      photoCount: 0,
      categories: ['Sample'],
      views: 2400 - i * 217 + (i % 3) * 90,
      likes: 96 - i * 8 + (i % 2) * 14,
      publishedAt: at,
      scrapedAt: at,
      aspectRatio: 0.75,
      pinnedAt: null,
      locked: false,
      price: 0,
    };
  });
}

export function demoPostById(id: string): (PostCard & { postDescription: string | null; siteDomain: string }) | null {
  const post = demoPosts().find((p) => p.id === id);
  if (!post) return null;
  const house = DEMO_HOUSES[post.siteId];
  return { ...post, postDescription: null, siteDomain: house?.domain || 'example.com' };
}

/** "More like this" for a sample post: same house first, then the other samples. */
export function demoRelatedPosts(currentId: string, limit = 8): PostCard[] {
  const all = demoPosts();
  const current = all.find((p) => p.id === currentId);
  if (!current) return all.slice(0, limit);
  const others = all.filter((p) => p.id !== current.id);
  const same = others.filter((p) => p.siteId === current.siteId);
  const rest = others.filter((p) => p.siteId !== current.siteId);
  return [...same, ...rest].slice(0, limit);
}

/** Sample live rooms for Safe mode for Live. Negative ids mark them as samples. */
export function demoLiveRooms(country = ''): LiveRoom[] {
  return Array.from({ length: SAFE_DEMO_LIVE_COUNT }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    return {
      id: -(i + 1),
      username: `sample_room_${n}`,
      snapshotUrl: placeholderUrl(`live-${n}`),
      streamUrl: '',
      viewers: Math.max(120, 2350 - i * 270),
      favorites: Math.max(40, 880 - i * 95),
      hd: i % 2 === 0,
      isNew: i % 3 === 0,
      gender: 'female',
      country,
      languages: ['English'],
    };
  });
}
