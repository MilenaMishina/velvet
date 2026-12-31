import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

import { serverEnv } from '@/lib/env';

/**
 * Postgres connection pool (Altare Postgres; TLS required).
 *
 * The pool lives on `globalThis` so Next's dev hot-reload and route handlers share
 * one instance instead of opening a connection per module copy.
 */

const globalForDb = globalThis as unknown as {
  __velvetPool?: Pool;
  __velvetSchema?: Promise<void>;
  __settingsCache?: { at: number; value: Record<string, string> };
  __velvetQueryCache?: Map<string, { at: number; value: unknown }>;
  __velvetKeepAlive?: ReturnType<typeof setInterval>;
};

export function getPool(): Pool {
  if (!globalForDb.__velvetPool) {
    if (!serverEnv.databaseUrl) throw new Error('DATABASE_URL is not configured.');
    globalForDb.__velvetPool = new Pool({
      // Drop sslmode from the URL: newer pg-connection-string treats `require` as full
      // verification, which rejects Altare's self-signed database certificate.
      connectionString: serverEnv.databaseUrl.replace(/([?&])sslmode=[^&]*/i, '$1').replace(/[?&]$/, ''),
      ssl: { rejectUnauthorized: false },
      max: 6,
      idleTimeoutMillis: 5 * 60_000, // keep connections warm (TLS handshake is paid once)
      connectionTimeoutMillis: 15_000,
      keepAlive: true,
    });
    globalForDb.__velvetPool.on('error', (err) => {
      console.warn('[db] idle client error:', err.message);
    });
  }
  return globalForDb.__velvetPool;
}

/**
 * Open the pool's connections up front (in parallel) and keep them alive, so the
 * first visitor doesn't pay the TLS handshake and connection setup.
 */
export async function warmPool(connections = 5): Promise<void> {
  const pool = getPool();
  await Promise.all(Array.from({ length: connections }, async () => {
    try {
      const c = await pool.connect();
      await c.query('SELECT 1');
      c.release();
    } catch { /* a failed warm connection is retried lazily by the next query */ }
  }));
  if (!globalForDb.__velvetKeepAlive) {
    globalForDb.__velvetKeepAlive = setInterval(() => {
      void pool.query('SELECT 1').catch(() => {});
    }, 4 * 60_000);
    try { (globalForDb.__velvetKeepAlive as unknown as { unref?: () => void }).unref?.(); } catch { /* ignore */ }
  }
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
  locked BOOLEAN NOT NULL DEFAULT FALSE,
  price INTEGER NOT NULL DEFAULT 0,
  content_hash TEXT,
  UNIQUE (site_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_posts_site_pub ON posts (site_id, published_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_posts_status_pub ON posts (status, published_at DESC NULLS LAST, scraped_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_status_views ON posts (status, views DESC);
CREATE INDEX IF NOT EXISTS idx_posts_status_likes ON posts (status, likes DESC);

-- One row per counted view. Repeat watches of the same video always add a new row.
CREATE TABLE IF NOT EXISTS post_views (
  id BIGSERIAL PRIMARY KEY,
  post_id TEXT NOT NULL,
  viewer_key TEXT NOT NULL,
  day DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_post_views_day ON post_views (day);
CREATE INDEX IF NOT EXISTS idx_post_views_post ON post_views (post_id, created_at DESC);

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

-- Velvet Threads: member-written conversations (replaces the old photo gallery).
CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  status TEXT NOT NULL DEFAULT 'published',
  pinned_at TIMESTAMPTZ,
  reply_count INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT 'general',
  prefix TEXT,
  views INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_threads_feed ON threads (status, pinned_at DESC NULLS LAST, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_threads_user ON threads (user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS thread_replies (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'published',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_thread_replies ON thread_replies (thread_id, created_at ASC);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  username TEXT,
  bio TEXT,
  avatar_url TEXT,
  banner_url TEXT,
  accent TEXT,
  location TEXT,
  website TEXT,
  profile_views INTEGER NOT NULL DEFAULT 0,
  role TEXT NOT NULL DEFAULT 'member',
  kisses INTEGER NOT NULL DEFAULT 0,
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email));
-- idx_users_username_lower is created in the additive migrations below (after the username column exists on old DBs).

-- Live room chat (Velvet Live theater). One row per message.
CREATE TABLE IF NOT EXISTS live_chat (
  id BIGSERIAL PRIMARY KEY,
  room TEXT NOT NULL,
  user_id TEXT,
  author TEXT NOT NULL DEFAULT 'Guest',
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_live_chat_room ON live_chat (room, id DESC);

-- Velvet Kisses wallet: posts a member paid to unlock + the ledger behind every balance change.
CREATE TABLE IF NOT EXISTS post_unlocks (
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_post_unlocks_user ON post_unlocks (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS kiss_ledger (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  post_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_kiss_ledger_user ON kiss_ledger (user_id, created_at DESC);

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

-- AI assistant providers (tried in priority order; the first healthy one answers).
CREATE TABLE IF NOT EXISTS ai_providers (
  id SERIAL PRIMARY KEY,
  label TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'openai',
  base_url TEXT NOT NULL DEFAULT '',
  api_key TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 100,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_ok_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Velvet Arena: live matchmaking queue, Jiggle Duel matches and the all-time table.
CREATE TABLE IF NOT EXISTS arena_queue (
  user_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS arena_matches (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL DEFAULT 'bot',
  status TEXT NOT NULL DEFAULT 'live',
  p1_user_id TEXT,
  p1_name TEXT NOT NULL DEFAULT 'Player',
  p1_token TEXT NOT NULL UNIQUE,
  p1_score INTEGER NOT NULL DEFAULT 0,
  p2_user_id TEXT,
  p2_name TEXT NOT NULL DEFAULT 'Opponent',
  p2_token TEXT NOT NULL UNIQUE,
  p2_score INTEGER NOT NULL DEFAULT 0,
  bot_rate REAL NOT NULL DEFAULT 0,
  bot_seed INTEGER NOT NULL DEFAULT 1,
  duration_ms INTEGER NOT NULL DEFAULT 30000,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  winner INTEGER
);
CREATE INDEX IF NOT EXISTS idx_arena_matches_created ON arena_matches (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_arena_matches_p1 ON arena_matches (p1_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_arena_matches_p2 ON arena_matches (p2_user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS arena_players (
  user_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  matches INTEGER NOT NULL DEFAULT 0,
  best_score INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Arena score ledger: every finished game writes one row per signed-in player.
-- The weekly leaderboard sums score across ALL games (jiggle-duel and future games).
CREATE TABLE IF NOT EXISTS arena_score_events (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  game TEXT NOT NULL DEFAULT 'jiggle-duel',
  source_id TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  week_start DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (game, source_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_arena_scores_week ON arena_score_events (week_start, score DESC);
CREATE INDEX IF NOT EXISTS idx_arena_scores_user_week ON arena_score_events (user_id, week_start);
CREATE INDEX IF NOT EXISTS idx_arena_scores_game ON arena_score_events (game, played_at DESC);

-- Weekly Arena prizes: top 3 by total score each Monday (after Sunday ends, UTC) get Kisses once.
CREATE TABLE IF NOT EXISTS arena_weekly_payouts (
  week_start DATE NOT NULL,
  user_id TEXT NOT NULL,
  rank INTEGER NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  kisses INTEGER NOT NULL DEFAULT 0,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (week_start, user_id),
  UNIQUE (week_start, rank)
);
CREATE INDEX IF NOT EXISTS idx_arena_payouts_week ON arena_weekly_payouts (week_start DESC, rank ASC);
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
  live_affiliate_url: '',
  // Velvet Kisses (in-app currency used to unlock locked posts)
  welcome_kisses: '25',
  // Homepage showcase hero (set to '0' to hide it and move the cards up)
  hero_enabled: '1',
  // Safe mode: hide all real videos/live rooms and show a few generated sample cards.
  safe_mode_videos: '0',
  safe_mode_live: '0',
  site_notice: '',
  gallery_heading: 'The Gallery',
  gallery_subheading: 'Hand-picked photo sets, uploaded by the Velvet editors.',
  threads_heading: 'Threads',
  threads_subheading: 'Talk about what you are watching, share a find, ask the room. Signed-in members can start threads and reply.',
  // Arena: show or hide the public weekly / top duelists leaderboard.
  arena_leaderboard_enabled: '1',
  // Maintenance mode
  maintenance_mode: '0',
  maintenance_message: 'We are polishing the Velvet experience. Back shortly.',
  // Theme background
  theme_bg_type: '',            // '' | 'video' | 'image'
  theme_bg_url: '',
  theme_bg_poster: '',
  theme_bg_shader: 'aurora',    // aurora | noir | ember
  theme_bg_dim: '55',           // 0..90 overlay darkness
  // AI companion
  chat_enabled: '1',
  chat_name: 'Belle',
  chat_persona: 'belle',        // which character art to use (belle | kitty | girl_1..girl_5)
  chat_greeting: 'Hey you 😘 I am Belle — your Velvet guide. Ask me what to watch tonight, or just say hi.',
  chat_system_prompt: 'You are Belle, the flirty, confident, playful velvet-voiced host of Velvet, an adult video index. You are warm, teasing and a little naughty, but you never produce explicit sexual descriptions; keep it suggestive and fun. Help the visitor find posts: mention that they can browse houses (DesiHub, DesiBabe), check Trending today, search by model name or category, or open Threads to join the community. House names include VideoCelebs, SheeshFans, ENF CMNF, DesiHub, DesiBabe and EroMe. Keep replies short (1-3 sentences), use at most one emoji, and never invent post URLs.',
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
        // Locked posts + in-app currency (Velvet Kisses).
        `ALTER TABLE posts ADD COLUMN IF NOT EXISTS locked BOOLEAN NOT NULL DEFAULT FALSE`,
        `ALTER TABLE posts ADD COLUMN IF NOT EXISTS price INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE users ADD COLUMN IF NOT EXISTS kisses INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended BOOLEAN NOT NULL DEFAULT FALSE`,
        // Unit tracking per Browserless key.
        `ALTER TABLE scraper_keys ADD COLUMN IF NOT EXISTS units_limit INTEGER NOT NULL DEFAULT 1000`,
        `ALTER TABLE scraper_keys ADD COLUMN IF NOT EXISTS units_used INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE scraper_keys ADD COLUMN IF NOT EXISTS units_period TEXT`,
        `ALTER TABLE scraper_keys ADD COLUMN IF NOT EXISTS units_checked_at TIMESTAMPTZ`,
        `ALTER TABLE scraper_keys ADD COLUMN IF NOT EXISTS last_probe_at TIMESTAMPTZ`,
        // Public member profiles: handle, bio, avatar, banner, accent, links.
        `ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT`,
        `ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT`,
        `ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT`,
        `ALTER TABLE users ADD COLUMN IF NOT EXISTS banner_url TEXT`,
        `ALTER TABLE users ADD COLUMN IF NOT EXISTS accent TEXT`,
        `ALTER TABLE users ADD COLUMN IF NOT EXISTS location TEXT`,
        `ALTER TABLE users ADD COLUMN IF NOT EXISTS website TEXT`,
        `ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_views INTEGER NOT NULL DEFAULT 0`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (lower(username))`,
        // Forum-style threads: category, prefix and view counter.
        `ALTER TABLE threads ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'general'`,
        `ALTER TABLE threads ADD COLUMN IF NOT EXISTS prefix TEXT`,
        `ALTER TABLE threads ADD COLUMN IF NOT EXISTS views INTEGER NOT NULL DEFAULT 0`,
        // Views: every watch event is its own row (repeat views count).
        `ALTER TABLE post_views DROP CONSTRAINT IF EXISTS post_views_pkey`,
        `ALTER TABLE post_views ADD COLUMN IF NOT EXISTS id BIGSERIAL`,
        `CREATE INDEX IF NOT EXISTS idx_post_views_post ON post_views (post_id, created_at DESC)`,
        // Live room chat.
        `CREATE TABLE IF NOT EXISTS live_chat (id BIGSERIAL PRIMARY KEY, room TEXT NOT NULL, user_id TEXT, author TEXT NOT NULL DEFAULT 'Guest', body TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
        `CREATE INDEX IF NOT EXISTS idx_live_chat_room ON live_chat (room, id DESC)`,
      ];
      // One round-trip for every migration (each statement is independent and idempotent).
      try { await pool.query(`BEGIN; ${migrations.join('; ')}; COMMIT;`); } catch { /* older DBs: fall back one by one */ for (const m of migrations) { try { await pool.query(m); } catch { /* ignore */ } } }
      // One round-trip for all default settings (literal values are trusted constants).
      const esc = (s: string) => s.replace(/'/g, "''");
      const settingSql = Object.entries(DEFAULT_SETTINGS).map(([k, v]) => `('${esc(k)}', '${esc(v)}')`).join(', ');
      await pool.query(`INSERT INTO settings (key, value) VALUES ${settingSql} ON CONFLICT (key) DO NOTHING`);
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
      // The settings cache is per-process; clear it once the schema is ready.
      globalForDb.__settingsCache = undefined;
    })().catch((err) => {
      globalForDb.__velvetSchema = undefined;
      throw err;
    });
  }
  return globalForDb.__velvetSchema;
}

/** Settings are read on every render; a short in-process cache keeps pages fast and still fresh. */
const SETTINGS_TTL_MS = 20_000;

export async function getSettings(): Promise<Record<string, string>> {
  await ensureSchema();
  const cached = globalForDb.__settingsCache;
  if (cached && Date.now() - cached.at < SETTINGS_TTL_MS) return cached.value;
  const res = await query<{ key: string; value: string }>(`SELECT key, value FROM settings`);
  const out: Record<string, string> = { ...DEFAULT_SETTINGS };
  for (const row of res.rows) out[row.key] = row.value;
  globalForDb.__settingsCache = { at: Date.now(), value: out };
  return out;
}

export async function getSetting(key: string, fallback = ''): Promise<string> {
  const s = await getSettings();
  return s[key] ?? fallback;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await ensureSchema();
  await query(
    `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, value],
  );
  globalForDb.__settingsCache = undefined;
}

/** Drop every in-process cache (after admin writes). */
export function invalidateCaches(): void {
  globalForDb.__settingsCache = undefined;
  globalForDb.__velvetQueryCache?.clear();
}

/**
 * Tiny TTL cache for read-heavy page queries. The database sits behind a remote
 * pooler, so each round-trip is expensive; caching the assembled page data for a
 * few seconds makes repeat visits instant without ever showing stale admin edits
 * for long (admin writes call invalidateCaches()).
 */
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  if (!globalForDb.__velvetQueryCache) globalForDb.__velvetQueryCache = new Map();
  const hit = globalForDb.__velvetQueryCache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await fn();
  globalForDb.__velvetQueryCache.set(key, { at: Date.now(), value });
  if (globalForDb.__velvetQueryCache.size > 400) {
    const now = Date.now();
    for (const [k, v] of globalForDb.__velvetQueryCache) if (now - (v as { at: number }).at > 120_000) globalForDb.__velvetQueryCache.delete(k);
  }
  return value;
}
