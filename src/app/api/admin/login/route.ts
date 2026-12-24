import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { adminCookie, checkAdminPassword } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  let password = '';
  try { const body = (await request.json()) as { password?: unknown }; password = typeof body.password === 'string' ? body.password : ''; } catch { /* handled */ }
  if (!checkAdminPassword(password)) return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
  const cookie = adminCookie();
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookie.name, cookie.value, { httpOnly: true, sameSite: 'lax', maxAge: cookie.maxAge, path: '/', secure: process.env.NODE_ENV === 'production' });
  return response;
}
