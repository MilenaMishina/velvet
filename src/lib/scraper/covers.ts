import { query } from '@/lib/db';
import { serverEnv } from '@/lib/env';
import { runBrowserCapture } from '@/lib/scraper/client';
import { setMediaCover, type PostMediaItem } from '@/lib/scraper/ingest';
import { uploadObject } from '@/lib/supabase';

/**
 * Unique covers for every video.
 *
 * A post's cover is unique by construction (each post publishes its own poster).
 * Inside multi-video posts, videos beyond the first use the post's extra images
 * when it has one per video; the rest get a frame captured from their own stream
 * and stored in Supabase Storage at `covers/<site>/<postId>/<mediaId>.jpg`.
 */

export function coverPath(siteId: string, postId: string, mediaId: string): string {
  return `${siteId}/${postId}/${mediaId}.jpg`;
}

/** Deterministic seek fraction per media id so repeated captures of a video pick the same moment. */
export function seekFractionFor(mediaId: string): number {
  let h = 0;
  for (let i = 0; i < mediaId.length; i++) h = (h * 31 + mediaId.charCodeAt(i)) >>> 0;
  return 0.08 + (h % 1000) / 1000 * 0.34; // 0.08 .. 0.42 of the duration
}

export interface CaptureCandidate {
  postId: string;
  siteId: string;
  mediaId: string;
  embedUrl: string;
}

/** Posts that still have at least one video without its own cover. */
export async function findPostsNeedingCovers(limit = 50): Promise<Array<{ postId: string; siteId: string; missing: PostMediaItem[] }>> {
  const res = await query<{ id: string; site_id: string; media: PostMediaItem[] }>(
    `SELECT id, site_id, media FROM posts
     WHERE status = 'published' AND media_count > 0
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(media) AS m WHERE COALESCE(m->>'thumbnailUrl', '') = '')
     ORDER BY published_at DESC NULLS LAST
     LIMIT $1`,
    [limit],
  );
  return res.rows.map((r) => ({
    postId: r.id,
    siteId: r.site_id,
    missing: (r.media || []).filter((m) => !m.thumbnailUrl && m.kind === 'video' && m.videoUrl),
  })).filter((r) => r.missing.length > 0);
}

export async function countPostsNeedingCovers(): Promise<{ posts: number; videos: number }> {
  const res = await query<{ posts: number; videos: number }>(
    `SELECT COUNT(*)::int AS posts, COALESCE(SUM((
        SELECT COUNT(*) FROM jsonb_array_elements(media) AS m
        WHERE COALESCE(m->>'thumbnailUrl', '') = '' AND m->>'kind' = 'video' AND m->>'videoUrl' IS NOT NULL
      )), 0)::int AS videos
     FROM posts WHERE status = 'published' AND media_count > 0
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(media) AS m WHERE COALESCE(m->>'thumbnailUrl', '') = '')`,
  );
  return res.rows[0] ?? { posts: 0, videos: 0 };
}

export interface CapturePassSummary {
  captured: number;
  failed: number;
  remaining: number;
  postsTouched: number;
  keysUsed: string[];
}

/** Run one capture pass over up to `maxVideos` videos (in cloud sessions of up to ~18 each). */
export async function runCoverCapturePass(maxVideos = 12): Promise<CapturePassSummary> {
  const posts = await findPostsNeedingCovers(30);
  const items: CaptureCandidate[] = [];
  for (const p of posts) {
    for (const m of p.missing) {
      if (items.length >= maxVideos) break;
      items.push({ postId: p.postId, siteId: p.siteId, mediaId: m.id, embedUrl: m.embedUrl });
    }
    if (items.length >= maxVideos) break;
  }
  if (!items.length) return { captured: 0, failed: 0, remaining: 0, postsTouched: 0, keysUsed: [] };

  const summary: CapturePassSummary = { captured: 0, failed: 0, remaining: 0, postsTouched: 0, keysUsed: [] };
  const touched = new Set<string>();
  // Sessions: capture one at a time (the browser captures sequentially inside a session).
  let cursor = 0;
  let emptySessions = 0;
  while (cursor < items.length && emptySessions < 2) {
    const batch = items.slice(cursor, cursor + 24);
    let out;
    try {
      out = await runBrowserCapture(batch.map((b) => ({ id: `${b.postId}|${b.mediaId}`, embedUrl: b.embedUrl, seek: seekFractionFor(b.mediaId) })), 80000);
    } catch (error) {
      summary.failed += batch.length;
      summary.remaining = countRemaining(items, cursor);
      console.warn('[covers] capture session failed:', error instanceof Error ? error.message : error);
      break;
    }
    if (out._keyId) summary.keysUsed.push(`#${out._keyId}${out._keyLabel ? ` ${out._keyLabel}` : ''}`);
    const byId = new Map(batch.map((b) => [`${b.postId}|${b.mediaId}`, b]));
    let progressed = 0;
    for (const r of out.results || []) {
      const cand = byId.get(r.id);
      if (!cand) continue;
      if (!r.ok || !r.jpegBase64) { summary.failed++; progressed++; continue; }
      const bytes = Buffer.from(r.jpegBase64, 'base64');
      const path = coverPath(cand.siteId, cand.postId, cand.mediaId);
      const up = await uploadObject(serverEnv.coversBucket, path, bytes, 'image/jpeg');
      if (!up.ok) { summary.failed++; progressed++; continue; }
      const publicUrl = `${up.publicUrl}?v=${Date.now().toString(36)}`;
      await setMediaCover(cand.postId, cand.mediaId, { thumbnailUrl: publicUrl });
      summary.captured++;
      progressed++;
      touched.add(cand.postId);
    }
    // Items the session did not reach stay for the next pass.
    const reached = new Set((out.results || []).map((r) => r.id));
    let nextCursor = cursor + batch.length;
    for (let i = 0; i < batch.length; i++) {
      const b = batch[i]!;
      if (!reached.has(`${b.postId}|${b.mediaId}`)) { nextCursor = cursor + i; break; }
    }
    if (progressed === 0) emptySessions++; else emptySessions = 0;
    cursor = nextCursor;
  }
  summary.postsTouched = touched.size;
  summary.remaining = countRemaining(items, cursor);
  return summary;
}

function countRemaining(items: CaptureCandidate[], cursor: number): number {
  return Math.max(0, items.length - cursor);
}
