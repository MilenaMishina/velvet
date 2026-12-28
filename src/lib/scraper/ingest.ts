import { createHash } from 'node:crypto';

import { query, tx } from '@/lib/db';

/**
 * Ingestion: turn a scraped post record (from the cloud job) into a `posts` row.
 *
 * A post holds one or more media entries. Every media entry gets a stable id and
 * its own `thumbnailUrl` so two videos never share a cover:
 *   - entry 0 uses the post cover (images[0]);
 *   - entry i uses images[i] when the post published one per video;
 *   - otherwise `thumbnailUrl` stays null and the cover-capture pass fills it.
 */

export interface PostMediaItem {
  id: string;
  kind: 'video' | 'iframe';
  embedUrl: string;
  videoUrl: string | null;
  host: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
}

export function isDirectVideoUrl(url: string): boolean {
  // KVS-style CDNs put a slash and token after the extension: /103594_720p.mp4/?v-acctoken=…
  return /\.(?:mp4|m4v|webm|mov)(?:[?#/]|$)/i.test(url);
}

export interface ScrapedPostRecord {
  type?: string;
  url: string;
  slug?: string;
  name?: string | null;
  title?: string | null;
  description?: string | null;
  post_description?: string | null;
  thumbnail_url?: string | null;
  images?: string[];
  embeds?: string[];
  categories?: string[];
  category_links?: Array<{ slug: string; label?: string }>;
  created_at?: string | null;
  updated_at?: string | null;
  video_objects?: Array<{ content_url?: string | null; embed_url?: string | null; thumbnail_urls?: string[]; upload_date?: string | null }>;
}

export function isDownloadDirectEmbed(url: string): boolean {
  return /^https?:\/\/(?:www\.)?downloaddirect\.xyz\/embed\/([0-9a-f-]{36})/i.test(url);
}

export function embedUuid(url: string): string | null {
  const m = url.match(/^https?:\/\/(?:www\.)?downloaddirect\.xyz\/embed\/([0-9a-f-]{36})/i);
  return m ? m[1]! : null;
}

export function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'unknown'; }
}

export function shortHash(input: string): string {
  return createHash('sha1').update(input).digest('hex').slice(0, 16);
}

export function postIdFor(siteId: string, slug: string): string {
  return createHash('sha1').update(`${siteId}::${slug}`).digest('hex').slice(0, 24);
}

/** Build the media list for a scraped post. */
export function buildMedia(images: string[], embeds: string[]): PostMediaItem[] {
  const out: PostMediaItem[] = [];
  const usedIds = new Set<string>();
  embeds.forEach((rawUrl, index) => {
    const uuid = embedUuid(rawUrl);
    const direct = isDirectVideoUrl(rawUrl);
    // VideoCelebs embeds (…/embed/<id>) are resolved to a fresh file URL at play time by /api/video.
    const vcEmbed = /^https?:\/\/(?:www\.)?videocelebs\.net\/embed\/(\d+)/i.exec(rawUrl);
    const vcPlaceholder = vcEmbed ? `https://videocelebs.net/get_file/${vcEmbed[1]}.mp4` : null;
    const id = uuid ?? `ext-${shortHash(rawUrl)}`;
    if (usedIds.has(id)) return;
    usedIds.add(id);
    // Cover: entry 0 → images[0]; entry i → images[i] when the post published one per video.
    // Never fall back to images[0] for i>0 — that would make two videos share one cover.
    let thumb: string | null = null;
    if (index === 0) thumb = images[0] ?? null;
    else if (images[index]) thumb = images[index]!;
    out.push({
      id,
      kind: uuid || direct || vcPlaceholder ? 'video' : 'iframe',
      embedUrl: rawUrl,
      videoUrl: uuid ? `https://video.downloaddirect.xyz/${uuid}.mp4` : direct ? rawUrl : vcPlaceholder,
      host: hostOf(rawUrl),
      thumbnailUrl: thumb,
      durationSeconds: null,
    });
  });
  return out;
}

export interface IngestOutcome {
  added: number;
  updated: number;
  unchanged: number;
}

export async function upsertPostRecord(siteId: string, rec: ScrapedPostRecord, opts: { source?: string } = {}): Promise<'added' | 'updated' | 'unchanged'> {
  const slug = (rec.slug || rec.url.split('/post/')[1] || '').split(/[?#]/)[0];
  if (!slug) throw new Error('post record has no slug');
  const id = postIdFor(siteId, slug);
  const images = (rec.images || []).filter((x) => typeof x === 'string' && x);
  const embeds = (rec.embeds || []).filter((x) => typeof x === 'string' && x);
  const media = buildMedia(images, embeds);
  const kind = embeds.length > 0 ? 'video' : (images.length > 0 ? 'gallery' : 'unknown');
  const cover = rec.thumbnail_url || images[0] || null;
  if (media[0] && !media[0].thumbnailUrl && cover) media[0].thumbnailUrl = cover;

  const title = (rec.name || rec.title || 'Untitled').trim();
  const categories = (rec.categories || []).filter(Boolean);
  const categorySlugs = (rec.category_links || []).map((c) => c.slug).filter(Boolean);
  const publishedAt = rec.created_at ? new Date(rec.created_at) : null;
  const publishedIso = publishedAt && Number.isFinite(publishedAt.getTime()) ? publishedAt.toISOString() : null;
  const updatedIso = rec.updated_at && Number.isFinite(Date.parse(rec.updated_at)) ? new Date(rec.updated_at).toISOString() : null;
  const contentHash = shortHash(JSON.stringify([title, rec.description, rec.post_description, images, embeds, categories, publishedIso]));

  const existing = await query<{ id: string; content_hash: string | null; media: PostMediaItem[] }>(
    `SELECT id, content_hash, media FROM posts WHERE site_id = $1 AND slug = $2`, [siteId, slug],
  );
  if (existing.rows[0]) {
    const row = existing.rows[0];
    if (row.content_hash === contentHash) {
      await query(`UPDATE posts SET scraped_at = NOW() WHERE id = $1`, [row.id]);
      return 'unchanged';
    }
    // Preserve already-resolved per-video thumbnails (image or captured) across refreshes.
    const prev = new Map((row.media || []).map((m) => [m.id, m]));
    for (const m of media) {
      const old = prev.get(m.id);
      if (old && old.thumbnailUrl && !m.thumbnailUrl) m.thumbnailUrl = old.thumbnailUrl;
      if (old && old.durationSeconds != null && m.durationSeconds == null) m.durationSeconds = old.durationSeconds;
    }
    await query(
      `UPDATE posts SET title=$2, name=$3, description=$4, post_description=$5, thumbnail_url=$6, images=$7::jsonb,
         categories=$8::jsonb, category_slugs=$9::jsonb, tags=$10::jsonb, media=$11::jsonb, media_count=$12, kind=$13,
         published_at=$14, updated_at=$15, scraped_at=NOW(), content_hash=$16, status = CASE WHEN status='hidden' THEN 'hidden' ELSE 'published' END
       WHERE id=$1`,
      [row.id, title, rec.name || null, rec.description || null, rec.post_description || null, cover, JSON.stringify(images),
        JSON.stringify(categories), JSON.stringify(categorySlugs), JSON.stringify(categories), JSON.stringify(media), media.length, kind,
        publishedIso, updatedIso, contentHash],
    );
    return 'updated';
  }

  await query(
    `INSERT INTO posts (id, site_id, slug, url, kind, title, name, description, post_description, thumbnail_url, images, categories, category_slugs, tags, media, media_count, published_at, updated_at, scraped_at, content_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14::jsonb,$15::jsonb,$16,$17,$18,NOW(),$19)`,
    [id, siteId, slug, rec.url, kind, title, rec.name || null, rec.description || null, rec.post_description || null, cover,
      JSON.stringify(images), JSON.stringify(categories), JSON.stringify(categorySlugs), JSON.stringify(categories), JSON.stringify(media), media.length,
      publishedIso, updatedIso, contentHash],
  );
  return 'added';
}

export async function applyPostRecords(siteId: string, records: ScrapedPostRecord[]): Promise<IngestOutcome> {
  const out: IngestOutcome = { added: 0, updated: 0, unchanged: 0 };
  for (const rec of records) {
    try {
      const r = await upsertPostRecord(siteId, rec);
      out[r]++;
    } catch (error) {
      console.warn('[ingest] post failed:', rec.url, error instanceof Error ? error.message : error);
    }
  }
  return out;
}

/** All post URLs already stored for a site (for sitemap diffing). */
export async function knownPostUrls(siteId: string): Promise<Set<string>> {
  const res = await query<{ url: string }>(`SELECT url FROM posts WHERE site_id = $1`, [siteId]);
  return new Set(res.rows.map((r) => r.url));
}

/** Update one media entry's cover/duration after capture. */
export async function setMediaCover(postId: string, mediaId: string, patch: { thumbnailUrl?: string; durationSeconds?: number | null }): Promise<void> {
  await tx(async (c) => {
    const res = await c.query<{ media: PostMediaItem[]; cover_captured: number }>(`SELECT media, cover_captured FROM posts WHERE id = $1 FOR UPDATE`, [postId]);
    const row = res.rows[0];
    if (!row) return;
    let changed = false;
    const media = (row.media || []).map((m) => {
      if (m.id !== mediaId) return m;
      changed = true;
      return { ...m, ...patch };
    });
    if (!changed) return;
    const captured = media.filter((m) => m.thumbnailUrl).length;
    await c.query(`UPDATE posts SET media = $2::jsonb, cover_captured = $3 WHERE id = $1`, [postId, JSON.stringify(media), captured]);
  });
}
