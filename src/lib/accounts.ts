import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { compare as bcryptCompare } from 'bcryptjs';

import { ensureSchema, one, query } from '@/lib/db';
import { isDatabaseConfigured } from '@/lib/env';

/**
 * Accounts — stored in the app's own Postgres database (Altare Postgres).
 *
 * Passwords are hashed with scrypt (`scrypt$<salt>$<hash>`). Accounts imported
 * from the old Supabase Auth project keep their bcrypt hashes (`$2a$…`) and still
 * sign in; on a successful sign-in the hash is upgraded to scrypt.
 */

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  /** Public handle used by /@username profiles. */
  username: string;
  avatarUrl: string | null;
  role: 'member' | 'admin';
  suspended: boolean;
  createdAt: string;
}

export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

/** Handles nobody can claim (they clash with routes or look official). */
export const RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'api', 'login', 'logout', 'signup', 'register', 'settings', 'profile', 'u',
  'watch', 'search', 's', 'category', 'threads', 'thread', 'live', 'arena', 'wallet', 'likes', 'random',
  'media', 'health', 'maintenance', 'about', 'terms', 'privacy', 'dmca', '2257', 'contact', 'trending',
  'gallery', 'help', 'rules', 'members', 'new', 'me', 'home', 'index', 'support', 'official', 'velvet',
  'system', 'root', 'mod', 'moderator', 'staff', 'null', 'undefined', 'jiggle-duel', 'duel',
]);

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return USERNAME_PATTERN.test(username) && !RESERVED_USERNAMES.has(username) && !/^\d+$/.test(username);
}

export async function usernameTaken(username: string, exceptUserId?: string): Promise<boolean> {
  await ensureSchema();
  const row = exceptUserId
    ? await one<{ id: string }>(`SELECT id FROM users WHERE lower(username) = lower($1) AND id <> $2 LIMIT 1`, [username, exceptUserId])
    : await one<{ id: string }>(`SELECT id FROM users WHERE lower(username) = lower($1) LIMIT 1`, [username]);
  return Boolean(row);
}

/** Turn a display name or email into a clean, unique handle. */
export async function suggestUsername(seed: string): Promise<string> {
  const base = seed
    .toLowerCase()
    .replace(/@.*$/, '')
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 16);
  let candidate = base.length >= 3 ? base : `member_${(base || 'x').slice(0, 4)}`;
  if (RESERVED_USERNAMES.has(candidate) || /^\d+$/.test(candidate)) candidate = `${candidate}_v`;
  let n = 0;
  while (await usernameTaken(candidate)) {
    n += 1;
    candidate = `${base.slice(0, 13) || 'member'}_${n}`;
    if (n > 5000) { candidate = `member_${randomBytes(3).toString('hex')}`; break; }
  }
  return candidate;
}

export type AuthResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export function isAuthConfigured(): boolean {
  return isDatabaseConfigured();
}

export const AUTH_NOT_CONFIGURED = 'Accounts are not configured on this deployment. Set DATABASE_URL.';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  username?: string | null;
  avatar_url?: string | null;
  role: string;
  suspended?: boolean;
  created_at: string;
}

function rowToUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name || row.email.split('@')[0] || 'Member',
    username: row.username || '',
    avatarUrl: row.avatar_url ?? null,
    role: row.role === 'admin' ? 'admin' : 'member',
    suspended: Boolean(row.suspended),
    createdAt: String(row.created_at),
  };
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

async function verifyPassword(password: string, stored: string): Promise<{ ok: boolean; upgraded?: string }> {
  if (stored.startsWith('scrypt$')) {
    const [, salt, hash] = stored.split('$');
    if (!salt || !hash) return { ok: false };
    const candidate = scryptSync(password, salt, 64).toString('hex');
    return { ok: safeEqualHex(candidate, hash) };
  }
  if (/^\$2[aby]\$/.test(stored)) {
    // Imported Supabase Auth (bcrypt) hash.
    try {
      if (!(await bcryptCompare(password, stored))) return { ok: false };
      return { ok: true, upgraded: hashPassword(password) };
    } catch {
      return { ok: false };
    }
  }
  return { ok: false };
}

export async function signInWithPassword(email: string, password: string): Promise<AuthResult<AuthUser>> {
  if (!isAuthConfigured()) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };
  try {
    await ensureSchema();
    const row = await one<UserRow>(
      `SELECT id, email, password_hash, display_name, username, avatar_url, role, suspended, created_at::text AS created_at FROM users WHERE lower(email) = lower($1)`,
      [email],
    );
    if (!row) return { ok: false, status: 401, error: 'Email or password is incorrect.' };
    if (row.suspended) return { ok: false, status: 403, error: 'This account is suspended. Contact the site admin.' };
    const verified = await verifyPassword(password, row.password_hash);
    if (!verified.ok) return { ok: false, status: 401, error: 'Email or password is incorrect.' };
    if (verified.upgraded) {
      await query(`UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`, [verified.upgraded, row.id]).catch(() => {});
    }
    return { ok: true, data: rowToUser(row) };
  } catch (error) {
    console.warn('[accounts] sign-in failed:', error instanceof Error ? error.message : error);
    return { ok: false, status: 503, error: 'The account service is having trouble. Try again shortly.' };
  }
}

export async function createAuthUser(input: {
  email: string;
  password: string;
  displayName: string;
  username?: string;
  role: 'member' | 'admin';
  kisses?: number;
}): Promise<AuthResult<AuthUser>> {
  if (!isAuthConfigured()) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };
  try {
    await ensureSchema();
    const email = input.email.trim().toLowerCase();
    const displayName = (input.displayName.trim() || email.split('@')[0] || 'Member').slice(0, 40);
    const welcome = Math.max(0, Math.min(100000, Math.round(input.kisses ?? 0)));
    let username = '';
    const rawUsername = typeof input.username === 'string' ? normalizeUsername(input.username) : '';
    if (rawUsername) {
      if (!isValidUsername(rawUsername)) {
        return { ok: false, status: 400, error: 'Pick a username with 3-20 letters, numbers or underscores.' };
      }
      if (await usernameTaken(rawUsername)) {
        return { ok: false, status: 409, error: 'That username is already taken.' };
      }
      username = rawUsername;
    } else {
      username = await suggestUsername(displayName || email);
    }
    const row = await one<UserRow>(
      `INSERT INTO users (id, email, password_hash, display_name, username, role, kisses)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, email, password_hash, display_name, username, avatar_url, role, suspended, created_at::text AS created_at`,
      [randomUUID(), email, hashPassword(input.password), displayName, username, input.role, welcome],
    );
    if (!row) return { ok: false, status: 500, error: 'That account could not be created.' };
    if (welcome > 0) {
      await query(
        `INSERT INTO kiss_ledger (user_id, delta, reason) VALUES ($1, $2, $3)`,
        [row.id, welcome, 'Welcome bonus'],
      ).catch(() => { /* the balance still lands on the user row */ });
    }
    return { ok: true, data: rowToUser(row) };
  } catch (error) {
    const code = (error as { code?: string; constraint?: string } | null)?.code;
    if (code === '23505') {
      const constraint = String((error as { constraint?: string }).constraint || '');
      if (/username/i.test(constraint)) return { ok: false, status: 409, error: 'That username is already taken.' };
      return { ok: false, status: 409, error: 'That email is already registered.' };
    }
    console.warn('[accounts] create failed:', error instanceof Error ? error.message : error);
    return { ok: false, status: 500, error: 'That account could not be created.' };
  }
}

export async function getAuthUser(id: string): Promise<AuthResult<AuthUser | null>> {
  if (!isAuthConfigured()) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };
  try {
    await ensureSchema();
    const row = await one<UserRow>(
      `SELECT id, email, password_hash, display_name, username, avatar_url, role, suspended, created_at::text AS created_at FROM users WHERE id = $1`,
      [id],
    );
    return { ok: true, data: row ? rowToUser(row) : null };
  } catch (error) {
    console.warn('[accounts] lookup failed:', error instanceof Error ? error.message : error);
    return { ok: false, status: 503, error: 'The account service is having trouble. Try again shortly.' };
  }
}

export async function listAuthUsers(limit = 200): Promise<AuthResult<AuthUser[]>> {
  if (!isAuthConfigured()) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };
  try {
    await ensureSchema();
    const target = Math.max(1, Math.min(1000, limit));
    const res = await query<UserRow>(
      `SELECT id, email, password_hash, display_name, username, avatar_url, role, suspended, created_at::text AS created_at
       FROM users ORDER BY created_at DESC LIMIT $1`,
      [target],
    );
    return { ok: true, data: res.rows.map(rowToUser) };
  } catch (error) {
    console.warn('[accounts] list failed:', error instanceof Error ? error.message : error);
    return { ok: false, status: 503, error: 'The account service is having trouble. Try again shortly.' };
  }
}

export async function hasAnyAuthUser(): Promise<AuthResult<boolean>> {
  if (!isAuthConfigured()) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };
  try {
    await ensureSchema();
    const row = await one<{ n: number }>(`SELECT COUNT(*)::int AS n FROM users`);
    return { ok: true, data: (row?.n ?? 0) > 0 };
  } catch (error) {
    console.warn('[accounts] count failed:', error instanceof Error ? error.message : error);
    return { ok: false, status: 503, error: 'The account service is having trouble. Try again shortly.' };
  }
}

export async function countAuthUsers(): Promise<AuthResult<number>> {
  if (!isAuthConfigured()) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };
  try {
    await ensureSchema();
    const row = await one<{ n: number }>(`SELECT COUNT(*)::int AS n FROM users`);
    return { ok: true, data: row?.n ?? 0 };
  } catch (error) {
    console.warn('[accounts] count failed:', error instanceof Error ? error.message : error);
    return { ok: false, status: 503, error: 'The account service is having trouble. Try again shortly.' };
  }
}

export async function setAuthUserRole(id: string, role: 'member' | 'admin'): Promise<AuthResult<AuthUser>> {
  if (!isAuthConfigured()) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };
  try {
    await ensureSchema();
    const row = await one<UserRow>(
      `UPDATE users SET role = $1, updated_at = NOW() WHERE id = $2
       RETURNING id, email, password_hash, display_name, username, avatar_url, role, suspended, created_at::text AS created_at`,
      [role, id],
    );
    if (!row) return { ok: false, status: 404, error: 'User not found.' };
    return { ok: true, data: rowToUser(row) };
  } catch (error) {
    console.warn('[accounts] role update failed:', error instanceof Error ? error.message : error);
    return { ok: false, status: 500, error: 'The account service had a problem. Try again shortly.' };
  }
}

export async function deleteAuthUser(id: string): Promise<AuthResult<true>> {
  if (!isAuthConfigured()) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };
  try {
    await ensureSchema();
    await query(`DELETE FROM users WHERE id = $1`, [id]);
    return { ok: true, data: true };
  } catch (error) {
    console.warn('[accounts] delete failed:', error instanceof Error ? error.message : error);
    return { ok: false, status: 500, error: 'The account service had a problem. Try again shortly.' };
  }
}

export async function setAuthUserPassword(id: string, password: string): Promise<AuthResult<true>> {
  if (!isAuthConfigured()) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };
  try {
    await ensureSchema();
    const row = await one<{ id: string }>(
      `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2 RETURNING id`,
      [hashPassword(password), id],
    );
    if (!row) return { ok: false, status: 404, error: 'User not found.' };
    return { ok: true, data: true };
  } catch (error) {
    console.warn('[accounts] password update failed:', error instanceof Error ? error.message : error);
    return { ok: false, status: 500, error: 'The account service had a problem. Try again shortly.' };
  }
}

export async function setAuthUserProfile(id: string, input: { displayName?: string; email?: string; username?: string; avatarUrl?: string | null }): Promise<AuthResult<AuthUser>> {
  if (!isAuthConfigured()) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };
  try {
    await ensureSchema();
    const sets: string[] = [];
    const values: unknown[] = [];
    const add = (v: unknown) => { values.push(v); return `$${values.length}`; };
    if (typeof input.displayName === 'string') sets.push(`display_name = ${add(input.displayName.trim().slice(0, 40))}`);
    if (typeof input.email === 'string') sets.push(`email = ${add(input.email.trim().toLowerCase())}`);
    if (typeof input.username === 'string') sets.push(`username = ${add(input.username.trim().toLowerCase())}`);
    if (input.avatarUrl !== undefined) sets.push(`avatar_url = ${add(input.avatarUrl)}`);
    if (!sets.length) return { ok: false, status: 400, error: 'Nothing to update.' };
    const idParam = add(id);
    const row = await one<UserRow>(
      `UPDATE users SET ${sets.join(', ')}, updated_at = NOW() WHERE id = ${idParam}
       RETURNING id, email, password_hash, display_name, username, avatar_url, role, suspended, created_at::text AS created_at`,
      values,
    );
    if (!row) return { ok: false, status: 404, error: 'User not found.' };
    return { ok: true, data: rowToUser(row) };
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === '23505') return { ok: false, status: 409, error: 'That email is already registered.' };
    console.warn('[accounts] profile update failed:', error instanceof Error ? error.message : error);
    return { ok: false, status: 500, error: 'The account service had a problem. Try again shortly.' };
  }
}

export async function setAuthUserSuspended(id: string, suspended: boolean): Promise<AuthResult<AuthUser>> {
  if (!isAuthConfigured()) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };
  try {
    await ensureSchema();
    const row = await one<UserRow>(
      `UPDATE users SET suspended = $1, updated_at = NOW() WHERE id = $2
       RETURNING id, email, password_hash, display_name, username, avatar_url, role, suspended, created_at::text AS created_at`,
      [Boolean(suspended), id],
    );
    if (!row) return { ok: false, status: 404, error: 'User not found.' };
    return { ok: true, data: rowToUser(row) };
  } catch (error) {
    console.warn('[accounts] suspend update failed:', error instanceof Error ? error.message : error);
    return { ok: false, status: 500, error: 'The account service had a problem. Try again shortly.' };
  }
}
