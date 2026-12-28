import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';

import { ensureSchema, getSetting, query, one, tx } from '@/lib/db';
import { publicEnv } from '@/lib/env';
import {
  AUTH_NOT_CONFIGURED,
  countAuthUsers,
  createAuthUser,
  getAuthUser,
  hasAnyAuthUser,
  isAuthConfigured,
  listAuthUsers,
  setAuthUserPassword,
  setAuthUserProfile,
  setAuthUserRole,
  setAuthUserSuspended,
  signInWithPassword,
  type AuthResult,
  type AuthUser,
} from '@/lib/accounts';

/**
 * Accounts: identities live in the `users` table (Altare Postgres); the session
 * cookie maps to a row in our own `sessions` table holding an identity snapshot
 * (fast renders, real logout).
 */

const SESSION_TTL_DAYS = 30;
export const SESSION_COOKIE_NAME = 'velvet_session';
export const SESSION_MAX_AGE_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60;
const REVALIDATE_MS = 10 * 60 * 1000;
export const MIN_PASSWORD_LENGTH = 8;

interface SessionRow {
  token: string;
  user_id: string;
  email: string;
  display_name: string;
  role: string;
  created_at: string;
  expires_at: string;
  synced_at: string;
}

function snapshot(session: { user_id: string; email: string; display_name: string; role: string; created_at: string }): AuthUser {
  return {
    id: session.user_id,
    email: session.email,
    displayName: session.display_name,
    username: '',
    avatarUrl: null,
    role: session.role === 'admin' ? 'admin' : 'member',
    suspended: false,
    createdAt: session.created_at,
  };
}

export async function startSession(user: AuthUser): Promise<string> {
  await ensureSchema();
  const token = randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await query(
    `INSERT INTO sessions (token, user_id, email, display_name, role, expires_at, synced_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
    [token, user.id, user.email, user.displayName, user.role, expires],
  );
  return token;
}

export async function endSession(token: string | undefined | null): Promise<void> {
  if (!token) return;
  try {
    await ensureSchema();
    await query(`DELETE FROM sessions WHERE token = $1`, [token]);
  } catch { /* ignore */ }
}

export async function getSessionToken(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(SESSION_COOKIE_NAME)?.value;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const token = await getSessionToken();
  if (!token) return null;
  try {
    await ensureSchema();
    const session = await one<SessionRow>(`SELECT * FROM sessions WHERE token = $1`, [token]);
    if (!session) return null;
    const expiresAt = Date.parse(session.expires_at);
    if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
      await query(`DELETE FROM sessions WHERE token = $1`, [token]);
      return null;
    }
    const syncedAt = Date.parse(session.synced_at);
    if (Number.isFinite(syncedAt) && Date.now() - syncedAt < REVALIDATE_MS) return snapshot(session);

    const fresh = await getAuthUser(session.user_id);
    if (!fresh.ok) return snapshot(session);
    if (!fresh.data || fresh.data.suspended) {
      await query(`DELETE FROM sessions WHERE user_id = $1`, [session.user_id]).catch(() => {});
      return null;
    }
    await query(
      `UPDATE sessions SET email = $1, display_name = $2, role = $3, synced_at = NOW() WHERE token = $4`,
      [fresh.data.email, fresh.data.displayName, fresh.data.role, token],
    );
    return fresh.data;
  } catch (error) {
    console.warn('[auth] getCurrentUser failed:', error instanceof Error ? error.message : error);
    return null;
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export type AuthOutcome = { ok: true; user: AuthUser } | { ok: false; error: string; status?: number };

function upstreamStatus(status: number, clientError = 502): number {
  if (status === 0) return 503;
  if (status === 409) return 409;
  if (status >= 500 || status === 429) return 502;
  return clientError;
}

export async function registerUser(input: { email: string; password: string; displayName?: string; username?: string }): Promise<AuthOutcome> {
  if (!isAuthConfigured()) return { ok: false, error: AUTH_NOT_CONFIGURED, status: 503 };
  const email = normalizeEmail(input.email);
  if (!isValidEmail(email)) return { ok: false, error: 'Enter a valid email address.' };
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `Use at least ${MIN_PASSWORD_LENGTH} characters for your password.` };
  }
  const displayName = (input.displayName?.trim() || email.split('@')[0] || 'Member').slice(0, 40);

  const existing = await hasAnyAuthUser();
  if (!existing.ok) return { ok: false, error: existing.error, status: upstreamStatus(existing.status) };

  let welcomeKisses = 25;
  try {
    const raw = Number(await getSetting('welcome_kisses', '25'));
    if (Number.isFinite(raw) && raw >= 0) welcomeKisses = Math.round(raw);
  } catch { /* keep default */ }
  const created = await createAuthUser({
    email, password: input.password, displayName, username: input.username,
    role: existing.data ? 'member' : 'admin',
    kisses: welcomeKisses,
  });
  if (!created.ok) return { ok: false, error: created.error, status: upstreamStatus(created.status, 400) };
  return { ok: true, user: created.data };
}

export async function authenticate(email: string, password: string): Promise<AuthOutcome> {
  if (!isAuthConfigured()) return { ok: false, error: AUTH_NOT_CONFIGURED, status: 503 };
  const result = await signInWithPassword(normalizeEmail(email), password);
  return result.ok
    ? { ok: true, user: result.data }
    : { ok: false, error: result.error, status: result.status === 403 ? 403 : upstreamStatus(result.status, 401) };
}

export interface AdminUserRow extends AuthUser {
  sessions: number;
  lastLoginAt: string | null;
  kisses: number;
}

export async function adminUserRows(limit = 200): Promise<AuthResult<AdminUserRow[]>> {
  const users = await listAuthUsers(limit);
  if (!users.ok) return users;
  let stats: { user_id: string; n: number; last_login: string }[] = [];
  let balances: { id: string; kisses: number }[] = [];
  try {
    await ensureSchema();
    const res = await query<{ user_id: string; n: number; last_login: string }>(
      `SELECT user_id, COUNT(*)::int AS n, MAX(created_at)::text AS last_login FROM sessions GROUP BY user_id`,
    );
    stats = res.rows;
    const bals = await query<{ id: string; kisses: number }>(`SELECT id, kisses FROM users`);
    balances = bals.rows;
  } catch { /* stats are cosmetic */ }
  const byId = new Map(stats.map((s) => [s.user_id, s]));
  const balanceById = new Map(balances.map((b) => [b.id, Number(b.kisses ?? 0)]));
  return {
    ok: true,
    data: users.data.map((u) => ({
      ...u,
      sessions: byId.get(u.id)?.n ?? 0,
      lastLoginAt: byId.get(u.id)?.last_login ?? null,
      kisses: balanceById.get(u.id) ?? 0,
    })),
  };
}

export async function countUsers(): Promise<AuthResult<number>> {
  return countAuthUsers();
}

export async function changeUserRole(id: string, role: 'member' | 'admin'): Promise<AuthResult<AuthUser>> {
  const res = await setAuthUserRole(id, role);
  if (res.ok) {
    try { await ensureSchema(); await query(`UPDATE sessions SET role = $1, synced_at = NOW() WHERE user_id = $2`, [role, id]); } catch { /* ignore */ }
  }
  return res;
}

export async function removeUser(id: string): Promise<AuthResult<true>> {
  try {
    await ensureSchema();
    const result = await tx<AuthResult<true>>(async (c) => {
      const exists = await c.query<{ id: string }>(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [id]);
      if (!exists.rows[0]) return { ok: false, status: 404, error: 'User not found.' };
      // Likes are stored on posts too — decrement the counters before the rows go away.
      const liked = await c.query<{ post_id: string }>(`SELECT post_id FROM likes WHERE user_id = $1`, [id]);
      for (const row of liked.rows) {
        await c.query(`UPDATE posts SET likes = GREATEST(likes - 1, 0) WHERE id = $1`, [row.post_id]);
      }
      await c.query(`DELETE FROM likes WHERE user_id = $1`, [id]);
      await c.query(`DELETE FROM post_unlocks WHERE user_id = $1`, [id]);
      await c.query(`DELETE FROM kiss_ledger WHERE user_id = $1`, [id]);
      await c.query(`DELETE FROM sessions WHERE user_id = $1`, [id]);
      await c.query(`DELETE FROM users WHERE id = $1`, [id]);
      return { ok: true, data: true };
    });
    return result;
  } catch (error) {
    console.warn('[auth] removeUser failed:', error instanceof Error ? error.message : error);
    return { ok: false, status: 500, error: 'The account service had a problem. Try again shortly.' };
  }
}

export async function updateUserProfile(id: string, input: { displayName?: string; email?: string }): Promise<AuthResult<AuthUser>> {
  if (typeof input.displayName === 'string' && !input.displayName.trim()) {
    return { ok: false, status: 400, error: 'Display name cannot be empty.' };
  }
  let email: string | undefined;
  if (typeof input.email === 'string') {
    email = normalizeEmail(input.email);
    if (!isValidEmail(email)) return { ok: false, status: 400, error: 'Enter a valid email address.' };
  }
  const res = await setAuthUserProfile(id, { displayName: input.displayName, email });
  if (res.ok) {
    try {
      await ensureSchema();
      await query(`UPDATE sessions SET email = $1, display_name = $2, synced_at = NOW() WHERE user_id = $3`, [res.data.email, res.data.displayName, id]);
    } catch { /* snapshot refresh is cosmetic */ }
  }
  return res;
}

export async function updateUserPassword(id: string, password: string): Promise<AuthResult<true>> {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, status: 400, error: `Use at least ${MIN_PASSWORD_LENGTH} characters for the new password.` };
  }
  return setAuthUserPassword(id, password);
}

export async function updateUserSuspended(id: string, suspended: boolean): Promise<AuthResult<AuthUser>> {
  const res = await setAuthUserSuspended(id, suspended);
  if (res.ok && suspended) {
    try { await ensureSchema(); await query(`DELETE FROM sessions WHERE user_id = $1`, [id]); } catch { /* sessions expire anyway */ }
  }
  return res;
}

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  let originHost = '';
  try { originHost = new URL(origin).host.toLowerCase(); } catch { return false; }
  const candidates = new Set<string>();
  const host = request.headers.get('host');
  if (host) candidates.add(host.toLowerCase());
  const forwarded = (request.headers.get('x-forwarded-host') || '').split(',')[0]?.trim();
  if (forwarded) candidates.add(forwarded.toLowerCase());
  // Altare's proxy can replace the Host header, so also trust the configured site URL.
  try { if (publicEnv.siteUrl) candidates.add(new URL(publicEnv.siteUrl).host.toLowerCase()); } catch { /* ignore */ }
  return candidates.has(originHost);
}
