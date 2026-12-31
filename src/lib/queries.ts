import { ensureBooted } from '@/lib/boot';
import { cached, invalidateCaches, many, one, query, tx } from '@/lib/db';
import { demoPostById, demoPosts, demoRelatedPosts, safeMode } from '@/lib/safe-mode';
import { ensureSites } from '@/lib/scraper/sites';

export interface SiteInfo {
  id: string;
  name: string;
  domain: string;
  baseUrl: string;
  tagline: string | null;
  description: string | null;
  logoUrl: string | null;
  accent: string;
  accent2: string;
  enabled: boolean;
  position: number;
  aspectRatio: number;
  postCount: number;
  videoCount: number;
  todayCount: number;
  lastScrapedAt: string | null;
}

export interface PostMedia {
  id: string;
  kind: 'video' | 'iframe';
  embedUrl: string;
  videoUrl: string | null;
  host: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
}

export interface PostCard {
  id: string;
  siteId: string;
  siteName: string;
  siteAccent: string;
  slug: string;
  url: string;
  kind: string;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  mediaCount: number;
  media: PostMedia[];
  /** Every image the post published, in order. For video posts the first `media.length` entries are the per-video posters; the rest (and all of them on gallery posts) are photos. */
  images: string[];
  /** Photos that are not a video poster — the whole set on a gallery post, the extras on a mixed post. */
  photos: string[];
  photoCount: number;
  categories: string[];
  views: number;
  likes: number;
  publishedAt: string | null;
  scrapedAt: string;
  aspectRatio: number;
  pinnedAt: string | null;
  /** Locked posts need a Kisses payment before the media is revealed. */
  locked: boolean;
  /** Price in Velvet Kisses. */
  price: number;
}

export interface GalleryItem {
  id: string;
  title: string | null;
  caption: string | null;
  imageUrl: string;
  storagePath: string | null;
  position: number;
  status: string;
  createdAt: string;
}

export interface ThreadItem {
  id: string;
  userId: string;
  authorName: string;
  authorUsername: string | null;
  authorAvatar: string | null;
  title: string;
  body: string;
  imageUrl: string | null;
  status: string;
  pinnedAt: string | null;
  replyCount: number;
  views: number;
  category: string;
  prefix: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ThreadReply {
  id: string;
  threadId: string;
  userId: string;
  authorName: string;
  authorUsername: string | null;
  authorAvatar: string | null;
  body: string;
  status: string;
  createdAt: string;
}

type Row = Record<string, unknown>;

function rowToPost(r: Row, siteAccent = '#FF3D7F'): PostCard {
  const media = (Array.isArray(r.media) ? r.media : []) as PostMedia[];
  const images = (Array.isArray(r.images) ? r.images : []).filter((x): x is string => typeof x === 'string' && x.length > 0);
  const kind = String(r.kind ?? 'post');
  // Gallery posts: every image is a photo. Video posts: the first media.length images are the video posters,
  // the images after that are extra photos (mixed posts).
  const photos = kind === 'gallery' ? images : images.slice(media.length);
  const photoCount = photos.length;
  return {
    id: String(r.id),
    siteId: String(r.site_id),
    siteName: String(r.site_name ?? r.site_id),
    siteAccent: String(r.site_accent ?? siteAccent),
    slug: String(r.slug),
    url: String(r.url),
    kind,
    title: String(r.title),
    description: r.description == null ? null : String(r.description),
    thumbnailUrl: r.thumbnail_url == null ? null : String(r.thumbnail_url),
    mediaCount: Number(r.media_count ?? media.length),
    media,
    images,
    photos,
    photoCount,
    categories: (Array.isArray(r.categories) ? r.categories : []).map(String),
    views: Number(r.views ?? 0),
    likes: Number(r.likes ?? 0),
    publishedAt: r.published_at ? new Date(String(r.published_at)).toISOString() : null,
    scrapedAt: r.scraped_at ? new Date(String(r.scraped_at)).toISOString() : new Date().toISOString(),
    aspectRatio: Number(r.site_aspect ?? 0.75),
    pinnedAt: r.pinned_at ? new Date(String(r.pinned_at)).toISOString() : null,
    locked: Boolean(r.locked),
    price: Math.max(0, Number(r.price ?? 0)),
  };
}

/** Cards never need media URLs for a locked post — strip them so the paywall cannot be bypassed. */
function publicCard(post: PostCard): PostCard {
  if (!post.locked) return post;
  return { ...post, media: [], images: [], photos: [] };
}

const POST_SELECT = `
  p.id, p.site_id, p.slug, p.url, p.kind, p.title, p.description, p.thumbnail_url, p.images, p.media, p.media_count,
  p.categories, p.views, p.likes, p.published_at, p.scraped_at, p.pinned_at, p.locked, p.price,
  s.name AS site_name, s.accent AS site_accent, s.aspect_ratio AS site_aspect
  FROM posts p JOIN sites s ON s.id = p.site_id
`;

export async function listSitesWithCounts(): Promise<SiteInfo[]> {
  await ensureBooted();
  const { videos: safe } = await safeMode();
  return cached('sites-with-counts:' + (safe ? 'safe' : 'live'), 60_000, async () => {
    const sites = await listSitesWithCountsUncached();
    if (!safe) return sites;
    // Safe mode: show only the sample counts so the house cards match the grid.
    const demo = demoPosts();
    return sites.map((site) => {
      const n = demo.filter((p) => p.siteId === site.id).length;
      return { ...site, postCount: n, videoCount: n, todayCount: n, lastScrapedAt: null };
    });
  });
}

async function listSitesWithCountsUncached(): Promise<SiteInfo[]> {
  await ensureSites();
  const rows = await many<Row>(`
    SELECT s.id, s.name, s.domain, s.base_url, s.tagline, s.description, s.logo_url, s.accent, s.accent_2, s.enabled, s.position, s.aspect_ratio,
           s.last_scraped_at::text AS last_scraped_at,
           COALESCE(c.total, 0)::int AS post_count,
           COALESCE(c.videos, 0)::int AS video_count,
           COALESCE(c.today, 0)::int AS today_count
    FROM sites s
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS total,
             COALESCE(SUM(GREATEST(p.media_count, 1)), 0) AS videos,
             COUNT(*) FILTER (WHERE COALESCE(p.published_at, p.scraped_at) >= NOW() - INTERVAL '24 hours') AS today
      FROM posts p WHERE p.site_id = s.id AND p.status = 'published'
    ) c ON TRUE
    ORDER BY s.position ASC, s.name ASC
  `);
  return rows.map((r) => ({
    id: String(r.id), name: String(r.name), domain: String(r.domain), baseUrl: String(r.base_url),
    tagline: r.tagline == null ? null : String(r.tagline), description: r.description == null ? null : String(r.description),
    logoUrl: r.logo_url == null ? null : String(r.logo_url), accent: String(r.accent), accent2: String(r.accent_2),
    enabled: Boolean(r.enabled), position: Number(r.position), aspectRatio: Number(r.aspect_ratio),
    postCount: Number(r.post_count), videoCount: Number(r.video_count), todayCount: Number(r.today_count),
    lastScrapedAt: r.last_scraped_at == null ? null : String(r.last_scraped_at),
  }));
}

export async function getSite(id: string): Promise<SiteInfo | null> {
  const all = await listSitesWithCounts();
  return all.find((s) => s.id === id) ?? null;
}

export type SortKey = 'newest' | 'trending' | 'liked' | 'viewed' | 'oldest';

const ORDER_BY: Record<SortKey, string> = {
  newest: `COALESCE(p.published_at, p.scraped_at) DESC NULLS LAST, p.scraped_at DESC`,
  oldest: `COALESCE(p.published_at, p.scraped_at) ASC NULLS FIRST`,
  viewed: `p.views DESC, COALESCE(p.published_at, p.scraped_at) DESC`,
  liked: `p.likes DESC, COALESCE(p.published_at, p.scraped_at) DESC`,
  // Trending today: views in the last 24h and likes weighted, falling back to lifetime views velocity.
  trending: `(COALESCE(t.v24, 0) * 6 + COALESCE(t.l24, 0) * 10 + COALESCE(t.v7, 0) * 0.5 + LEAST(p.views, 50) * 0.05) DESC, COALESCE(p.published_at, p.scraped_at) DESC`,
};

export interface ListPostsParams {
  siteId?: string;
  q?: string;
  category?: string;
  sort?: SortKey;
  page?: number;
  perPage?: number;
  excludePinned?: boolean;
  kind?: 'video' | 'gallery';
}

export interface PostPage {
  items: PostCard[];
  total: number;
  page: number;
  perPage: number;
  hasMore: boolean;
}

export async function listPosts(params: ListPostsParams = {}): Promise<PostPage> {
  await ensureBooted();
  const { videos: safe } = await safeMode();
  if (safe) return demoListPosts(params);
  const cacheKey = 'posts:' + JSON.stringify([
    params.siteId || '', params.category || '', params.kind || '', params.sort || 'newest',
    params.page || 1, params.perPage || 24, params.excludePinned ? 1 : 0, (params.q || '').toLowerCase(),
  ]);
  return cached(cacheKey, params.q ? 30_000 : 30_000, () => listPostsUncached(params));
}

async function listPostsUncached(params: ListPostsParams): Promise<PostPage> {
  const page = Math.max(1, params.page ?? 1);
  const perPage = Math.min(60, Math.max(1, params.perPage ?? 24));
  const sort: SortKey = params.sort ?? 'newest';
  const where: string[] = [`p.status = 'published'`];
  const values: unknown[] = [];
  const add = (v: unknown) => { values.push(v); return `$${values.length}`; };
  if (params.siteId) where.push(`p.site_id = ${add(params.siteId)}`);
  if (params.category) where.push(`p.category_slugs ? ${add(params.category)}`);
  if (params.kind) where.push(`p.kind = ${add(params.kind)}`);
  if (params.excludePinned) where.push(`p.pinned_at IS NULL`);
  if (params.q) {
    const like = add(`%${params.q.replace(/[%_]/g, ' ')}%`);
    where.push(`(p.title ILIKE ${like} OR COALESCE(p.description,'') ILIKE ${like} OR p.categories::text ILIKE ${like})`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;

  // Engagement buckets for the trending score (today = last 24h, week = last 7d).
  const trendingJoin = sort === 'trending' ? `
    LEFT JOIN LATERAL (
      SELECT
        (SELECT COUNT(*) FROM post_views v WHERE v.post_id = p.id AND v.created_at >= NOW() - INTERVAL '24 hours') AS v24,
        (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id AND l.created_at >= NOW() - INTERVAL '24 hours') AS l24,
        (SELECT COUNT(*) FROM post_views v WHERE v.post_id = p.id AND v.created_at >= NOW() - INTERVAL '7 days') AS v7
    ) t ON TRUE` : '';

  // One round-trip: total via a window function alongside the page rows.
  const limit = add(perPage);
  const offset = add((page - 1) * perPage);
  const rows = await many<Row & { _total?: number }>(
    `SELECT ${POST_SELECT.replace('FROM posts p', ', COUNT(*) OVER()::int AS _total FROM posts p')} ${trendingJoin} ${whereSql} ORDER BY ${ORDER_BY[sort]} LIMIT ${limit} OFFSET ${offset}`,
    values,
  );
  const total = rows.length ? Number(rows[0]!._total ?? 0) : (page > 1 ? await countPosts(whereSql, values.slice(0, values.length - 2)) : 0);
  return { items: rows.map((r) => publicCard(rowToPost(r))), total, page, perPage, hasMore: page * perPage < total };
}

/** Safe mode listing: only the generated sample videos, never a database row. */
function demoListPosts(params: ListPostsParams): PostPage {
  const page = Math.max(1, params.page ?? 1);
  const perPage = Math.min(60, Math.max(1, params.perPage ?? 24));
  const sort: SortKey = params.sort ?? 'newest';
  const q = (params.q || '').trim().toLowerCase();
  let items = demoPosts().filter((p) => {
    if (params.siteId && p.siteId !== params.siteId) return false;
    if (params.kind === 'gallery') return false;
    if (params.category && !p.categories.some((c) => c.toLowerCase() === params.category!.toLowerCase())) return false;
    if (q && !`${p.title} ${p.siteName} ${p.categories.join(' ')}`.toLowerCase().includes(q)) return false;
    return true;
  });
  if (sort === 'trending' || sort === 'viewed') items = [...items].sort((a, b) => b.views - a.views);
  else if (sort === 'liked') items = [...items].sort((a, b) => b.likes - a.likes);
  else if (sort === 'oldest') items = [...items].reverse();
  const total = items.length;
  const start = (page - 1) * perPage;
  return { items: items.slice(start, start + perPage), total, page, perPage, hasMore: page * perPage < total };
}

async function countPosts(whereSql: string, values: unknown[]): Promise<number> {
  const r = await one<{ n: number }>(`SELECT COUNT(*)::int AS n FROM posts p ${whereSql}`, values);
  return r?.n ?? 0;
}

export async function getPostById(id: string): Promise<(PostCard & { postDescription: string | null; siteDomain: string }) | null> {
  await ensureBooted();
  const { videos: safe } = await safeMode();
  if (safe) return demoPostById(id);
  return cached('post:' + id, 20_000, () => getPostByIdUncached(id));
}

async function getPostByIdUncached(id: string): Promise<(PostCard & { postDescription: string | null; siteDomain: string }) | null> {
  const r = await one<Row>(
    `SELECT p.id, p.site_id, p.slug, p.url, p.kind, p.title, p.description, p.thumbnail_url, p.images, p.media, p.media_count,
       p.categories, p.views, p.likes, p.published_at, p.scraped_at, p.pinned_at, p.locked, p.price,
       s.name AS site_name, s.accent AS site_accent, s.aspect_ratio AS site_aspect,
       p.post_description, s.domain AS site_domain, s.base_url AS site_base
     FROM posts p JOIN sites s ON s.id = p.site_id WHERE p.id = $1`,
    [id],
  );
  if (!r) return null;
  const base = rowToPost(r);
  return { ...base, postDescription: r.post_description == null ? null : String(r.post_description), siteDomain: String(r.site_domain) };
}

/**
 * Recommendation engine for "More like this".
 * Primary list = the SAME house only, ranked by shared tags then freshness.
 * Only when the house has fewer posts than the limit do we top up with
 * tag-matching posts from other houses.
 */
export async function relatedPosts(post: PostCard, limit = 8): Promise<PostCard[]> {
  const { videos: safe } = await safeMode();
  if (safe) return demoRelatedPosts(post.id, limit);
  return cached('related:v2:' + post.id + ':' + limit, 60_000, () => relatedPostsUncached(post, limit));
}

async function relatedPostsUncached(post: PostCard, limit: number): Promise<PostCard[]> {
  const cats = post.categories.slice(0, 10);
  const rows = await many<Row>(
    `SELECT ${POST_SELECT}
     WHERE p.status = 'published' AND p.id <> $1 AND p.site_id = $2
     ORDER BY (p.category_slugs ?| $3::text[]) DESC, p.likes DESC, COALESCE(p.published_at, p.scraped_at) DESC LIMIT $4`,
    [post.id, post.siteId, cats, limit],
  );
  let items = rows.map((r) => publicCard(rowToPost(r)));
  if (items.length < limit) {
    const fill = await many<Row>(
      `SELECT ${POST_SELECT}
       WHERE p.status = 'published' AND p.id <> $1 AND p.site_id <> $2
         AND (p.category_slugs ?| $3::text[] OR $3::text[] = '{}'::text[])
       ORDER BY (p.category_slugs ?| $3::text[]) DESC, p.likes DESC, COALESCE(p.published_at, p.scraped_at) DESC LIMIT $4`,
      [post.id, post.siteId, cats, limit - items.length],
    );
    items = items.concat(fill.map((r) => publicCard(rowToPost(r))));
  }
  return items;
}

export async function getPinned(limit = 6): Promise<PostCard[]> {
  const { videos: safe } = await safeMode();
  if (safe) return [];
  const rows = await many<Row>(`SELECT ${POST_SELECT} WHERE p.status = 'published' AND p.pinned_at IS NOT NULL ORDER BY p.pinned_at DESC LIMIT $1`, [limit]);
  return rows.map((r) => publicCard(rowToPost(r)));
}

export interface HomeData {
  sites: SiteInfo[];
  trending: PostCard[];
  pinned: PostCard[];
  stats: { posts: number; videos: number; sites: number; today: number };
}

export async function getHomeData(): Promise<HomeData> {
  await ensureBooted();
  const { videos: safe } = await safeMode();
  return cached('home-data:' + (safe ? 'safe' : 'live'), 25_000, async () => {
    if (safe) {
      const sites = await listSitesWithCounts();
      const demo = demoPosts();
      return {
        sites,
        trending: [...demo].sort((a, b) => b.views - a.views).slice(0, 10),
        pinned: [],
        stats: { posts: demo.length, videos: demo.length, sites: sites.filter((s) => s.enabled).length, today: demo.length },
      };
    }
    const [sites, trending, pinned, statRow] = await Promise.all([
      listSitesWithCounts(),
      listPosts({ sort: 'trending', perPage: 10, page: 1 }),
      getPinned(6),
      one<{ posts: number; videos: number; today: number }>(`
        SELECT COUNT(*)::int AS posts, COALESCE(SUM(GREATEST(media_count, 1)), 0)::int AS videos,
               COUNT(*) FILTER (WHERE COALESCE(published_at, scraped_at) >= NOW() - INTERVAL '24 hours')::int AS today
        FROM posts WHERE status = 'published'`),
    ]);
    return {
      sites,
      trending: trending.items,
      pinned,
      stats: { posts: statRow?.posts ?? 0, videos: statRow?.videos ?? 0, sites: sites.filter((s) => s.enabled).length, today: statRow?.today ?? 0 },
    };
  });
}

/** "Trending today" board — ranked by engagement in the last 24h, falling back to velocity. */
export async function getTrendingToday(limit = 30): Promise<PostCard[]> {
  const res = await listPosts({ sort: 'trending', perPage: limit, page: 1 });
  return res.items;
}

export async function listCategories(limit = 40, siteId?: string): Promise<Array<{ slug: string; label: string; count: number }>> {
  const { videos: safe } = await safeMode();
  if (safe) return [];
  const rows = await many<{ slug: string; label: string; n: number }>(`
    SELECT s.slug, COALESCE(MAX(s.label), s.slug) AS label, COUNT(*)::int AS n FROM (
      SELECT jsonb_array_elements_text(p.category_slugs) AS slug,
             p.categories->>(ord - 1) AS label
      FROM posts p, generate_series(1, jsonb_array_length(p.category_slugs)) AS ord
      WHERE p.status = 'published' ${siteId ? `AND p.site_id = $2` : ''}
    ) s
    WHERE s.label IS NOT NULL
    GROUP BY s.slug ORDER BY n DESC LIMIT $1`,
    siteId ? [limit, siteId] : [limit],
  );
  return rows.map((r) => ({ slug: r.slug, label: r.label, count: r.n }));
}

export async function listGallery(onlyPublished = true): Promise<GalleryItem[]> {
  await ensureBooted();
  return cached('gallery:' + (onlyPublished ? 'pub' : 'all'), 30_000, () => listGalleryUncached(onlyPublished));
}

async function listGalleryUncached(onlyPublished: boolean): Promise<GalleryItem[]> {
  const rows = await many<Row>(`SELECT id, title, caption, image_url, storage_path, position, status, created_at::text AS created_at FROM gallery_items ${onlyPublished ? `WHERE status = 'published'` : ''} ORDER BY position ASC, created_at DESC`);
  return rows.map((r) => ({
    id: String(r.id), title: r.title == null ? null : String(r.title), caption: r.caption == null ? null : String(r.caption),
    imageUrl: String(r.image_url), storagePath: r.storage_path == null ? null : String(r.storage_path),
    position: Number(r.position ?? 0), status: String(r.status ?? 'published'), createdAt: String(r.created_at),
  }));
}

function rowToThread(r: Row): ThreadItem {
  return {
    id: String(r.id), userId: String(r.user_id), authorName: String(r.author_name || 'Member'),
    authorUsername: r.author_username == null ? null : String(r.author_username),
    authorAvatar: r.author_avatar == null ? null : String(r.author_avatar),
    title: String(r.title), body: String(r.body ?? ''), imageUrl: r.image_url == null ? null : String(r.image_url),
    status: String(r.status ?? 'published'), pinnedAt: r.pinned_at ? new Date(String(r.pinned_at)).toISOString() : null,
    replyCount: Number(r.reply_count ?? 0), views: Number(r.views ?? 0),
    category: String(r.category ?? 'general') || 'general', prefix: r.prefix == null ? null : String(r.prefix),
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at ?? r.created_at)).toISOString(),
  };
}

const THREAD_SELECT = `t.id, t.user_id, t.author_name, t.title, t.body, t.image_url, t.status, t.pinned_at, t.reply_count, t.views, t.category, t.prefix, t.created_at, t.updated_at, u.username AS author_username, u.avatar_url AS author_avatar`;

/** Threads feed — pinned first, then newest. */
export async function listThreads(onlyPublished = true): Promise<ThreadItem[]> {
  await ensureBooted();
  return cached('threads:' + (onlyPublished ? 'pub' : 'all'), 20_000, async () => {
    const rows = await many<Row>(
      `SELECT ${THREAD_SELECT} FROM threads t LEFT JOIN users u ON u.id = t.user_id
       ${onlyPublished ? `WHERE t.status = 'published'` : ''}
       ORDER BY (t.pinned_at IS NOT NULL) DESC, t.pinned_at DESC NULLS LAST, t.created_at DESC LIMIT 150`,
    );
    const items = rows.map(rowToThread);
    // Safe mode for videos: never show user-posted images either.
    const { videos: safe } = await safeMode();
    return safe ? items.map((t) => ({ ...t, imageUrl: null })) : items;
  });
}

export interface ForumStats {
  members: number;
  threads: number;
  replies: number;
  newestMember: { displayName: string; username: string | null; avatarUrl: string | null; createdAt: string } | null;
  topPosters: Array<{ displayName: string; username: string | null; avatarUrl: string | null; threads: number }>;
  latestPosts: Array<{ threadId: string; threadTitle: string; authorName: string; authorUsername: string | null; createdAt: string }>;
}

/** Board statistics for the BHW-style forum sidebar. */
export async function getForumStats(): Promise<ForumStats> {
  await ensureBooted();
  return cached('forum-stats', 20_000, async () => {
    const [counts, newest, posters, latest] = await Promise.all([
      one<{ members: number; threads: number; replies: number }>(`
        SELECT (SELECT COUNT(*)::int FROM users WHERE suspended = FALSE) AS members,
               (SELECT COUNT(*)::int FROM threads WHERE status = 'published') AS threads,
               (SELECT COUNT(*)::int FROM thread_replies WHERE status = 'published') AS replies`),
      one<Row>(`SELECT display_name, username, avatar_url, created_at FROM users WHERE suspended = FALSE ORDER BY created_at DESC LIMIT 1`),
      many<Row>(`SELECT t.user_id, COALESCE(MAX(u.display_name), MAX(t.author_name), 'Member') AS display_name, MAX(u.username) AS username, MAX(u.avatar_url) AS avatar_url, COUNT(*)::int AS n
                 FROM threads t LEFT JOIN users u ON u.id = t.user_id WHERE t.status = 'published' GROUP BY t.user_id ORDER BY n DESC, MAX(t.created_at) DESC LIMIT 5`),
      many<Row>(`SELECT t.id, t.title, t.author_name, u.username, t.created_at FROM threads t LEFT JOIN users u ON u.id = t.user_id WHERE t.status = 'published' ORDER BY t.created_at DESC LIMIT 5`),
    ]);
    return {
      members: Number(counts?.members ?? 0), threads: Number(counts?.threads ?? 0), replies: Number(counts?.replies ?? 0),
      newestMember: newest ? { displayName: String(newest.display_name || 'Member'), username: newest.username == null ? null : String(newest.username), avatarUrl: newest.avatar_url == null ? null : String(newest.avatar_url), createdAt: new Date(String(newest.created_at)).toISOString() } : null,
      topPosters: posters.map((p) => ({ displayName: String(p.display_name || 'Member'), username: p.username == null ? null : String(p.username), avatarUrl: p.avatar_url == null ? null : String(p.avatar_url), threads: Number(p.n ?? 0) })),
      latestPosts: latest.map((l) => ({ threadId: String(l.id), threadTitle: String(l.title), authorName: String(l.author_name || 'Member'), authorUsername: l.username == null ? null : String(l.username), createdAt: new Date(String(l.created_at)).toISOString() })),
    };
  });
}

export async function getThread(id: string): Promise<{ thread: ThreadItem; replies: ThreadReply[] } | null> {
  await ensureBooted();
  return cached('thread:' + id, 12_000, async () => {
    const r = await one<Row>(`SELECT ${THREAD_SELECT} FROM threads t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = $1`, [id]);
    if (!r) return null;
    // A read counts as a thread view; the cached payload keeps this cheap.
    await query(`UPDATE threads SET views = views + 1 WHERE id = $1`, [id]).catch(() => {});
    const replyRows = await many<Row>(
      `SELECT r.id, r.thread_id, r.user_id, r.author_name, r.body, r.status, r.created_at, u.username AS author_username, u.avatar_url AS author_avatar
       FROM thread_replies r LEFT JOIN users u ON u.id = r.user_id
       WHERE r.thread_id = $1 AND r.status = 'published' ORDER BY r.created_at ASC LIMIT 200`,
      [id],
    );
    const thread = rowToThread(r);
    thread.views += 1;
    const { videos: safe } = await safeMode();
    if (safe) thread.imageUrl = null;
    return {
      thread,
      replies: replyRows.map((x) => ({
        id: String(x.id), threadId: String(x.thread_id), userId: String(x.user_id), authorName: String(x.author_name || 'Member'),
        authorUsername: x.author_username == null ? null : String(x.author_username),
        authorAvatar: x.author_avatar == null ? null : String(x.author_avatar),
        body: String(x.body), status: String(x.status ?? 'published'), createdAt: new Date(String(x.created_at)).toISOString(),
      })),
    };
  });
}

/**
 * Count a view once the player has been watched for >= 5 seconds.
 * Every watch adds a new row, so watching the same video again always counts.
 */
export async function recordView(postId: string, viewerKey: string): Promise<{ counted: boolean; views: number; found: boolean }> {
  const result = await tx(async (c) => {
    const post = await c.query<{ views: number }>(`SELECT views FROM posts WHERE id = $1 AND status = 'published' FOR UPDATE`, [postId]);
    if (!post.rows[0]) return { counted: false, views: 0, found: false };
    await c.query(`INSERT INTO post_views (post_id, viewer_key) VALUES ($1, $2)`, [postId, viewerKey]);
    const updated = await c.query<{ views: number }>(`UPDATE posts SET views = views + 1 WHERE id = $1 RETURNING views`, [postId]);
    return { counted: true, views: Number(updated.rows[0]?.views ?? 0), found: true };
  });
  // The watch page, cards and trending all cache their counts for a short time.
  if (result.counted) invalidateCaches();
  return result;
}

export async function toggleLike(postId: string, userId: string): Promise<{ liked: boolean; likes: number; found: boolean }> {
  const result = await tx(async (c) => {
    const post = await c.query<{ id: string }>(`SELECT id FROM posts WHERE id = $1 AND status = 'published' FOR UPDATE`, [postId]);
    if (!post.rows[0]) return { liked: false, likes: 0, found: false };
    const existing = await c.query<{ post_id: string }>(`SELECT post_id FROM likes WHERE post_id = $1 AND user_id = $2`, [postId, userId]);
    let liked: boolean;
    if (existing.rows[0]) {
      await c.query(`DELETE FROM likes WHERE post_id = $1 AND user_id = $2`, [postId, userId]);
      liked = false;
    } else {
      await c.query(`INSERT INTO likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [postId, userId]);
      liked = true;
    }
    // Re-count from the likes table so the counter can never drift.
    const updated = await c.query<{ likes: number }>(
      `UPDATE posts SET likes = (SELECT COUNT(*)::int FROM likes WHERE post_id = $1) WHERE id = $1 RETURNING likes`, [postId]);
    return { liked, likes: Number(updated.rows[0]?.likes ?? 0), found: true };
  });
  invalidateCaches();
  return result;
}

export async function likedPostIds(userId: string): Promise<Set<string>> {
  const rows = await many<{ post_id: string }>(`SELECT post_id FROM likes WHERE user_id = $1`, [userId]);
  return new Set(rows.map((r) => r.post_id));
}

export async function listLikedPosts(userId: string, limit = 60): Promise<PostCard[]> {
  await ensureBooted();
  const { videos: safe } = await safeMode();
  if (safe) return [];
  const rows = await many<Row>(
    `SELECT ${POST_SELECT} JOIN likes l ON l.post_id = p.id AND l.user_id = $1 ORDER BY l.created_at DESC LIMIT $2`,
    [userId, limit],
  );
  return rows.map((r) => publicCard(rowToPost(r)));
}

/** Posts this member unlocked with Kisses, newest unlock first. */
export async function listUnlockedPosts(userId: string, limit = 40): Promise<PostCard[]> {
  await ensureBooted();
  const { videos: safe } = await safeMode();
  if (safe) return [];
  const rows = await many<Row>(
    `SELECT ${POST_SELECT} JOIN post_unlocks u ON u.post_id = p.id AND u.user_id = $1
     WHERE p.status = 'published' ORDER BY u.created_at DESC LIMIT $2`,
    [userId, limit],
  );
  return rows.map((r) => rowToPost(r));
}

export async function randomPostId(siteId?: string): Promise<string | null> {
  const { videos: safe } = await safeMode();
  if (safe) {
    const demo = demoPosts().filter((p) => !siteId || p.siteId === siteId);
    if (!demo.length) return null;
    return demo[Math.floor(Math.random() * demo.length)]!.id;
  }
  const r = siteId
    ? await one<{ id: string }>(`SELECT id FROM posts WHERE status = 'published' AND site_id = $1 ORDER BY RANDOM() LIMIT 1`, [siteId])
    : await one<{ id: string }>(`SELECT id FROM posts WHERE status = 'published' ORDER BY RANDOM() LIMIT 1`);
  return r?.id ?? null;
}

export interface AdminStats {
  posts: number; videos: number; sites: number; users: number; views: number; likes: number; gallery: number; threads: number; today: number; scraped24h: number;
}

export async function adminStats(): Promise<AdminStats> {
  const [p, g, t] = await Promise.all([
    one<{ posts: number; videos: number; views: number; likes: number; today: number; scraped24h: number }>(`
      SELECT COUNT(*)::int AS posts, COALESCE(SUM(GREATEST(media_count, 1)), 0)::int AS videos,
             COALESCE(SUM(views), 0)::int AS views, COALESCE(SUM(likes), 0)::int AS likes,
             COUNT(*) FILTER (WHERE COALESCE(published_at, scraped_at) >= NOW() - INTERVAL '24 hours')::int AS today,
             COUNT(*) FILTER (WHERE scraped_at >= NOW() - INTERVAL '24 hours')::int AS scraped24h
      FROM posts WHERE status = 'published'`),
    one<{ n: number }>(`SELECT COUNT(*)::int AS n FROM gallery_items`),
    one<{ n: number }>(`SELECT COUNT(*)::int AS n FROM threads`).catch(() => null),
  ]);
  const [s, u] = await Promise.all([
    one<{ n: number }>(`SELECT COUNT(*)::int AS n FROM sites`),
    one<{ n: number; suspended: number }>(`SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE suspended)::int AS suspended FROM users`).catch(() => null),
  ]);
  return {
    posts: p?.posts ?? 0, videos: p?.videos ?? 0, views: p?.views ?? 0, likes: p?.likes ?? 0,
    today: p?.today ?? 0, scraped24h: p?.scraped24h ?? 0, gallery: g?.n ?? 0, threads: t?.n ?? 0, sites: s?.n ?? 0, users: u?.n ?? 0,
  };
}
