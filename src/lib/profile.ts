import { ensureSchema, many, one, query } from '@/lib/db';
import { isValidUsername, normalizeUsername, usernameTaken } from '@/lib/accounts';

/**
 * Public member profiles — /@username.
 *
 * A profile is built from the user row plus live activity across Threads,
 * likes, Kisses unlocks and the Arena. Badges and levels are derived from that
 * activity (no manual grants), so they can never drift out of date.
 */

export type BadgeTier = 'rose' | 'gold' | 'violet' | 'ice' | 'amber';

export interface ProfileBadge {
  id: string;
  label: string;
  description: string;
  tier: BadgeTier;
  icon: string;
  earned: boolean;
  progress?: { current: number; target: number };
}

export interface ProfileStats {
  threads: number;
  replies: number;
  repliesReceived: number;
  likesGiven: number;
  unlocks: number;
  arenaMatches: number;
  arenaWins: number;
  arenaLosses: number;
  arenaDraws: number;
  arenaBest: number;
  arenaStreak: number;
  views: number;
  memberNumber: number;
}

export interface ProfileThreadItem {
  id: string;
  title: string;
  replyCount: number;
  views: number;
  category: string;
  prefix: string | null;
  createdAt: string;
  imageUrl: string | null;
}

export interface ProfileReplyItem {
  id: string;
  threadId: string;
  threadTitle: string;
  body: string;
  createdAt: string;
}

export interface ProfileLevel {
  level: number;
  label: string;
  xp: number;
  current: number;
  next: number;
  progress: number;
}

export interface PublicProfile {
  id: string;
  username: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  accent: string | null;
  location: string | null;
  website: string | null;
  role: 'member' | 'admin';
  kisses: number;
  createdAt: string;
  threadCount: number;
  stats: ProfileStats;
  badges: ProfileBadge[];
  earnedCount: number;
  level: ProfileLevel;
  threads: ProfileThreadItem[];
  replies: ProfileReplyItem[];
  /** Live activity score used by the profile heat strip (0..100). */
  activity: Array<{ label: string; value: number }>;
}

export interface EditableProfile {
  id: string;
  email: string;
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  accent: string | null;
  location: string | null;
  website: string | null;
  createdAt: string;
  kisses: number;
}

const LEVELS: Array<{ at: number; label: string }> = [
  { at: 0, label: 'Newcomer' },
  { at: 60, label: 'Regular' },
  { at: 160, label: 'Insider' },
  { at: 340, label: 'Curator' },
  { at: 600, label: 'Connoisseur' },
  { at: 1000, label: 'Luminary' },
  { at: 1600, label: 'Icon' },
  { at: 2400, label: 'Velvet Royalty' },
  { at: 3600, label: 'Legend' },
  { at: 5200, label: 'Immortal' },
];

function computeLevel(xp: number): ProfileLevel {
  let idx = 0;
  for (let i = 0; i < LEVELS.length; i++) if (xp >= LEVELS[i]!.at) idx = i;
  const current = LEVELS[idx]!.at;
  const next = LEVELS[idx + 1]?.at ?? current;
  const span = Math.max(1, next - current);
  return {
    level: idx + 1,
    label: LEVELS[idx]!.label,
    xp,
    current,
    next,
    progress: idx === LEVELS.length - 1 ? 1 : Math.max(0, Math.min(1, (xp - current) / span)),
  };
}

function buildBadges(
  p: { bio: string | null; avatarUrl: string | null; bannerUrl: string | null; location: string | null; website: string | null; createdAt: string; kisses: number },
  s: ProfileStats,
  maxThreadReplies: number,
  maxThreadViews: number,
): ProfileBadge[] {
  const profileFields = [p.avatarUrl, p.bannerUrl, p.bio, p.location || p.website].filter(Boolean).length;
  const createdHour = new Date(p.createdAt).getUTCHours();
  const hour = Number.isFinite(createdHour) ? createdHour : 12;
  const defs: Array<ProfileBadge> = [
    { id: 'founder', label: 'Founding Member', description: 'One of the first 50 members of Velvet.', tier: 'gold', icon: 'crown', earned: s.memberNumber <= 50, progress: { current: Math.min(s.memberNumber, 50), target: 50 } },
    { id: 'profile-complete', label: 'Fully Dressed', description: 'Avatar, banner, bio and a link or location on the profile.', tier: 'violet', icon: 'sparkles', earned: profileFields >= 4, progress: { current: profileFields, target: 4 } },
    { id: 'first-words', label: 'First Words', description: 'Start your first thread in the forums.', tier: 'rose', icon: 'message', earned: s.threads >= 1, progress: { current: s.threads, target: 1 } },
    { id: 'storyteller', label: 'Storyteller', description: 'Publish 5 threads.', tier: 'rose', icon: 'pen', earned: s.threads >= 5, progress: { current: s.threads, target: 5 } },
    { id: 'prolific', label: 'Prolific', description: 'Publish 25 threads.', tier: 'gold', icon: 'library', earned: s.threads >= 25, progress: { current: s.threads, target: 25 } },
    { id: 'voice', label: 'Voice in the Room', description: 'Post 10 replies.', tier: 'ice', icon: 'chat', earned: s.replies >= 10, progress: { current: s.replies, target: 10 } },
    { id: 'conversationalist', label: 'Conversationalist', description: 'Post 100 replies.', tier: 'gold', icon: 'chats', earned: s.replies >= 100, progress: { current: s.replies, target: 100 } },
    { id: 'trendsetter', label: 'Trendsetter', description: 'Start a thread that gets 10 replies.', tier: 'amber', icon: 'flame', earned: maxThreadReplies >= 10, progress: { current: maxThreadReplies, target: 10 } },
    { id: 'spotlight', label: 'Spotlight', description: 'A thread of yours reaches 1,000 views.', tier: 'amber', icon: 'eye', earned: maxThreadViews >= 1000, progress: { current: maxThreadViews, target: 1000 } },
    { id: 'tastemaker', label: 'Tastemaker', description: 'Like 25 posts.', tier: 'violet', icon: 'heart', earned: s.likesGiven >= 25, progress: { current: s.likesGiven, target: 25 } },
    { id: 'curator', label: 'Curator', description: 'Like 250 posts.', tier: 'gold', icon: 'gem', earned: s.likesGiven >= 250, progress: { current: s.likesGiven, target: 250 } },
    { id: 'first-unlock', label: 'Keyholder', description: 'Unlock your first locked post with Kisses.', tier: 'rose', icon: 'key', earned: s.unlocks >= 1, progress: { current: s.unlocks, target: 1 } },
    { id: 'kisses-100', label: 'Kisses Collector', description: 'Hold 100 Velvet Kisses at once.', tier: 'amber', icon: 'kiss', earned: p.kisses >= 100, progress: { current: p.kisses, target: 100 } },
    { id: 'duelist', label: 'Duelist', description: 'Finish your first Jiggle Duel.', tier: 'ice', icon: 'swords', earned: s.arenaMatches >= 1, progress: { current: s.arenaMatches, target: 1 } },
    { id: 'champion', label: 'Arena Champion', description: 'Win 10 Jiggle Duels.', tier: 'gold', icon: 'trophy', earned: s.arenaWins >= 10, progress: { current: s.arenaWins, target: 10 } },
    { id: 'unbeaten', label: 'Unbeaten', description: 'Win 5 duels in a row.', tier: 'violet', icon: 'zap', earned: s.arenaStreak >= 5, progress: { current: s.arenaStreak, target: 5 } },
    { id: 'night-owl', label: 'Night Owl', description: 'Joined Velvet between midnight and 5 AM UTC.', tier: 'ice', icon: 'moon', earned: hour >= 0 && hour < 5 },
  ];
  return defs;
}

type UserProfileRow = {
  id: string; username: string | null; display_name: string; bio: string | null; avatar_url: string | null; banner_url: string | null;
  accent: string | null; location: string | null; website: string | null; role: string; kisses: number; profile_views: number; created_at: string;
};

type StatsRow = {
  threads: number; replies: number; likes_given: number; unlocks: number; replies_received: number; member_number: number;
  arena_matches: number; arena_wins: number; arena_losses: number; arena_draws: number; arena_best: number; arena_streak: number;
  max_thread_replies: number; max_thread_views: number;
};

export async function getPublicProfile(rawUsername: string, opts: { countView?: boolean } = {}): Promise<PublicProfile | null> {
  await ensureSchema();
  const username = normalizeUsername(rawUsername || '');
  if (!username || username.length > 32) return null;
  const user = await one<UserProfileRow>(
    `SELECT id, username, display_name, bio, avatar_url, banner_url, accent, location, website, role, kisses, profile_views, created_at
     FROM users WHERE lower(username) = $1 AND suspended = FALSE LIMIT 1`,
    [username],
  );
  if (!user) return null;

  const [statsRow, threads, replies] = await Promise.all([
    one<StatsRow>(
      `SELECT
         (SELECT COUNT(*)::int FROM threads t WHERE t.user_id = $1 AND t.status = 'published') AS threads,
         (SELECT COUNT(*)::int FROM thread_replies r WHERE r.user_id = $1 AND r.status = 'published') AS replies,
         (SELECT COUNT(*)::int FROM likes l WHERE l.user_id = $1) AS likes_given,
         (SELECT COUNT(*)::int FROM post_unlocks u WHERE u.user_id = $1) AS unlocks,
         (SELECT COALESCE(SUM(t.reply_count), 0)::int FROM threads t WHERE t.user_id = $1 AND t.status = 'published') AS replies_received,
         (SELECT COUNT(*)::int FROM users x WHERE x.created_at < $2) + 1 AS member_number,
         COALESCE(ap.matches, 0)::int AS arena_matches, COALESCE(ap.wins, 0)::int AS arena_wins,
         COALESCE(ap.losses, 0)::int AS arena_losses, COALESCE(ap.draws, 0)::int AS arena_draws,
         COALESCE(ap.best_score, 0)::int AS arena_best, COALESCE(ap.streak, 0)::int AS arena_streak,
         COALESCE((SELECT MAX(t.reply_count) FROM threads t WHERE t.user_id = $1 AND t.status = 'published'), 0)::int AS max_thread_replies,
         COALESCE((SELECT MAX(t.views) FROM threads t WHERE t.user_id = $1 AND t.status = 'published'), 0)::int AS max_thread_views
       FROM (SELECT 1) one LEFT JOIN arena_players ap ON ap.user_id = $1`,
      [user.id, user.created_at],
    ),
    many<{ id: string; title: string; reply_count: number; views: number; category: string; prefix: string | null; created_at: string; image_url: string | null }>(
      `SELECT id, title, reply_count, views, category, prefix, created_at::text AS created_at, image_url
       FROM threads WHERE user_id = $1 AND status = 'published' ORDER BY created_at DESC LIMIT 8`,
      [user.id],
    ),
    many<{ id: string; thread_id: string; thread_title: string | null; body: string; created_at: string }>(
      `SELECT r.id, r.thread_id, t.title AS thread_title, r.body, r.created_at::text AS created_at
       FROM thread_replies r LEFT JOIN threads t ON t.id = r.thread_id
       WHERE r.user_id = $1 AND r.status = 'published' ORDER BY r.created_at DESC LIMIT 8`,
      [user.id],
    ),
  ]);

  if (opts.countView) {
    await query(`UPDATE users SET profile_views = profile_views + 1 WHERE id = $1`, [user.id]).catch(() => {});
  }

  const s: ProfileStats = {
    threads: Number(statsRow?.threads ?? 0),
    replies: Number(statsRow?.replies ?? 0),
    repliesReceived: Number(statsRow?.replies_received ?? 0),
    likesGiven: Number(statsRow?.likes_given ?? 0),
    unlocks: Number(statsRow?.unlocks ?? 0),
    arenaMatches: Number(statsRow?.arena_matches ?? 0),
    arenaWins: Number(statsRow?.arena_wins ?? 0),
    arenaLosses: Number(statsRow?.arena_losses ?? 0),
    arenaDraws: Number(statsRow?.arena_draws ?? 0),
    arenaBest: Number(statsRow?.arena_best ?? 0),
    arenaStreak: Number(statsRow?.arena_streak ?? 0),
    views: Number(user.profile_views ?? 0),
    memberNumber: Number(statsRow?.member_number ?? 0),
  };
  const createdAt = new Date(user.created_at).toISOString();
  const kisses = Number(user.kisses ?? 0);
  const badges = buildBadges(
    { bio: user.bio, avatarUrl: user.avatar_url, bannerUrl: user.banner_url, location: user.location, website: user.website, createdAt, kisses },
    s,
    Number(statsRow?.max_thread_replies ?? 0),
    Number(statsRow?.max_thread_views ?? 0),
  );
  const earnedCount = badges.filter((b) => b.earned).length;
  const xp = s.threads * 25 + s.replies * 8 + s.likesGiven * 2 + s.unlocks * 10 + s.arenaMatches * 5 + s.arenaWins * 15
    + earnedCount * 12 + s.repliesReceived * 2;

  return {
    id: user.id,
    username: user.username || '',
    displayName: user.display_name || user.username || 'Member',
    bio: user.bio,
    avatarUrl: user.avatar_url,
    bannerUrl: user.banner_url,
    accent: user.accent,
    location: user.location,
    website: user.website,
    role: user.role === 'admin' ? 'admin' : 'member',
    kisses,
    createdAt,
    threadCount: s.threads,
    stats: s,
    badges,
    earnedCount,
    level: computeLevel(xp),
    threads: threads.map((t) => ({
      id: t.id, title: t.title, replyCount: Number(t.reply_count ?? 0), views: Number(t.views ?? 0),
      category: t.category || 'general', prefix: t.prefix, createdAt: new Date(t.created_at).toISOString(), imageUrl: t.image_url,
    })),
    replies: replies.map((r) => ({
      id: r.id, threadId: r.thread_id, threadTitle: r.thread_title || 'Thread', body: r.body,
      createdAt: new Date(r.created_at).toISOString(),
    })),
    activity: [
      { label: 'Threads', value: s.threads },
      { label: 'Replies', value: s.replies },
      { label: 'Likes', value: s.likesGiven },
      { label: 'Duels', value: s.arenaMatches },
      { label: 'Wins', value: s.arenaWins },
      { label: 'Badges', value: earnedCount },
    ],
  };
}

export async function getEditableProfile(userId: string): Promise<EditableProfile | null> {
  await ensureSchema();
  const row = await one<UserProfileRow & { email: string }>(
    `SELECT id, email, username, display_name, bio, avatar_url, banner_url, accent, location, website, role, kisses, profile_views, created_at
     FROM users WHERE id = $1`,
    [userId],
  );
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    username: row.username || '',
    bio: row.bio || '',
    avatarUrl: row.avatar_url,
    bannerUrl: row.banner_url,
    accent: row.accent,
    location: row.location,
    website: row.website,
    createdAt: new Date(row.created_at).toISOString(),
    kisses: Number(row.kisses ?? 0),
  };
}

export interface ProfilePatch {
  username?: unknown;
  displayName?: unknown;
  bio?: unknown;
  avatarUrl?: unknown;
  bannerUrl?: unknown;
  accent?: unknown;
  location?: unknown;
  website?: unknown;
}

export type ProfileUpdateResult = { ok: true; profile: PublicProfile } | { ok: false; status: number; error: string };

function mediaField(value: unknown): string | null | undefined {
  if (typeof value !== 'string') return undefined;
  const v = value.trim();
  if (!v) return null;
  if (v.length > 600) return undefined;
  if (!/^https?:\/\/[^\s]+$/i.test(v) && !/^\/api\/media\/[^\s]+$/i.test(v)) return undefined;
  return v;
}

export async function updateProfile(userId: string, patch: ProfilePatch): Promise<ProfileUpdateResult> {
  await ensureSchema();
  const existing = await one<{ id: string; username: string | null; display_name: string }>(`SELECT id, username, display_name FROM users WHERE id = $1`, [userId]);
  if (!existing) return { ok: false, status: 404, error: 'Account not found.' };

  const sets: string[] = [];
  const values: unknown[] = [];
  const add = (v: unknown) => { values.push(v); return `$${values.length}`; };
  let newDisplayName: string | null = null;

  if (patch.displayName !== undefined) {
    if (typeof patch.displayName !== 'string') return { ok: false, status: 400, error: 'Display name is not valid.' };
    const name = patch.displayName.trim().slice(0, 40);
    if (name.length < 2) return { ok: false, status: 400, error: 'Display name needs at least 2 characters.' };
    newDisplayName = name;
    sets.push(`display_name = ${add(name)}`);
  }
  if (patch.username !== undefined) {
    if (typeof patch.username !== 'string') return { ok: false, status: 400, error: 'Username is not valid.' };
    const username = normalizeUsername(patch.username);
    if (!isValidUsername(username)) return { ok: false, status: 400, error: 'Usernames use 3-20 letters, numbers or underscores.' };
    if (await usernameTaken(username, userId)) return { ok: false, status: 409, error: 'That username is already taken.' };
    sets.push(`username = ${add(username)}`);
  }
  if (patch.bio !== undefined) {
    if (typeof patch.bio !== 'string') return { ok: false, status: 400, error: 'Bio is not valid.' };
    const bio = patch.bio.trim().slice(0, 320);
    sets.push(`bio = ${add(bio || null)}`);
  }
  for (const key of ['avatarUrl', 'bannerUrl'] as const) {
    if (patch[key] === undefined) continue;
    const v = mediaField(patch[key]);
    if (v === undefined) return { ok: false, status: 400, error: key === 'avatarUrl' ? 'Avatar must be an uploaded image.' : 'Banner must be an uploaded image.' };
    sets.push(`${key === 'avatarUrl' ? 'avatar_url' : 'banner_url'} = ${add(v)}`);
  }
  if (patch.accent !== undefined) {
    if (typeof patch.accent !== 'string') return { ok: false, status: 400, error: 'Accent colour is not valid.' };
    const accent = patch.accent.trim();
    if (accent && !/^#[0-9a-fA-F]{6}$/.test(accent)) return { ok: false, status: 400, error: 'Accent must be a hex colour like #FF3D7F.' };
    sets.push(`accent = ${add(accent || null)}`);
  }
  if (patch.location !== undefined) {
    if (typeof patch.location !== 'string') return { ok: false, status: 400, error: 'Location is not valid.' };
    sets.push(`location = ${add(patch.location.trim().slice(0, 60) || null)}`);
  }
  if (patch.website !== undefined) {
    if (typeof patch.website !== 'string') return { ok: false, status: 400, error: 'Website is not valid.' };
    let site = patch.website.trim().slice(0, 120);
    if (site && !/^https?:\/\//i.test(site)) site = `https://${site}`;
    if (site && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(site)) return { ok: false, status: 400, error: 'Enter a valid website address.' };
    sets.push(`website = ${add(site || null)}`);
  }
  if (!sets.length) return { ok: false, status: 400, error: 'Nothing to update.' };

  const idParam = add(userId);
  let row: { username: string | null } | null = null;
  try {
    row = await one<{ username: string | null }>(
      `UPDATE users SET ${sets.join(', ')}, updated_at = NOW() WHERE id = ${idParam} RETURNING username`,
      values,
    );
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === '23505') return { ok: false, status: 409, error: 'That username is already taken.' };
    return { ok: false, status: 500, error: 'Could not save the profile. Try again.' };
  }
  if (!row) return { ok: false, status: 404, error: 'Account not found.' };
  if (newDisplayName) {
    // Keep the author name on existing posts in sync with the new display name.
    await Promise.all([
      query(`UPDATE threads SET author_name = $2 WHERE user_id = $1`, [userId, newDisplayName]).catch(() => {}),
      query(`UPDATE thread_replies SET author_name = $2 WHERE user_id = $1`, [userId, newDisplayName]).catch(() => {}),
      query(`UPDATE sessions SET display_name = $2 WHERE user_id = $1`, [userId, newDisplayName]).catch(() => {}),
    ]);
  }
  const profile = await getPublicProfile(row.username || '');
  if (!profile) return { ok: false, status: 500, error: 'Profile saved but could not be loaded.' };
  return { ok: true, profile };
}
