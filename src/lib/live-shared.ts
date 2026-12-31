/**
 * Shared live-directory types and filter lists.
 * Safe to import from client components (no server env here).
 */

export interface LiveRoom {
  id: number;
  username: string;
  snapshotUrl: string;
  streamUrl: string;
  viewers: number;
  favorites: number;
  hd: boolean;
  isNew: boolean;
  /** broadcastGender from Stripchat: female | group | couple | male | trans | tranny */
  gender: string;
  /** Lower-case ISO 3166-1 alpha-2 code, or '' when the model hides it. */
  country: string;
  languages: string[];
}

export interface LiveFeed {
  rooms: LiveRoom[];
  /** Global count reported by the feed (all live models). */
  total: number;
  /** Offset to send for the next page. */
  nextOffset: number;
  hasMore: boolean;
  error?: string;
}

export type LiveSort = 'popular' | 'viewed' | 'followed';
export const LIVE_SORTS: Array<{ id: LiveSort; label: string }> = [
  { id: 'popular', label: 'Popular now' },
  { id: 'viewed', label: 'Most viewed' },
  { id: 'followed', label: 'Most followed' },
];

export type LiveGender = 'all' | 'female' | 'couple';
export const LIVE_GENDERS: Array<{ id: LiveGender; label: string }> = [
  { id: 'all', label: 'All rooms' },
  { id: 'female', label: 'Girls' },
  { id: 'couple', label: 'Couples & groups' },
];

export const LIVE_TAGS: Array<{ id: string; label: string }> = [
  { id: 'girls/milfs', label: 'Milf' },
  { id: 'girls/asian', label: 'Asian' },
  { id: 'girls/indian', label: 'Indian' },
  { id: 'girls/latina', label: 'Latina' },
  { id: 'girls/ebony', label: 'Ebony' },
  { id: 'girls/blonde', label: 'Blonde' },
  { id: 'girls/big-tits', label: 'Big tits' },
  { id: 'girls/big-ass', label: 'Big ass' },
  { id: 'girls/petite', label: 'Petite' },
  { id: 'girls/lesbians', label: 'Lesbians' },
  { id: 'girls/anal', label: 'Anal' },
  { id: 'girls/squirt', label: 'Squirt' },
];

export const LIVE_COUNTRIES: Array<{ code: string; name: string }> = [
  { code: 'in', name: 'India' },
  { code: 'us', name: 'United States' },
  { code: 'gb', name: 'United Kingdom' },
  { code: 'ca', name: 'Canada' },
  { code: 'au', name: 'Australia' },
  { code: 'de', name: 'Germany' },
  { code: 'fr', name: 'France' },
  { code: 'it', name: 'Italy' },
  { code: 'es', name: 'Spain' },
  { code: 'br', name: 'Brazil' },
  { code: 'co', name: 'Colombia' },
  { code: 'mx', name: 'Mexico' },
  { code: 'ar', name: 'Argentina' },
  { code: 'cl', name: 'Chile' },
  { code: 'pe', name: 'Peru' },
  { code: 've', name: 'Venezuela' },
  { code: 'jp', name: 'Japan' },
  { code: 'kr', name: 'South Korea' },
  { code: 'cn', name: 'China' },
  { code: 'ph', name: 'Philippines' },
  { code: 'th', name: 'Thailand' },
  { code: 'id', name: 'Indonesia' },
  { code: 'my', name: 'Malaysia' },
  { code: 'vn', name: 'Vietnam' },
  { code: 'pk', name: 'Pakistan' },
  { code: 'bd', name: 'Bangladesh' },
  { code: 'lk', name: 'Sri Lanka' },
  { code: 'np', name: 'Nepal' },
  { code: 'tr', name: 'Turkey' },
  { code: 'ae', name: 'United Arab Emirates' },
  { code: 'sa', name: 'Saudi Arabia' },
  { code: 'il', name: 'Israel' },
  { code: 'za', name: 'South Africa' },
  { code: 'ng', name: 'Nigeria' },
  { code: 'ma', name: 'Morocco' },
  { code: 'eg', name: 'Egypt' },
  { code: 'ru', name: 'Russia' },
  { code: 'ua', name: 'Ukraine' },
  { code: 'ro', name: 'Romania' },
  { code: 'pl', name: 'Poland' },
  { code: 'nl', name: 'Netherlands' },
  { code: 'be', name: 'Belgium' },
  { code: 'at', name: 'Austria' },
  { code: 'ch', name: 'Switzerland' },
  { code: 'se', name: 'Sweden' },
  { code: 'no', name: 'Norway' },
  { code: 'dk', name: 'Denmark' },
  { code: 'fi', name: 'Finland' },
  { code: 'ie', name: 'Ireland' },
  { code: 'pt', name: 'Portugal' },
  { code: 'gr', name: 'Greece' },
  { code: 'cz', name: 'Czechia' },
  { code: 'hu', name: 'Hungary' },
  { code: 'nz', name: 'New Zealand' },
];

/** A short row of country chips; the full list lives in the "More countries" select. */
export const LIVE_QUICK_COUNTRIES = ['in', 'us', 'gb', 'ca', 'au', 'de', 'fr', 'it', 'es', 'br', 'co', 'jp'];

const COUNTRY_BY_CODE = new Map(LIVE_COUNTRIES.map((c) => [c.code, c.name]));

export function countryName(code: string): string {
  const key = (code || '').toLowerCase();
  return COUNTRY_BY_CODE.get(key) || key.toUpperCase();
}

/** Same-origin proxy URL for a Stripchat snapshot (their CDN blocks cross-origin <img> on many edges). */
export function liveImage(url: string): string {
  if (!url) return '';
  // Local generated placeholders (Safe mode) are served by this app already.
  if (url.startsWith('/')) return url;
  return `/api/live/img?u=${encodeURIComponent(url)}`;
}

export function isValidCountry(code: string): boolean {
  return /^[a-z]{2}$/.test(code);
}

export function isValidTag(tag: string): boolean {
  return /^[a-z0-9-]+\/[a-z0-9-]+$/.test(tag);
}

export function isLiveGender(value: string): value is LiveGender {
  return value === 'all' || value === 'female' || value === 'couple';
}

export function isLiveSort(value: string): value is LiveSort {
  return value === 'popular' || value === 'viewed' || value === 'followed';
}
