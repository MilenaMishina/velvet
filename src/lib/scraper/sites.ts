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
    id: 'desihub',
    name: 'DesiHub',
    domain: 'desihub.sh',
    baseUrl: 'https://desihub.sh',
    tagline: 'Desi leaks, exclusives and premium drops',
    description:
      'The original DesiHub archive — model collections, leaked clips and premium drops from the desi web, indexed post by post with every video on the page.',
    accent: '#FF3D7F',
    accent2: '#FFA94D',
    position: 1,
    aspectRatio: 0.75,
    scrapeConfig: { sitemap: '/sitemap.xml', listingPattern: '/page/{n}', listingPages: 3 },
  },
  {
    id: 'desibabe',
    name: 'DesiBabe',
    domain: 'desibabe.co',
    baseUrl: 'https://desibabe.co',
    tagline: 'Fast-growing desi tube with daily updates',
    description:
      'DesiBabe’s catalogue of desi videos, photo sets and influencer leaks — every post on the site, refreshed daily.',
    accent: '#B26BFF',
    accent2: '#FF7AD9',
    position: 2,
    aspectRatio: 0.61,
    scrapeConfig: { sitemap: '/sitemap.xml', listingPattern: '/page/{n}', listingPages: 3 },
  },
];

/**
 * Ensure the default sites exist. Existing rows are left untouched (the admin
 * console owns them after first boot).
 */
export async function ensureSites(): Promise<void> {
  await ensureSchema();
  for (const s of SITE_SEEDS) {
    await query(
      `INSERT INTO sites (id, name, domain, base_url, tagline, description, accent, accent_2, position, aspect_ratio, scrape_config)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)
       ON CONFLICT (id) DO NOTHING`,
      [s.id, s.name, s.domain, s.baseUrl, s.tagline, s.description, s.accent, s.accent2, s.position, s.aspectRatio, JSON.stringify(s.scrapeConfig)],
    );
  }
}
