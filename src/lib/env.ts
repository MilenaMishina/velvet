/**
 * Centralised, typed environment access.
 *
 * `serverEnv` is server-only. `publicEnv` is inlined into the client bundle at
 * build time by Next.js (only NEXT_PUBLIC_* values).
 */

function readInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function readBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  return /^(1|true|yes|on)$/i.test(raw.trim());
}

export const serverEnv = {
  databaseUrl: (process.env.DATABASE_URL ?? '').trim(),
  supabaseUrl: (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, ''),
  supabasePublishableKey: (process.env.SUPABASE_PUBLISHABLE_KEY ?? '').trim(),
  supabaseSecretKey: (process.env.SUPABASE_SECRET_KEY ?? '').trim(),
  adminPassword: (process.env.ADMIN_PASSWORD ?? '').trim() || 'admin123',
  cronSecret: (process.env.CRON_SECRET ?? '').trim(),
  browserlessBase: (process.env.BROWSERLESS_BASE_URL ?? 'https://production-sfo.browserless.io').trim().replace(/\/+$/, ''),
  browserlessTimeoutMs: readInt(process.env.BROWSERLESS_TIMEOUT_MS, 110000),
  seedBrowserlessKey: (process.env.BROWSERLESS_SEED_KEY ?? '').trim(),
  autoScrape: readBool(process.env.AUTO_SCRAPE, true),
  galleryBucket: (process.env.SUPABASE_GALLERY_BUCKET ?? 'velvet-gallery').trim(),
  coversBucket: (process.env.SUPABASE_COVERS_BUCKET ?? 'velvet-covers').trim(),
} as const;

export const publicEnv = {
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/+$/, ''),
  siteName: process.env.NEXT_PUBLIC_SITE_NAME ?? 'Velvet',
} as const;

export function isDatabaseConfigured(): boolean {
  return serverEnv.databaseUrl.length > 0;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(serverEnv.supabaseUrl && serverEnv.supabasePublishableKey && serverEnv.supabaseSecretKey);
}
