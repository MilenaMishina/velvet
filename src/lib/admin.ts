import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

import { serverEnv } from '@/lib/env';

/**
 * Operator authentication for the /admin console.
 *
 * A password (env ADMIN_PASSWORD) is exchanged for an HMAC-signed cookie —
 * stateless, no table, verified by recomputing.
 */

const COOKIE_NAME = 'velvet_admin';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function adminPassword(): string {
  return serverEnv.adminPassword || 'admin123';
}

function sign(payload: string): string {
  return createHmac('sha256', `velvet-admin::${adminPassword()}`).update(payload).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export function createAdminSession(): { token: string; maxAge: number } {
  const expires = Date.now() + SESSION_TTL_MS;
  return { token: `${expires}.${sign(String(expires))}`, maxAge: Math.floor(SESSION_TTL_MS / 1000) };
}

export function verifyAdminToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const [expiresRaw, signature] = token.split('.');
  const expires = Number(expiresRaw);
  if (!Number.isFinite(expires) || !signature) return false;
  if (expires < Date.now()) return false;
  return safeEqual(signature, sign(String(expires)));
}

export async function isAdminRequest(): Promise<boolean> {
  const store = await cookies();
  return verifyAdminToken(store.get(COOKIE_NAME)?.value);
}

export function adminCookie(): { name: string; value: string; maxAge: number } {
  const { token, maxAge } = createAdminSession();
  return { name: COOKIE_NAME, value: token, maxAge };
}

export function checkAdminPassword(password: string): boolean {
  if (!password) return false;
  return safeEqual(password, adminPassword());
}

export const VISITOR_COOKIE_NAME = 'velvet_visitor';
