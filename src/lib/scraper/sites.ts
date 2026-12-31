import { ensureSchema, query } from '@/lib/db';

/**
 * Site registry — defaults for the houses Velvet indexes.
 *
 * The `sites` table is the source of truth at runtime (editable from the admin
 * console); these defaults seed it on first boot and describe how each site is
 * scraped (`scrape_config`). Adding a house later = one entry here or a row insert.
 */

export interface SiteScrapeConfig {
  sitemap?: string;
  listingPattern?: string; // e.g. "/page/{n}"
  listingPages?: number;   // how many listing pages to refresh each run
  postPattern?: string;    // regex-ish description only, for docs
  hasFeeds?: boolean;
  /** Houses with a dedicated Browserless cloud adapter use this instead of the sitemap path. */
  adapter?: 'enfcmnf' | 'videocelebs';
}

export interface SiteSeed {
  id: string;
  name: string;
  domain: string;
  baseUrl: string;
  tagline: string;
  description: string;
  accent: string;
  accent2: string;
  position: number;
  aspectRatio: number;
  scrapeConfig: SiteScrapeConfig;
}

export const SITE_SEEDS: SiteSeed[] = [
  {
    id: 'videocelebs',
    name: 'VideoCelebs',
    domain: 'videocelebs.net',
    baseUrl: 'https://videocelebs.net',
    tagline: 'Nude scenes from movies, TV shows and series',
    description:
      'VideoCelebs — a huge catalogue of nude and sexy scenes clipped from films, TV shows and series, actress by actress. Every video page is indexed with its poster, tags and stream.',
    accent: '#FFB020',
    accent2: '#FF4D6D',
    position: 1,
    aspectRatio: 0.75,
    scrapeConfig: { adapter: 'videocelebs', listingPattern: '/page/{n}', listingPages: 3 },
  },
  {
    id: 'enfcmnf',
    name: 'ENF CMNF',
    domain: 'enf-cmnf.cc',
    baseUrl: 'https://enf-cmnf.cc',
    tagline: 'Embarrassment and forced nudity fantasy clips',
    description:
      'The ENF / CMNF fantasy blog — embarrassment, forced nudity and public exposure scenes. Only posts that carry a video are indexed; text-only stories stay on the blog.',
    accent: '#9B6DFF',
    accent2: '#5AC8FA',
    position: 2,
    aspectRatio: 0.75,
    scrapeConfig: { adapter: 'enfcmnf', listingPages: 3 },
  },
];

/**
 * Ensure the default sites exist. Existing rows are left untouched (the admin
 * console owns them after first boot).
 */
export async function ensureSites(): Promise<void> {
  await ensureSchema();
  // One round-trip for every seed house (the DB is remote; each query costs a round-trip).
  const esc = (s: string) => s.replace(/'/g, "''");
  const rows = SITE_SEEDS.map((s) => `('${esc(s.id)}','${esc(s.name)}','${esc(s.domain)}','${esc(s.baseUrl)}','${esc(s.tagline)}','${esc(s.description)}','${esc(s.accent)}','${esc(s.accent2)}',${s.position},${s.aspectRatio},'${esc(JSON.stringify(s.scrapeConfig))}'::jsonb)`).join(',');
  await query(
    `INSERT INTO sites (id, name, domain, base_url, tagline, description, accent, accent_2, position, aspect_ratio, scrape_config)
     VALUES ${rows} ON CONFLICT (id) DO NOTHING`,
  );
}
