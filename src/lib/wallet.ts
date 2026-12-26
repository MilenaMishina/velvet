import { ensureSchema, many, one, tx } from '@/lib/db';

/**
 * Velvet Kisses — the in-app currency.
 *
 * Members hold a balance on their `users` row. Locked posts carry a price in
 * Kisses; unlocking a post charges the member once and stores the unlock in
 * `post_unlocks` forever. Every balance change is recorded in `kiss_ledger`.
 */

export const KISSES_NAME = 'Kisses';

export type UnlockResult =
  | { ok: true; balance: number; price: number }
  | { ok: false; status: number; error: string; balance?: number };

export type GrantResult =
  | { ok: true; kisses: number }
  | { ok: false; status: number; error: string };

export async function getBalance(userId: string): Promise<number> {
  await ensureSchema();
  const row = await one<{ kisses: number }>(`SELECT kisses FROM users WHERE id = $1`, [userId]);
  return Number(row?.kisses ?? 0);
}

export async function hasUnlocked(userId: string, postId: string): Promise<boolean> {
  await ensureSchema();
  const row = await one<{ post_id: string }>(`SELECT post_id FROM post_unlocks WHERE user_id = $1 AND post_id = $2`, [userId, postId]);
  return Boolean(row);
}

export async function unlockedPostIds(userId: string): Promise<Set<string>> {
  await ensureSchema();
  const rows = await many<{ post_id: string }>(`SELECT post_id FROM post_unlocks WHERE user_id = $1`, [userId]);
  return new Set(rows.map((r) => r.post_id));
}

export async function unlockPost(userId: string, postId: string): Promise<UnlockResult> {
  await ensureSchema();
  return tx(async (c) => {
    const postRes = await c.query<{ id: string; locked: boolean; price: number }>(
      `SELECT id, locked, price FROM posts WHERE id = $1 FOR UPDATE`, [postId],
    );
    const post = postRes.rows[0];
    if (!post) return { ok: false, status: 404, error: 'That post no longer exists.' };
    if (!post.locked) return { ok: false, status: 400, error: 'This post is not locked.' };
    const price = Math.max(1, Number(post.price) || 0);

    const already = await c.query(`SELECT 1 FROM post_unlocks WHERE post_id = $1 AND user_id = $2`, [postId, userId]);
    if (already.rows.length) {
      const b = await c.query<{ kisses: number }>(`SELECT kisses FROM users WHERE id = $1`, [userId]);
      return { ok: true, balance: Number(b.rows[0]?.kisses ?? 0), price };
    }

    const userRes = await c.query<{ kisses: number }>(`SELECT kisses FROM users WHERE id = $1 FOR UPDATE`, [userId]);
    if (!userRes.rows[0]) return { ok: false, status: 401, error: 'Sign in to unlock this post.' };
    const balance = Number(userRes.rows[0].kisses ?? 0);
    if (balance < price) {
      return {
        ok: false, status: 402, balance, price,
        error: `You need ${price - balance} more ${KISSES_NAME} to unlock this post.`,
      };
    }

    const nextBalance = balance - price;
    await c.query(`UPDATE users SET kisses = $1, updated_at = NOW() WHERE id = $2`, [nextBalance, userId]);
    await c.query(`INSERT INTO post_unlocks (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [postId, userId]);
    await c.query(
      `INSERT INTO kiss_ledger (user_id, delta, reason, post_id) VALUES ($1, $2, $3, $4)`,
      [userId, -price, 'Unlocked a locked post', postId],
    );
    return { ok: true, balance: nextBalance, price };
  });
}

export async function grantKisses(userId: string, delta: number, reason = 'Admin adjustment'): Promise<GrantResult> {
  await ensureSchema();
  const change = Math.round(delta);
  if (!Number.isFinite(change) || change === 0) {
    return { ok: false, status: 400, error: 'Enter a non-zero amount.' };
  }
  return tx(async (c) => {
    const userRes = await c.query<{ kisses: number }>(`SELECT kisses FROM users WHERE id = $1 FOR UPDATE`, [userId]);
    if (!userRes.rows[0]) return { ok: false, status: 404, error: 'User not found.' };
    const current = Number(userRes.rows[0].kisses ?? 0);
    const next = Math.max(0, current + change);
    if (next === current) return { ok: false, status: 400, error: 'That would take the balance below zero.' };
    await c.query(`UPDATE users SET kisses = $1, updated_at = NOW() WHERE id = $2`, [next, userId]);
    await c.query(
      `INSERT INTO kiss_ledger (user_id, delta, reason) VALUES ($1, $2, $3)`,
      [userId, next - current, reason],
    );
    return { ok: true, kisses: next };
  });
}

export interface LedgerRow {
  id: number;
  delta: number;
  reason: string;
  postId: string | null;
  postTitle: string | null;
  createdAt: string;
}

export async function ledgerForUser(userId: string, limit = 40): Promise<LedgerRow[]> {
  await ensureSchema();
  const rows = await many<{ id: number; delta: number; reason: string; post_id: string | null; post_title: string | null; created_at: string }>(
    `SELECT l.id, l.delta, l.reason, l.post_id, p.title AS post_title, l.created_at::text AS created_at
     FROM kiss_ledger l LEFT JOIN posts p ON p.id = l.post_id
     WHERE l.user_id = $1 ORDER BY l.id DESC LIMIT $2`,
    [userId, Math.max(1, Math.min(200, limit))],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    delta: Number(r.delta),
    reason: String(r.reason || ''),
    postId: r.post_id ? String(r.post_id) : null,
    postTitle: r.post_title ? String(r.post_title) : null,
    createdAt: String(r.created_at),
  }));
}
