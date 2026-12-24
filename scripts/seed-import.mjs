#!/usr/bin/env node
/**
 * Seed import: loads the scraped desihub.sh + desibabe.co datasets (from the
 * Browserless scraper exports in ../data/export and ../data_desibabe/export) into
 * the Velvet Postgres database. Idempotent — re-running refreshes rows in place
 * (matched on site_id + slug) while preserving views/likes/pins.
 *
 * Usage: node scripts/seed-import.mjs [--data-dir <parent dir with data/export + data_desibabe/export>]
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Load .env.local / .env (DATABASE_URL etc.)
for (const f of ['.env.local', '.env']) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('DATABASE_URL missing');
  process.exit(1);
}

const args = process.argv.slice(2);
let dataParent = path.resolve(ROOT, '..');
for (let i = 0; i < args.length; i++) if (args[i] === '--data-dir') dataParent = path.resolve(args[++i]);

const SITES = [
  { id: 'desihub', dir: path.join(dataParent, 'data', 'export'), aspect: 0.75 },
  { id: 'desibabe', dir: path.join(dataParent, 'data_desibabe', 'export'), aspect: 0.61 },
];

const sha1 = (s) => createHash('sha1').update(s).digest('hex');
const postIdFor = (siteId, slug) => sha1(`${siteId}::${slug}`).slice(0, 24);
const shortHash = (s) => sha1(s).slice(0, 16);

function embedUuid(url) {
  const m = String(url).match(/^https?:\/\/(?:www\.)?downloaddirect\.xyz\/embed\/([0-9a-f-]{36})/i);
  return m ? m[1] : null;
}
function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'unknown'; }
}

function buildMedia(images, embeds) {
  const out = [];
  const used = new Set();
  embeds.forEach((raw, index) => {
    const uuid = embedUuid(raw);
    const id = uuid || `ext-${shortHash(raw)}`;
    if (used.has(id)) return;
    used.add(id);
    let thumb = null;
    if (index === 0) thumb = images[0] || null;
    else if (images[index]) thumb = images[index];
    out.push({
      id,
      kind: uuid ? 'video' : 'iframe',
      embedUrl: raw,
      videoUrl: uuid ? `https://video.downloaddirect.xyz/${uuid}.mp4` : null,
      host: hostOf(raw),
      thumbnailUrl: thumb,
      durationSeconds: null,
    });
  });
  return out;
}

async function main() {
  const client = new pg.Client({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false }, statement_timeout: 120000 });
  await client.connect();
  console.log('connected');

  // ensure sites exist (mirror of ensureSites)
  const siteSeeds = [
    ['desihub', 'DesiHub', 'desihub.sh', 'https://desihub.sh', 'Desi leaks, exclusives and premium drops', 'The original DesiHub archive — model collections, leaked clips and premium drops from the desi web, indexed post by post with every video on the page.', '#FF3D7F', '#FFA94D', 1, 0.75, { sitemap: '/sitemap.xml', listingPattern: '/page/{n}', listingPages: 3 }],
    ['desibabe', 'DesiBabe', 'desibabe.co', 'https://desibabe.co', 'Fast-growing desi tube with daily updates', 'DesiBabe’s catalogue of desi videos, photo sets and influencer leaks — every post on the site, refreshed daily.', '#B26BFF', '#FF7AD9', 2, 0.61, { sitemap: '/sitemap.xml', listingPattern: '/page/{n}', listingPages: 3 }],
  ];
  for (const s of siteSeeds) {
    await client.query(
      `INSERT INTO sites (id, name, domain, base_url, tagline, description, accent, accent_2, position, aspect_ratio, scrape_config)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb) ON CONFLICT (id) DO NOTHING`,
      [s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9], JSON.stringify(s[10])],
    );
  }

  for (const site of SITES) {
    const file = path.join(site.dir, 'posts.json');
    if (!fs.existsSync(file)) { console.log('skip (missing)', file); continue; }
    const posts = JSON.parse(fs.readFileSync(file, 'utf8'));
    console.log(`\n[${site.id}] ${posts.length} posts`);
    let added = 0, updated = 0, skipped = 0;
    const BATCH = 40;
    for (let i = 0; i < posts.length; i += BATCH) {
      const chunk = posts.slice(i, i + BATCH);
      const cols = [];
      const vals = [];
      let n = 0;
      for (const p of chunk) {
        const slug = p.slug || (p.url || '').split('/post/')[1];
        if (!slug) { skipped++; continue; }
        const id = postIdFor(site.id, slug);
        const images = (p.images || []).filter(Boolean);
        const embeds = (p.embeds || []).filter(Boolean);
        const media = buildMedia(images, embeds);
        const kind = p.page_kind === 'video' ? 'video' : (p.page_kind === 'image_gallery' ? 'gallery' : (embeds.length ? 'video' : (images.length ? 'gallery' : 'unknown')));
        const cover = p.thumbnail_url || images[0] || null;
        if (media[0] && !media[0].thumbnailUrl && cover) media[0].thumbnailUrl = cover;
        const title = (p.name || p.title || 'Untitled').trim();
        const categories = p.categories || [];
        const catSlugs = (p.category_links || []).map((c) => c.slug).filter(Boolean);
        const published = p.created_at && Number.isFinite(Date.parse(p.created_at)) ? new Date(p.created_at).toISOString() : null;
        const updatedAt = p.updated_at && Number.isFinite(Date.parse(p.updated_at)) ? new Date(p.updated_at).toISOString() : null;
        const hash = shortHash(JSON.stringify([title, p.description || null, p.post_description || null, images, embeds, categories, published]));
        vals.push([id, site.id, slug, p.url || `https://${site.id === 'desihub' ? 'desihub.sh' : 'desibabe.co'}/post/${slug}`, kind, title, p.name || null, p.description || null, p.post_description || null, cover, JSON.stringify(images), JSON.stringify(categories), JSON.stringify(catSlugs), JSON.stringify(categories), JSON.stringify(media), media.length, published, updatedAt, hash]);
        n++;
      }
      if (!n) continue;
      const flat = vals.flat();
      const res = await client.query(
        `INSERT INTO posts (id, site_id, slug, url, kind, title, name, description, post_description, thumbnail_url, images, categories, category_slugs, tags, media, media_count, published_at, updated_at, content_hash, scraped_at)
         VALUES ${vals.map((_, idx) => `($${idx * 19 + 1},$${idx * 19 + 2},$${idx * 19 + 3},$${idx * 19 + 4},$${idx * 19 + 5},$${idx * 19 + 6},$${idx * 19 + 7},$${idx * 19 + 8},$${idx * 19 + 9},$${idx * 19 + 10},$${idx * 19 + 11}::jsonb,$${idx * 19 + 12}::jsonb,$${idx * 19 + 13}::jsonb,$${idx * 19 + 14}::jsonb,$${idx * 19 + 15}::jsonb,$${idx * 19 + 16},$${idx * 19 + 17},$${idx * 19 + 18},$${idx * 19 + 19},NOW())`).join(',')}
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title, name = EXCLUDED.name, description = EXCLUDED.description, post_description = EXCLUDED.post_description,
           thumbnail_url = EXCLUDED.thumbnail_url, images = EXCLUDED.images, categories = EXCLUDED.categories, category_slugs = EXCLUDED.category_slugs,
           tags = EXCLUDED.tags, media = EXCLUDED.media, media_count = EXCLUDED.media_count, kind = EXCLUDED.kind,
           published_at = EXCLUDED.published_at, updated_at = EXCLUDED.updated_at, content_hash = EXCLUDED.content_hash, scraped_at = NOW()
         WHERE posts.content_hash IS DISTINCT FROM EXCLUDED.content_hash`,
        flat,
      );
      added += res.rowCount ?? 0;
    }
    const count = await client.query(`SELECT COUNT(*)::int AS n FROM posts WHERE site_id = $1`, [site.id]);
    console.log(`  upserted ${added} rows (skipped ${skipped}); site now has ${count.rows[0].n} posts`);
  }
  await client.end();
  console.log('\nseed done');
}

main().catch((e) => { console.error(e); process.exit(1); });
