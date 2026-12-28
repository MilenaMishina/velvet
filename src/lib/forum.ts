/** Shared forum taxonomy — sections, prefixes and their labels. */

export const THREAD_CATEGORIES = ['general', 'houses', 'requests', 'reviews', 'finds', 'tech'] as const;
export type ThreadCategory = (typeof THREAD_CATEGORIES)[number];

export const THREAD_PREFIXES = ['Discussion', 'Question', 'Request', 'Review', 'Guide', 'News', 'Find'] as const;
export type ThreadPrefix = (typeof THREAD_PREFIXES)[number];

export const CATEGORY_META: Record<ThreadCategory, { label: string; blurb: string; accent: string }> = {
  general: { label: 'General', blurb: 'Anything and everything Velvet.', accent: '#FF3D7F' },
  houses: { label: 'Houses', blurb: 'Talk about the networks we index.', accent: '#FFB020' },
  requests: { label: 'Requests', blurb: 'Ask for scenes, stars or features.', accent: '#A78BFA' },
  reviews: { label: 'Reviews', blurb: 'Verdicts on videos, houses and creators.', accent: '#38BDF8' },
  finds: { label: 'Finds', blurb: 'Share the gems you uncovered.', accent: '#34D399' },
  tech: { label: 'Tech & Help', blurb: 'Bugs, ideas and how-to.', accent: '#FB7185' },
};

export function categoryLabel(id: string): string {
  return CATEGORY_META[id as ThreadCategory]?.label ?? 'General';
}

export function categoryAccent(id: string): string {
  return CATEGORY_META[id as ThreadCategory]?.accent ?? '#FF3D7F';
}

export function categorySlug(id: string): ThreadCategory {
  return (THREAD_CATEGORIES as readonly string[]).includes(id) ? (id as ThreadCategory) : 'general';
}

export function prefixSlug(value: string): ThreadPrefix | null {
  return (THREAD_PREFIXES as readonly string[]).includes(value) ? (value as ThreadPrefix) : null;
}

/** Short relative time such as "4m", "3h", "2d" — stable on server and client. */
export function timeAgo(iso: string, now = Date.now()): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo}mo ago`;
  return `${Math.floor(mo / 12)}y ago`;
}
