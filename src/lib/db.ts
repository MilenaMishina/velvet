import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

import { serverEnv } from '@/lib/env';

/**
 * Postgres connection pool (Supabase, via the IPv4 pooler).
 *
 * The pool lives on `globalThis` so Next's dev hot-reload and route handlers share
 * one instance instead of opening a connection per module copy.
 */

const globalForDb = globalThis as unknown as {
  __velvetPool?: Pool;
  __velvetSchema?: Promise<void>;
};

export function getPool(): Pool {
  if (!globalForDb.__velvetPool) {
    if (!serverEnv.databaseUrl) throw new Error('DATABASE_URL is not configured.');
    globalForDb.__velvetPool = new Pool({
      connectionString: serverEnv.databaseUrl,
      ssl: { rejectUnauthorized: false },
      max: 6,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 15_000,
    });
    globalForDb.__velvetPool.on('error', (err) => {
      console.warn('[db] idle client error:', err.message);
    });
  }
  return globalForDb.__velvetPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params as never[]);
}

export async function one<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<T | null> {
  const res = await query<T>(text, params);
  return res.rows[0] ?? null;
}

export async function many<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await query<T>(text, params);
  return res.rows;
}

export async function tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}

/* ------------------------------------------------------------------------- *
 * Schema — created / migrated idempotently on first use.
 * ------------------------------------------------------------------------- */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  base_url TEXT NOT NULL,
  tagline TEXT,
  description TEXT,
  logo_url TEXT,
  accent TEXT NOT NULL DEFAULT '#FF3D7F',
  accent_2 TEXT NOT NULL DEFAULT '#FFA94D',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  position INTEGER NOT NULL DEFAULT 0,
  aspect_ratio REAL NOT NULL DEFAULT 0.75,
  scrape_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_scraped_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  url TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'post',
  title TEXT NOT NULL,
  name TEXT,
  description TEXT,
  post_description TEXT,
  thumbnail_url TEXT,
  images JSONB NOT NULL DEFAULT '[]'::jsonb,
  categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  category_slugs JSONB NOT NULL DEFAULT '[]'::jsonb,
  channel_name TEXT,
  channel_username TEXT,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  media JSONB NOT NULL DEFAULT '[]'::jsonb,
  media_count INTEGER NOT NULL DEFAULT 0,
  cover_captured INTEGER NOT NULL DEFAULT 0,
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  scraped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  views INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published',
  pinned_at TIMESTAMPTZ,
  content_hash TEXT,
  UNIQUE (site_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_posts_site_pub ON posts (site_id, published_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_posts_status_pub ON posts (status, published_at DESC NULLS LAST, scraped_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_status_views ON posts (status, views DESC);
CREATE INDEX IF NOT EXISTS idx_posts_status_likes ON posts (status, likes DESC);

CREATE TABLE IF NOT EXISTS post_views (
  post_id TEXT NOT NULL,
  viewer_key TEXT NOT NULL,
  day DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, viewer_key, day)
);
CREATE INDEX IF NOT EXISTS idx_post_views_day ON post_views (day);

CREATE TABLE IF NOT EXISTS likes (
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_likes_created ON likes (created_at DESC);

CREATE TABLE IF NOT EXISTS gallery_items (
  id TEXT PRIMARY KEY,
  title TEXT,
  caption TEXT,
  image_url TEXT NOT NULL,
  storage_path TEXT,
  width INTEGER,
  height INTEGER,
  position INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gallery_position ON gallery_items (position, created_at DESC);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scraper_keys (
  id SERIAL PRIMARY KEY,
  label TEXT NOT NULL DEFAULT '',
  api_key TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL DEFAULT 'browserless',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'ok',
  priority INTEGER NOT NULL DEFAULT 100,
  last_used_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scrape_runs (
  id SERIAL PRIMARY KEY,
  site_id TEXT,
  trigger TEXT NOT NULL DEFAULT 'manual',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'running',
  pages INTEGER NOT NULL DEFAULT 0,
  added INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  notes JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_scrape_runs_started ON scrape_runs (started_at DESC);
`;

/** Default settings seeded on first boot (ON CONFLICT DO NOTHING keeps operator edits). */
const DEFAULT_SETTINGS: Record<string, string> = {
  auto_scrape_enabled: '1',
  scrape_interval_hours: '24',
  scrape_pages_per_site: '3',
  scrape_batch_size: '120',
  live_enabled: '1',
  live_heading: 'Velvet Live',
  live_message: 'Live rooms are being wired up. Check back soon.',
  site_notice: '',
  gallery_heading: 'The Gallery',
  gallery_subheading: 'Hand-picked photo sets, uploaded by the Velvet editors.',
};

export async function ensureSchema(): Promise<void> {
  if (!globalForDb.__velvetSchema) {
    globalForDb.__velvetSchema = (async () => {
      const pool = getPool();
      await pool.query(SCHEMA);
      // Additive column migrations for databases created by an earlier build.
      const migrations = [
        `ALTER TABLE posts ADD COLUMN IF NOT EXISTS cover_captured INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE posts ADD COLUMN IF NOT EXISTS media_count INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE posts ADD COLUMN IF NOT EXISTS channel_name TEXT`,
        `ALTER TABLE posts ADD COLUMN IF NOT EXISTS channel_username TEXT`,
      ];
      for (const m of migrations) {
        try { await pool.query(m); } catch { /* ignore */ }
      }
      const entries = Object.entries(DEFAULT_SETTINGS);
      for (const [key, value] of entries) {
        await pool.query(`INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`, [key, value]);
      }
      // First boot: seed the Browserless key from the environment (if provided and the pool is empty).
      if (serverEnv.seedBrowserlessKey) {
        const count = await pool.query(`SELECT COUNT(*)::int AS n FROM scraper_keys`);
        if (count.rows[0]?.n === 0) {
          await pool.query(
            `INSERT INTO scraper_keys (label, api_key, priority) VALUES ($1, $2, $3) ON CONFLICT (api_key) DO NOTHING`,
            ['Primary Browserless key', serverEnv.seedBrowserlessKey, 10],
          );
        }
      }
    })().catch((err) => {
      globalForDb.__velvetSchema = undefined;
      throw err;
    });
  }
  return globalForDb.__velvetSchema;
}

export async function getSettings(): Promise<Record<string, string>> {
  await ensureSchema();
  const res = await query<{ key: string; value: string }>(`SELECT key, value FROM settings`);
  const out: Record<string, string> = { ...DEFAULT_SETTINGS };
  for (const row of res.rows) out[row.key] = row.value;
  return out;
}

export async function getSetting(key: string, fallback = ''): Promise<string> {
  await ensureSchema();
  const res = await query<{ value: string }>(`SELECT value FROM settings WHERE key = $1`, [key]);
  return res.rows[0]?.value ?? fallback;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await ensureSchema();
  await query(
    `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, value],
  );
}
