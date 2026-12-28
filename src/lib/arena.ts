import { randomBytes, randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';

import { ensureSchema, getSettings, query, tx } from '@/lib/db';
import {
  ARENA_BOTS,
  ARENA_DURATION_MS,
  ARENA_GAME_DUEL,
  ARENA_INTRO_MS,
  ARENA_LEADERBOARD_SETTING,
  ARENA_QUEUE_STALE_MS,
  ARENA_RECENT_MATCH_MS,
  ARENA_SEARCH_MS,
  ARENA_WEEKLY_REWARDS,
  arenaScoreCap,
  arenaWeekKey,
  arenaWeekStart,
  botScoreAt,
  type ArenaLeaderEntry,
  type ArenaLeaderboardData,
  type ArenaMatchView,
  type ArenaMode,
  type ArenaScoreInput,
  type ArenaSide,
  type ArenaWeeklyBoard,
  type ArenaWeeklyEntry,
  type ArenaWeeklyWinner,
} from '@/lib/arena-shared';

interface MatchRow {
  id: string;
  mode: ArenaMode;
  status: 'live' | 'finished';
  p1_user_id: string | null;
  p1_name: string;
  p1_token: string;
  p1_score: number;
  p2_user_id: string | null;
  p2_name: string;
  p2_token: string;
  p2_score: number;
  bot_rate: number;
  bot_seed: number;
  duration_ms: number;
  created_at: Date | string;
  starts_at: Date | string;
  ends_at: Date | string;
  winner: number | null;
}

interface QueueRow {
  user_id: string;
  display_name: string;
  joined_at: Date | string;
  last_seen: Date | string;
}

interface PlayerRow {
  user_id: string;
  display_name: string;
  username?: string | null;
  avatar_url?: string | null;
  wins: number;
  losses: number;
  draws: number;
  matches: number;
  best_score: number;
  streak: number;
}

export type QueueOutcome =
  | { state: 'searching'; waitedMs: number; online: number }
  | { state: 'matched'; match: ArenaMatchView }
  | { state: 'idle'; online: number };

const MM_LOCK = 'velvet_arena_queue';
const STALE_SQL = `($1 * INTERVAL '1 millisecond')`;

const toMs = (v: Date | string) => new Date(v).getTime();
const newToken = () => randomBytes(18).toString('hex');
const cleanName = (name: string | null | undefined, fallback: string) => (name || fallback).trim().slice(0, 40) || fallback;

/** Public profile bits shown next to a duelist's name (PFP + profile link). */
export interface MiniProfile {
  username: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
}

const profileLink = (username: string | null | undefined) => (username ? `/@${username}` : null);

async function loadProfiles(c: PoolClient, ids: Array<string | null | undefined>): Promise<Map<string, MiniProfile>> {
  const clean = Array.from(new Set(ids.filter((x): x is string => Boolean(x))));
  const map = new Map<string, MiniProfile>();
  if (!clean.length) return map;
  try {
    const res = await c.query<{ id: string; username: string | null; avatar_url: string | null }>(
      `SELECT id, username, avatar_url FROM users WHERE id = ANY($1::text[])`,
      [clean],
    );
    for (const r of res.rows) map.set(r.id, { username: r.username, avatarUrl: r.avatar_url, profileUrl: profileLink(r.username) });
  } catch { /* profile extras never block matchmaking */ }
  return map;
}

function matchView(row: MatchRow, myToken: string, profiles?: Map<string, MiniProfile>): ArenaMatchView | null {
  const side: ArenaSide | null = row.p1_token === myToken ? 1 : row.p2_token === myToken ? 2 : null;
  if (!side) return null;
  const now = Date.now();
  const startsAt = toMs(row.starts_at);
  const endsAt = toMs(row.ends_at);
  const durationMs = Number(row.duration_ms) || ARENA_DURATION_MS;
  const botScore = row.mode === 'bot'
    ? (row.status === 'finished' ? Number(row.p2_score) : botScoreAt(Number(row.bot_rate), Number(row.bot_seed), Math.min(now, endsAt) - startsAt))
    : Number(row.p2_score);
  const p1Score = Number(row.p1_score);
  const p1 = row.p1_user_id ? profiles?.get(row.p1_user_id) : undefined;
  const p2 = row.p2_user_id ? profiles?.get(row.p2_user_id) : undefined;
  const p1Bits = { username: p1?.username ?? null, avatarUrl: p1?.avatarUrl ?? null, profileUrl: p1?.profileUrl ?? null };
  const p2Bits = { username: p2?.username ?? null, avatarUrl: p2?.avatarUrl ?? null, profileUrl: p2?.profileUrl ?? null };
  const you = side === 1 ? { name: row.p1_name, score: p1Score, ...p1Bits } : { name: row.p2_name, score: botScore, ...p2Bits };
  const opp = side === 1
    ? { name: row.p2_name, score: botScore, isBot: row.mode === 'bot', ...p2Bits }
    : { name: row.p1_name, score: p1Score, isBot: false, ...p1Bits };
  const winner = row.winner === 0 || row.winner === 1 || row.winner === 2 ? row.winner : null;
  return {
    id: row.id,
    mode: row.mode,
    status: row.status,
    side,
    token: myToken,
    you,
    opp,
    botRate: row.mode === 'bot' ? Number(row.bot_rate) : undefined,
    botSeed: row.mode === 'bot' ? Number(row.bot_seed) : undefined,
    startsAt,
    endsAt,
    serverNow: now,
    durationMs,
    winner,
  };
}

async function queueCount(c: PoolClient, excludeId?: string): Promise<number> {
  const res = excludeId
    ? await c.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM arena_queue WHERE last_seen > NOW() - ${STALE_SQL} AND user_id <> $2`,
      [ARENA_QUEUE_STALE_MS, excludeId],
    )
    : await c.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM arena_queue WHERE last_seen > NOW() - ${STALE_SQL}`,
      [ARENA_QUEUE_STALE_MS],
    );
  return Number(res.rows[0]?.n ?? 0);
}

async function createMatchRow(
  c: PoolClient,
  input: {
    mode: ArenaMode;
    p1: { userId: string | null; name: string };
    p2: { userId: string | null; name: string };
    botRate?: number;
    botSeed?: number;
  },
): Promise<MatchRow> {
  const now = Date.now();
  const startsAt = new Date(now + ARENA_INTRO_MS);
  const endsAt = new Date(startsAt.getTime() + ARENA_DURATION_MS);
  const res = await c.query<MatchRow>(
    `INSERT INTO arena_matches
       (id, mode, status, p1_user_id, p1_name, p1_token, p2_user_id, p2_name, p2_token,
        bot_rate, bot_seed, duration_ms, created_at, starts_at, ends_at)
     VALUES ($1,$2,'live',$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),$12,$13)
     RETURNING *`,
    [
      randomBytes(12).toString('hex'),
      input.mode,
      input.p1.userId,
      cleanName(input.p1.name, 'Player'),
      newToken(),
      input.p2.userId,
      cleanName(input.p2.name, 'Opponent'),
      newToken(),
      input.botRate ?? 0,
      input.botSeed ?? 1,
      ARENA_DURATION_MS,
      startsAt.toISOString(),
      endsAt.toISOString(),
    ],
  );
  return res.rows[0];
}

async function createBotRow(c: PoolClient, userId: string | null, displayName: string): Promise<MatchRow> {
  const bot = ARENA_BOTS[randomInt(0, ARENA_BOTS.length)];
  const rate = Math.round((4.5 + Math.random() * 1.15) * 100) / 100;
  const seed = randomInt(1, 2_000_000_000);
  return createMatchRow(c, {
    mode: 'bot',
    p1: { userId, name: displayName },
    p2: { userId: null, name: bot.name },
    botRate: rate,
    botSeed: seed,
  });
}

async function recordResult(
  c: PoolClient,
  userId: string | null,
  name: string,
  score: number,
  won: boolean,
  draw: boolean,
): Promise<void> {
  if (!userId) return;
  const wins = won ? 1 : 0;
  const losses = won || draw ? 0 : 1;
  const draws = draw ? 1 : 0;
  await c.query(
    `INSERT INTO arena_players (user_id, display_name, wins, losses, draws, matches, best_score, streak, updated_at)
     VALUES ($1, $2, $3, $4, $5, 1, $6, $7, NOW())
     ON CONFLICT (user_id) DO UPDATE SET
       display_name = EXCLUDED.display_name,
       wins = arena_players.wins + EXCLUDED.wins,
       losses = arena_players.losses + EXCLUDED.losses,
       draws = arena_players.draws + EXCLUDED.draws,
       matches = arena_players.matches + 1,
       best_score = GREATEST(arena_players.best_score, EXCLUDED.best_score),
       streak = CASE WHEN EXCLUDED.wins = 1 THEN arena_players.streak + 1 ELSE 0 END,
       updated_at = NOW()`,
    [userId, cleanName(name, 'Player'), wins, losses, draws, Math.max(0, Math.round(score)), won ? 1 : 0],
  );
}

/* ------------------------------------------------------------------------- *
 * Shared arena score ledger + weekly leaderboard
 *
 * Every finished game writes its score through arenaRecordScoreTx(). Jiggle
 * Duel adds 'jiggle-duel' rows; future games add rows with their own game id,
 * and the weekly board simply sums every game by player.
 * ------------------------------------------------------------------------- */

/** Insert one score row inside an open transaction (no-op for zero scores). */
export async function arenaRecordScoreTx(c: PoolClient, input: ArenaScoreInput): Promise<boolean> {
  const userId = String(input.userId || '').trim();
  const game = String(input.game || '').trim().slice(0, 40);
  const sourceId = String(input.sourceId || '').trim().slice(0, 120);
  const score = Math.max(0, Math.round(Number(input.score) || 0));
  if (!userId || !game || !sourceId || score <= 0) return false;
  const playedAt = input.playedAt != null ? new Date(input.playedAt) : new Date();
  const when = Number.isFinite(playedAt.getTime()) ? playedAt : new Date();
  const week = arenaWeekKey(when);
  const res = await c.query(
    `INSERT INTO arena_score_events (user_id, game, source_id, score, played_at, week_start)
     VALUES ($1, $2, $3, $4, $5, $6::date)
     ON CONFLICT (game, source_id, user_id) DO NOTHING
     RETURNING id`,
    [userId, game, sourceId, score, when.toISOString(), week],
  );
  return Boolean(res.rows[0]);
}

/** Record a finished game score for any arena game. Opens its own transaction. */
export async function arenaRecordScore(input: ArenaScoreInput): Promise<boolean> {
  await ensureSchema();
  return tx((c) => arenaRecordScoreTx(c, input));
}

/** Settle the closed week that starts on `weekStart` (YYYY-MM-DD). Idempotent. Returns rows paid. */
async function settleWeek(weekStartKey: string): Promise<number> {
  return tx(async (c) => {
    await c.query(`SELECT pg_advisory_xact_lock(hashtext('velvet_arena_payout'))`);
    const already = await c.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM arena_weekly_payouts WHERE week_start = $1::date`, [weekStartKey]);
    if (Number(already.rows[0]?.n ?? 0) > 0) return 0;
    const top = await c.query<{ user_id: string; score: number }>(
      `SELECT user_id, SUM(score)::int AS score
       FROM arena_score_events
       WHERE week_start = $1::date
       GROUP BY user_id
       HAVING SUM(score) > 0
       ORDER BY SUM(score) DESC, MAX(score) DESC, MIN(played_at) ASC, user_id ASC
       LIMIT 3`,
      [weekStartKey],
    );
    let paid = 0;
    for (let i = 0; i < top.rows.length; i++) {
      const row = top.rows[i]!;
      const rank = i + 1;
      const reward = Number(ARENA_WEEKLY_REWARDS[i] ?? 0);
      if (reward <= 0) continue;
      const inserted = await c.query(
        `INSERT INTO arena_weekly_payouts (week_start, user_id, rank, score, kisses)
         VALUES ($1::date, $2, $3, $4, $5)
         ON CONFLICT DO NOTHING RETURNING user_id`,
        [weekStartKey, row.user_id, rank, Number(row.score) || 0, reward],
      );
      if (!inserted.rows[0]) continue;
      const credited = await c.query<{ id: string }>(
        `UPDATE users SET kisses = kisses + $2, updated_at = NOW() WHERE id = $1 RETURNING id`,
        [row.user_id, reward],
      );
      if (!credited.rows[0]) continue;
      await c.query(
        `INSERT INTO kiss_ledger (user_id, delta, reason) VALUES ($1, $2, $3)`,
        [row.user_id, reward, `Arena weekly #${rank} reward · week of ${weekStartKey}`],
      );
      paid++;
    }
    return paid;
  });
}

/**
 * Pay every closed week that has scores and no payout yet. Runs lazily on
 * arena/leaderboard reads and from the scheduler tick, so the Monday payout
 * happens even when the first visitor arrives days later. Safe to call often.
 */
export async function settleClosedArenaWeeks(): Promise<Array<{ weekStart: string; paid: number }>> {
  await ensureSchema();
  const currentWeek = arenaWeekKey(new Date());
  const weeks = await query<{ week_start: string }>(
    `SELECT DISTINCT e.week_start::text AS week_start
     FROM arena_score_events e
     WHERE e.week_start < $1::date
       AND NOT EXISTS (SELECT 1 FROM arena_weekly_payouts p WHERE p.week_start = e.week_start)
     ORDER BY 1 ASC
     LIMIT 26`,
    [currentWeek],
  );
  const out: Array<{ weekStart: string; paid: number }> = [];
  for (const row of weeks.rows) {
    const paid = await settleWeek(row.week_start);
    if (paid > 0) out.push({ weekStart: row.week_start, paid });
  }
  return out;
}

async function finalizeLocked(c: PoolClient, row: MatchRow): Promise<MatchRow> {
  const startsAt = toMs(row.starts_at);
  const endsAt = toMs(row.ends_at);
  const roundMs = endsAt - startsAt;
  const p1Score = Math.max(0, Math.min(Number(row.p1_score), arenaScoreCap(roundMs)));
  const botFinal = row.mode === 'bot' ? botScoreAt(Number(row.bot_rate), Number(row.bot_seed), roundMs) : Number(row.p2_score);
  const p2Score = Math.max(0, Math.min(botFinal, arenaScoreCap(roundMs)));
  const winner = p1Score > p2Score ? 1 : p2Score > p1Score ? 2 : 0;
  const upd = await c.query<MatchRow>(
    `UPDATE arena_matches SET status = 'finished', p1_score = $2, p2_score = $3, winner = $4, finished_at = NOW()
     WHERE id = $1 RETURNING *`,
    [row.id, p1Score, p2Score, winner],
  );
  const out = upd.rows[0];
  await recordResult(c, row.p1_user_id, row.p1_name, p1Score, winner === 1, winner === 0);
  if (row.mode === 'pvp') await recordResult(c, row.p2_user_id, row.p2_name, p2Score, winner === 2, winner === 0);
  // Every signed-in player's score goes into the shared weekly ledger, keyed by
  // the match end time so a round always belongs to the week it finished in.
  const playedAt = new Date(endsAt);
  if (row.p1_user_id) await arenaRecordScoreTx(c, { game: ARENA_GAME_DUEL, sourceId: row.id, userId: row.p1_user_id, score: p1Score, playedAt });
  if (row.mode === 'pvp' && row.p2_user_id) await arenaRecordScoreTx(c, { game: ARENA_GAME_DUEL, sourceId: row.id, userId: row.p2_user_id, score: p2Score, playedAt });
  return out;
}

async function loadMatchLocked(c: PoolClient, id: string, token: string): Promise<MatchRow | null> {
  const res = await c.query<MatchRow>(`SELECT * FROM arena_matches WHERE id = $1 FOR UPDATE`, [id]);
  const row = res.rows[0];
  if (!row) return null;
  if (row.p1_token !== token && row.p2_token !== token) return null;
  if (row.status === 'live' && Date.now() >= toMs(row.ends_at)) return finalizeLocked(c, row);
  return row;
}

async function tryPairLocked(c: PoolClient, me: QueueRow): Promise<MatchRow | null> {
  const cand = await c.query<QueueRow>(
    `SELECT * FROM arena_queue WHERE user_id <> $1 ORDER BY joined_at ASC LIMIT 1 FOR UPDATE`,
    [me.user_id],
  );
  const opp = cand.rows[0];
  if (!opp) return null;
  await c.query(`DELETE FROM arena_queue WHERE user_id = ANY($1::text[])`, [[me.user_id, opp.user_id]]);
  const row = await createMatchRow(c, {
    mode: 'pvp',
    p1: { userId: me.user_id, name: me.display_name },
    p2: { userId: opp.user_id, name: opp.display_name },
  });
  return row;
}

/** Join the live queue. Finds a waiting signed-in opponent immediately if one exists. */
export async function arenaJoinQueue(user: { id: string; displayName: string }): Promise<QueueOutcome> {
  await ensureSchema();
  const name = cleanName(user.displayName, 'Player');
  return tx(async (c) => {
    await c.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [MM_LOCK]);
    await c.query(`DELETE FROM arena_queue WHERE last_seen < NOW() - ${STALE_SQL}`, [ARENA_QUEUE_STALE_MS]);
    const upsert = await c.query<QueueRow>(
      `INSERT INTO arena_queue (user_id, display_name, joined_at, last_seen)
       VALUES ($1, $2, NOW(), NOW())
       ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, last_seen = NOW()
       RETURNING *`,
      [user.id, name],
    );
    const me = upsert.rows[0];
    const paired = await tryPairLocked(c, me);
    if (paired) {
      await c.query(`DELETE FROM arena_queue WHERE user_id = $1`, [user.id]);
      const profiles = await loadProfiles(c, [paired.p1_user_id, paired.p2_user_id]);
      return { state: 'matched', match: matchView(paired, paired.p1_token, profiles)! };
    }
    return { state: 'searching', waitedMs: 0, online: await queueCount(c, user.id) };
  });
}

/** Heartbeat + matchmaking poll. Falls back to an AI rival after the search window. */
export async function arenaQueueStatus(user: { id: string; displayName: string }): Promise<QueueOutcome> {
  await ensureSchema();
  const name = cleanName(user.displayName, 'Player');
  return tx(async (c) => {
    await c.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [MM_LOCK]);
    await c.query(`DELETE FROM arena_queue WHERE last_seen < NOW() - ${STALE_SQL}`, [ARENA_QUEUE_STALE_MS]);
    await c.query(`UPDATE arena_queue SET last_seen = NOW(), display_name = $2 WHERE user_id = $1`, [user.id, name]);
    const mine = await c.query<QueueRow>(`SELECT * FROM arena_queue WHERE user_id = $1 FOR UPDATE`, [user.id]);
    const me = mine.rows[0];
    if (me) {
      const paired = await tryPairLocked(c, me);
      if (paired) {
        await c.query(`DELETE FROM arena_queue WHERE user_id = $1`, [user.id]);
        const token = paired.p1_user_id === user.id ? paired.p1_token : paired.p2_token;
        const profiles = await loadProfiles(c, [paired.p1_user_id, paired.p2_user_id]);
        return { state: 'matched', match: matchView(paired, token, profiles)! };
      }
      const waited = Date.now() - toMs(me.joined_at);
      if (waited >= ARENA_SEARCH_MS) {
        await c.query(`DELETE FROM arena_queue WHERE user_id = $1`, [user.id]);
        const row = await createBotRow(c, user.id, name);
        const profiles = await loadProfiles(c, [user.id]);
        return { state: 'matched', match: matchView(row, row.p1_token, profiles)! };
      }
      return { state: 'searching', waitedMs: waited, online: await queueCount(c, user.id) };
    }
    // Not in the queue: an opponent may have paired with us a moment ago.
    const recent = await c.query<MatchRow>(
      `SELECT * FROM arena_matches
       WHERE mode = 'pvp' AND status = 'live'
         AND (p1_user_id = $1 OR p2_user_id = $1)
         AND created_at > NOW() - ($2 * INTERVAL '1 millisecond')
       ORDER BY created_at DESC LIMIT 1`,
      [user.id, ARENA_RECENT_MATCH_MS],
    );
    if (recent.rows[0]) {
      const row = recent.rows[0];
      const token = row.p1_user_id === user.id ? row.p1_token : row.p2_token;
      const profiles = await loadProfiles(c, [row.p1_user_id, row.p2_user_id]);
      return { state: 'matched', match: matchView(row, token, profiles)! };
    }
    return { state: 'idle', online: await queueCount(c) };
  });
}

export async function arenaLeaveQueue(userId: string): Promise<void> {
  await ensureSchema();
  await query(`DELETE FROM arena_queue WHERE user_id = $1`, [userId]);
}

export async function arenaStartBot(
  user: { id: string; displayName: string } | null,
  guestName?: string,
): Promise<{ match: ArenaMatchView }> {
  await ensureSchema();
  const displayName = user ? cleanName(user.displayName, 'Player') : cleanName(guestName, 'Guest');
  return tx(async (c) => {
    await c.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [MM_LOCK]);
    if (user) await c.query(`DELETE FROM arena_queue WHERE user_id = $1`, [user.id]);
    const row = await createBotRow(c, user?.id ?? null, displayName);
    const profiles = await loadProfiles(c, [user?.id ?? null]);
    return { match: matchView(row, row.p1_token, profiles)! };
  });
}

export async function arenaGetMatch(id: string, token: string): Promise<ArenaMatchView | null> {
  if (!/^[a-f0-9]{24}$/.test(id) || !/^[a-f0-9]{36}$/.test(token)) return null;
  await ensureSchema();
  return tx(async (c) => {
    const row = await loadMatchLocked(c, id, token);
    if (!row) return null;
    const profiles = await loadProfiles(c, [row.p1_user_id, row.p2_user_id]);
    return matchView(row, token, profiles);
  });
}

export async function arenaSubmitScore(id: string, token: string, rawScore: unknown): Promise<ArenaMatchView | null> {
  if (!/^[a-f0-9]{24}$/.test(id) || !/^[a-f0-9]{36}$/.test(token)) return null;
  await ensureSchema();
  return tx(async (c) => {
    let row = await c.query<MatchRow>(`SELECT * FROM arena_matches WHERE id = $1 FOR UPDATE`, [id]).then((r) => r.rows[0]);
    if (!row) return null;
    if (row.p1_token !== token && row.p2_token !== token) return null;
    const now = Date.now();
    const startsAt = toMs(row.starts_at);
    const endsAt = toMs(row.ends_at);
    if (row.status === 'live' && now >= endsAt) {
      row = await finalizeLocked(c, row);
    } else if (row.status === 'live' && now >= startsAt) {
      const requested = Number(rawScore);
      if (Number.isFinite(requested)) {
        const score = Math.max(0, Math.min(Math.round(requested), arenaScoreCap(now - startsAt)));
        const col = token === row.p1_token ? 'p1_score' : 'p2_score';
        const upd = await c.query<MatchRow>(
          `UPDATE arena_matches SET ${col} = GREATEST(${col}, $2) WHERE id = $1 RETURNING *`,
          [id, score],
        );
        row = upd.rows[0];
      }
    }
    const profiles = await loadProfiles(c, [row.p1_user_id, row.p2_user_id]);
    return matchView(row, token, profiles);
  });
}

function toEntry(row: PlayerRow): ArenaLeaderEntry {
  const username = row.username ?? null;
  return {
    userId: row.user_id,
    displayName: cleanName(row.display_name, 'Player'),
    username,
    avatarUrl: row.avatar_url ?? null,
    profileUrl: profileLink(username),
    wins: Number(row.wins) || 0,
    losses: Number(row.losses) || 0,
    draws: Number(row.draws) || 0,
    matches: Number(row.matches) || 0,
    bestScore: Number(row.best_score) || 0,
    streak: Number(row.streak) || 0,
  };
}

async function loadWeeklyBoard(viewerId?: string): Promise<ArenaWeeklyBoard> {
  const start = arenaWeekStart(new Date());
  const weekKey = start.toISOString().slice(0, 10);
  const weekEndsAt = new Date(start.getTime() + 7 * 24 * 3600 * 1000).getTime();
  const cap = 10;
  const [topRes, meRes, lastWeekKeyRes] = await Promise.all([
    query<{ user_id: string; display_name: string; username: string | null; avatar_url: string | null; score: number; matches: number }>(
      `SELECT s.user_id,
              COALESCE(NULLIF(MAX(ap.display_name), ''), NULLIF(MAX(u.display_name), ''), 'Player') AS display_name,
              MAX(u.username) AS username,
              MAX(u.avatar_url) AS avatar_url,
              SUM(s.score)::int AS score,
              COUNT(*)::int AS matches
       FROM arena_score_events s
       LEFT JOIN arena_players ap ON ap.user_id = s.user_id
       LEFT JOIN users u ON u.id = s.user_id
       WHERE s.week_start = $1::date
       GROUP BY s.user_id
       HAVING SUM(s.score) > 0
       ORDER BY SUM(s.score) DESC, MAX(s.score) DESC, MIN(s.played_at) ASC, s.user_id ASC
       LIMIT $2`,
      [weekKey, cap],
    ),
    viewerId
      ? query<{ rank: number; user_id: string; display_name: string; score: number; matches: number }>(
        `WITH totals AS (
           SELECT s.user_id,
                  COALESCE(NULLIF(MAX(ap.display_name), ''), NULLIF(MAX(u.display_name), ''), 'Player') AS display_name,
                  SUM(s.score)::int AS score,
                  COUNT(*)::int AS matches,
                  MAX(s.score)::int AS best,
                  MIN(s.played_at) AS first_played
           FROM arena_score_events s
           LEFT JOIN arena_players ap ON ap.user_id = s.user_id
           LEFT JOIN users u ON u.id = s.user_id
           WHERE s.week_start = $1::date
           GROUP BY s.user_id
           HAVING SUM(s.score) > 0
         ), ranked AS (
           SELECT ROW_NUMBER() OVER (ORDER BY score DESC, best DESC, first_played ASC, user_id ASC)::int AS rank,
                  user_id, display_name, score, matches
           FROM totals
         )
         SELECT rank, user_id, display_name, score, matches FROM ranked WHERE user_id = $2 LIMIT 1`,
        [weekKey, viewerId],
      )
      : Promise.resolve({ rows: [] as Array<{ rank: number; user_id: string; display_name: string; score: number; matches: number }> }),
    query<{ week_start: string }>(
      `SELECT week_start::text AS week_start FROM arena_weekly_payouts
       WHERE week_start < $1::date ORDER BY week_start DESC LIMIT 1`,
      [weekKey],
    ),
  ]);

  const top: ArenaWeeklyEntry[] = topRes.rows.map((r, i) => ({
    rank: i + 1,
    userId: r.user_id,
    displayName: cleanName(r.display_name, 'Player'),
    username: r.username ?? null,
    avatarUrl: r.avatar_url ?? null,
    profileUrl: profileLink(r.username),
    score: Number(r.score) || 0,
    matches: Number(r.matches) || 0,
    isMe: Boolean(viewerId && r.user_id === viewerId),
  }));
  const meRow = meRes.rows[0];
  const me: ArenaWeeklyEntry | null = meRow
    ? {
      rank: Number(meRow.rank) || 0,
      userId: meRow.user_id,
      displayName: cleanName(meRow.display_name, 'Player'),
      score: Number(meRow.score) || 0,
      matches: Number(meRow.matches) || 0,
      isMe: true,
    }
    : null;

  let lastWeek: ArenaWeeklyBoard['lastWeek'] = null;
  const lastKey = lastWeekKeyRes.rows[0]?.week_start;
  if (lastKey) {
    const winnersRes = await query<{ rank: number; user_id: string; display_name: string; score: number; kisses: number }>(
      `SELECT p.rank, p.user_id, COALESCE(NULLIF(ap.display_name, ''), NULLIF(u.display_name, ''), 'Player') AS display_name, p.score, p.kisses
       FROM arena_weekly_payouts p
       LEFT JOIN arena_players ap ON ap.user_id = p.user_id
       LEFT JOIN users u ON u.id = p.user_id
       WHERE p.week_start = $1::date
       ORDER BY p.rank ASC`,
      [lastKey],
    );
    const winners: ArenaWeeklyWinner[] = winnersRes.rows.map((r) => ({
      rank: Number(r.rank) || 0,
      userId: r.user_id,
      displayName: cleanName(r.display_name, 'Player'),
      score: Number(r.score) || 0,
      kisses: Number(r.kisses) || 0,
    }));
    if (winners.length) lastWeek = { weekStart: lastKey, winners };
  }

  return {
    weekStart: weekKey,
    weekEndsAt,
    nextPayoutAt: weekEndsAt,
    rewards: [...ARENA_WEEKLY_REWARDS],
    top,
    me,
    lastWeek,
  };
}

export async function arenaLeaderboard(limit = 10, viewerId?: string): Promise<ArenaLeaderboardData> {
  await ensureSchema();
  await settleClosedArenaWeeks();
  const cap = Math.max(1, Math.min(25, Math.floor(limit)));
  const settings = await getSettings();
  const enabled = settings[ARENA_LEADERBOARD_SETTING] !== '0';
  const onlineRes = await query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM arena_queue WHERE last_seen > NOW() - ($1 * INTERVAL '1 millisecond')`,
    [ARENA_QUEUE_STALE_MS],
  );
  const online = Number(onlineRes.rows[0]?.n ?? 0);

  if (!enabled) {
    const start = arenaWeekStart(new Date());
    const weekKey = start.toISOString().slice(0, 10);
    const weekEndsAt = new Date(start.getTime() + 7 * 24 * 3600 * 1000).getTime();
    return {
      enabled: false,
      top: [],
      me: null,
      online,
      weekly: { weekStart: weekKey, weekEndsAt, nextPayoutAt: weekEndsAt, rewards: [...ARENA_WEEKLY_REWARDS], top: [], me: null, lastWeek: null },
    };
  }

  const [rows, weekly, me] = await Promise.all([
    query<PlayerRow>(
      `SELECT ap.*, u.username, u.avatar_url FROM arena_players ap LEFT JOIN users u ON u.id = ap.user_id
       WHERE ap.wins > 0 OR ap.matches > 0
       ORDER BY ap.wins DESC, ap.best_score DESC, ap.matches ASC, ap.updated_at ASC
       LIMIT $1`,
      [cap],
    ),
    loadWeeklyBoard(viewerId),
    viewerId ? arenaUserStats(viewerId) : Promise.resolve(null),
  ]);
  return { enabled: true, top: rows.rows.map(toEntry), me, online, weekly };
}

export async function arenaUserStats(userId: string): Promise<ArenaLeaderEntry | null> {
  await ensureSchema();
  const res = await query<PlayerRow>(
    `SELECT ap.*, u.username, u.avatar_url FROM arena_players ap LEFT JOIN users u ON u.id = ap.user_id WHERE ap.user_id = $1`,
    [userId],
  );
  return res.rows[0] ? toEntry(res.rows[0]) : null;
}
