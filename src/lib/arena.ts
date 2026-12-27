import { randomBytes, randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';

import { ensureSchema, query, tx } from '@/lib/db';
import {
  ARENA_BOTS,
  ARENA_DURATION_MS,
  ARENA_INTRO_MS,
  ARENA_QUEUE_STALE_MS,
  ARENA_RECENT_MATCH_MS,
  ARENA_SEARCH_MS,
  arenaScoreCap,
  botScoreAt,
  type ArenaLeaderEntry,
  type ArenaMatchView,
  type ArenaMode,
  type ArenaSide,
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

function matchView(row: MatchRow, myToken: string): ArenaMatchView | null {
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
  const you = side === 1 ? { name: row.p1_name, score: p1Score } : { name: row.p2_name, score: botScore };
  const opp = side === 1
    ? { name: row.p2_name, score: botScore, isBot: row.mode === 'bot' }
    : { name: row.p1_name, score: p1Score, isBot: false };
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
      return { state: 'matched', match: matchView(paired, paired.p1_token)! };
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
        return { state: 'matched', match: matchView(paired, token)! };
      }
      const waited = Date.now() - toMs(me.joined_at);
      if (waited >= ARENA_SEARCH_MS) {
        await c.query(`DELETE FROM arena_queue WHERE user_id = $1`, [user.id]);
        const row = await createBotRow(c, user.id, name);
        return { state: 'matched', match: matchView(row, row.p1_token)! };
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
      return { state: 'matched', match: matchView(row, token)! };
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
    return { match: matchView(row, row.p1_token)! };
  });
}

export async function arenaGetMatch(id: string, token: string): Promise<ArenaMatchView | null> {
  if (!/^[a-f0-9]{24}$/.test(id) || !/^[a-f0-9]{36}$/.test(token)) return null;
  await ensureSchema();
  return tx(async (c) => {
    const row = await loadMatchLocked(c, id, token);
    return row ? matchView(row, token) : null;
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
    return matchView(row, token);
  });
}

function toEntry(row: PlayerRow): ArenaLeaderEntry {
  return {
    userId: row.user_id,
    displayName: cleanName(row.display_name, 'Player'),
    wins: Number(row.wins) || 0,
    losses: Number(row.losses) || 0,
    draws: Number(row.draws) || 0,
    matches: Number(row.matches) || 0,
    bestScore: Number(row.best_score) || 0,
    streak: Number(row.streak) || 0,
  };
}

export async function arenaLeaderboard(limit = 10): Promise<{ top: ArenaLeaderEntry[]; online: number }> {
  await ensureSchema();
  const cap = Math.max(1, Math.min(25, Math.floor(limit)));
  const [rows, onlineRes] = await Promise.all([
    query<PlayerRow>(
      `SELECT * FROM arena_players
       WHERE wins > 0 OR matches > 0
       ORDER BY wins DESC, best_score DESC, matches ASC, updated_at ASC
       LIMIT $1`,
      [cap],
    ),
    query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM arena_queue WHERE last_seen > NOW() - ($1 * INTERVAL '1 millisecond')`,
      [ARENA_QUEUE_STALE_MS],
    ),
  ]);
  return { top: rows.rows.map(toEntry), online: Number(onlineRes.rows[0]?.n ?? 0) };
}

export async function arenaUserStats(userId: string): Promise<ArenaLeaderEntry | null> {
  await ensureSchema();
  const res = await query<PlayerRow>(`SELECT * FROM arena_players WHERE user_id = $1`, [userId]);
  return res.rows[0] ? toEntry(res.rows[0]) : null;
}
