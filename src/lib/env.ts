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
  // Altare Postgres (DATABASE_URL / PG* arrive when the database is connected to the app).
  databaseUrl: (process.env.DATABASE_URL ?? '').trim(),
  adminPassword: (process.env.ADMIN_PASSWORD ?? '').trim() || 'admin123',
  cronSecret: (process.env.CRON_SECRET ?? '').trim(),
  browserlessBase: (process.env.BROWSERLESS_BASE_URL ?? 'https://production-sfo.browserless.io').trim().replace(/\/+$/, ''),
  browserlessTimeoutMs: readInt(process.env.BROWSERLESS_TIMEOUT_MS, 110000),
  seedBrowserlessKey: (process.env.BROWSERLESS_SEED_KEY ?? '').trim(),
  autoScrape: readBool(process.env.AUTO_SCRAPE, true),
  // Altare U3 object storage (S3-compatible, path-style). Altare gives every bucket
  // endpoint https://u3.altare.global and region `auto`.
  s3Endpoint: (process.env.S3_ENDPOINT ?? '').trim().replace(/\/+$/, ''),
  s3Region: (process.env.S3_REGION ?? 'auto').trim(),
  s3Bucket: (process.env.S3_BUCKET ?? '').trim(),
  s3AccessKeyId: (process.env.AWS_ACCESS_KEY_ID ?? process.env.S3_ACCESS_KEY_ID ?? '').trim(),
  s3SecretAccessKey: (process.env.AWS_SECRET_ACCESS_KEY ?? process.env.S3_SECRET_ACCESS_KEY ?? '').trim(),
  // Optional public base of the bucket. When empty, files are served by /api/media/<key>.
  u3PublicBase: (process.env.U3_PUBLIC_URL ?? '').trim().replace(/\/+$/, ''),
  // Stripcash (Stripchat's official affiliate program) Models API — public feed works
  // without a key; a free bearer token from Stripcash unlocks full server-side data.
  stripcashApiBase: (process.env.STRIPCASH_API_BASE ?? 'https://go.rmhfrtnd.com/api/models').trim(),
  stripcashApiToken: (process.env.STRIPCASH_API_TOKEN ?? '').trim(),
} as const;

export const publicEnv = {
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/+$/, ''),
  siteName: process.env.NEXT_PUBLIC_SITE_NAME ?? 'Velvet',
} as const;

export function isDatabaseConfigured(): boolean {
  return serverEnv.databaseUrl.length > 0;
}
