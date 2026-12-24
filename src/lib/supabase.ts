import { serverEnv } from '@/lib/env';

/**
 * Server-only Supabase helpers: Auth admin API + Storage.
 *
 * The secret key is a full-admin credential and must never reach the browser.
 */

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: 'member' | 'admin';
  createdAt: string;
}

interface SupabaseUser {
  id?: unknown;
  email?: unknown;
  created_at?: unknown;
  user_metadata?: { display_name?: unknown } | null;
  app_metadata?: { app_role?: unknown } | null;
}

export type AuthResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

function env(name: 'SUPABASE_URL' | 'SUPABASE_PUBLISHABLE_KEY' | 'SUPABASE_SECRET_KEY'): string {
  if (name === 'SUPABASE_URL') return serverEnv.supabaseUrl;
  if (name === 'SUPABASE_PUBLISHABLE_KEY') return serverEnv.supabasePublishableKey;
  return serverEnv.supabaseSecretKey;
}

export function isAuthConfigured(): boolean {
  return Boolean(env('SUPABASE_URL') && env('SUPABASE_PUBLISHABLE_KEY') && env('SUPABASE_SECRET_KEY'));
}

export const AUTH_NOT_CONFIGURED =
  'Accounts are not configured on this deployment. Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY.';

function friendlyError(code: string | undefined, status: number): string {
  switch (code) {
    case 'invalid_credentials':
      return 'Email or password is incorrect.';
    case 'email_exists':
    case 'user_already_exists':
      return 'That email is already registered.';
    case 'email_address_invalid':
      return 'Enter a valid email address.';
    case 'weak_password':
      return 'That password is too weak. Use at least 8 characters.';
    case 'signup_disabled':
      return 'New accounts are switched off for this project.';
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'Too many attempts. Wait a minute and try again.';
    default:
      break;
  }
  if (status === 429) return 'Too many attempts. Wait a minute and try again.';
  if (status >= 500) return 'The account service is having trouble. Try again shortly.';
  return 'The account service refused that request.';
}

async function request<T>(
  path: string,
  options: { key: 'publishable' | 'secret'; method?: string; body?: unknown },
): Promise<AuthResult<T>> {
  const url = env('SUPABASE_URL');
  if (!url) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };
  const key = options.key === 'secret' ? env('SUPABASE_SECRET_KEY') : env('SUPABASE_PUBLISHABLE_KEY');
  if (!key) return { ok: false, status: 0, error: AUTH_NOT_CONFIGURED };

  let response: Response;
  try {
    response = await fetch(`${url}${path}`, {
      method: options.method ?? 'GET',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(12_000),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : 'unknown';
    console.warn(`[supabase] ${path} unreachable (${reason})`);
    return { ok: false, status: 0, error: 'Could not reach the account service. Try again.' };
  }

  const text = await response.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* keep null */ }

  if (!response.ok) {
    const shape = body as { error_code?: string; code?: string; error?: string; msg?: string } | null;
    const code = shape?.error_code ?? shape?.error ?? shape?.msg;
    console.warn(`[supabase] ${path} -> ${response.status} ${code ?? ''}`.trim());
    return { ok: false, status: response.status, error: friendlyError(code, response.status) };
  }

  return { ok: true, data: body as T };
}

function toAuthUser(row: SupabaseUser): AuthUser {
  const email = String(row.email ?? '');
  const declared = String(row.user_metadata?.display_name ?? '').trim();
  return {
    id: String(row.id ?? ''),
    email,
    displayName: declared || email.split('@')[0] || 'Member',
    role: row.app_metadata?.app_role === 'admin' ? 'admin' : 'member',
    createdAt: String(row.created_at ?? new Date(0).toISOString()),
  };
}

export async function signInWithPassword(email: string, password: string): Promise<AuthResult<AuthUser>> {
  const result = await request<{ user?: SupabaseUser }>('/auth/v1/token?grant_type=password', {
    key: 'publishable', method: 'POST', body: { email, password },
  });
  if (!result.ok) return result;
  if (!result.data.user?.id) return { ok: false, status: 500, error: 'That sign-in response was incomplete.' };
  return { ok: true, data: toAuthUser(result.data.user) };
}

export async function createAuthUser(input: {
  email: string; password: string; displayName: string; role: 'member' | 'admin';
}): Promise<AuthResult<AuthUser>> {
  const result = await request<SupabaseUser>('/auth/v1/admin/users', {
    key: 'secret',
    method: 'POST',
    body: {
      email: input.email,
      password: input.password,
      email_confirm: true,
      user_metadata: { display_name: input.displayName },
      app_metadata: { app_role: input.role },
    },
  });
  if (!result.ok) return result;
  if (!result.data?.id) return { ok: false, status: 500, error: 'That account could not be created.' };
  return { ok: true, data: toAuthUser(result.data) };
}

export async function getAuthUser(id: string): Promise<AuthResult<AuthUser | null>> {
  const result = await request<SupabaseUser>(`/auth/v1/admin/users/${encodeURIComponent(id)}`, { key: 'secret' });
  if (!result.ok) {
    if (result.status === 404) return { ok: true, data: null };
    return result;
  }
  return { ok: true, data: toAuthUser(result.data) };
}

export async function listAuthUsers(limit = 200): Promise<AuthResult<AuthUser[]>> {
  const target = Math.max(1, limit);
  const perPage = Math.min(1000, target);
  const collected: AuthUser[] = [];
  let page = 1;
  while (collected.length < target) {
    const result = await request<{ users?: SupabaseUser[] }>(`/auth/v1/admin/users?page=${page}&per_page=${perPage}`, { key: 'secret' });
    if (!result.ok) return result;
    const batch = Array.isArray(result.data?.users) ? result.data.users : [];
    collected.push(...batch.filter((row) => row?.id).map(toAuthUser));
    if (batch.length < perPage) break;
    page += 1;
    if (page > 50) break;
  }
  collected.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { ok: true, data: collected.slice(0, target) };
}

export async function hasAnyAuthUser(): Promise<AuthResult<boolean>> {
  const result = await request<{ users?: SupabaseUser[] }>('/auth/v1/admin/users?page=1&per_page=1', { key: 'secret' });
  if (!result.ok) return result;
  return { ok: true, data: Array.isArray(result.data?.users) && result.data.users.length > 0 };
}

export async function countAuthUsers(): Promise<AuthResult<number>> {
  const result = await listAuthUsers(1000);
  return result.ok ? { ok: true, data: result.data.length } : result;
}

export async function setAuthUserRole(id: string, role: 'member' | 'admin'): Promise<AuthResult<AuthUser>> {
  const result = await request<SupabaseUser>(`/auth/v1/admin/users/${encodeURIComponent(id)}`, {
    key: 'secret', method: 'PUT', body: { app_metadata: { app_role: role } },
  });
  if (!result.ok) return result;
  return { ok: true, data: toAuthUser(result.data) };
}

export async function deleteAuthUser(id: string): Promise<AuthResult<true>> {
  const result = await request<unknown>(`/auth/v1/admin/users/${encodeURIComponent(id)}`, { key: 'secret', method: 'DELETE' });
  return result.ok ? { ok: true, data: true } : result;
}

export async function setAuthUserPassword(id: string, password: string): Promise<AuthResult<true>> {
  const result = await request<unknown>(`/auth/v1/admin/users/${encodeURIComponent(id)}`, {
    key: 'secret', method: 'PUT', body: { password },
  });
  return result.ok ? { ok: true, data: true } : result;
}

/* ------------------------------------------------------------------------- *
 * Storage (server-side, secret key)
 * ------------------------------------------------------------------------- */

export type UploadResult = { ok: true; path: string; publicUrl: string } | { ok: false; error: string };

function publicObjectUrl(bucket: string, path: string): string {
  return `${serverEnv.supabaseUrl}/storage/v1/object/public/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

export async function uploadObject(
  bucket: string,
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<UploadResult> {
  if (!serverEnv.supabaseUrl || !serverEnv.supabaseSecretKey) return { ok: false, error: 'Supabase Storage is not configured.' };
  try {
    const url = `${serverEnv.supabaseUrl}/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        apikey: serverEnv.supabaseSecretKey,
        Authorization: `Bearer ${serverEnv.supabaseSecretKey}`,
        'Content-Type': contentType,
        'x-upsert': 'true',
      },
      body: Buffer.from(bytes),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      return { ok: false, error: `Storage upload failed (${response.status}): ${text.slice(0, 160)}` };
    }
    return { ok: true, path, publicUrl: publicObjectUrl(bucket, path) };
  } catch (error) {
    return { ok: false, error: `Storage upload failed: ${error instanceof Error ? error.message : 'network error'}` };
  }
}

export async function deleteObject(bucket: string, path: string): Promise<boolean> {
  if (!serverEnv.supabaseUrl || !serverEnv.supabaseSecretKey) return false;
  try {
    const url = `${serverEnv.supabaseUrl}/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;
    const response = await fetch(url, {
      method: 'DELETE',
      headers: { apikey: serverEnv.supabaseSecretKey, Authorization: `Bearer ${serverEnv.supabaseSecretKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function publicUrlFor(bucket: string, path: string): string {
  return publicObjectUrl(bucket, path);
}
