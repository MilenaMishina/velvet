import { NextResponse } from 'next/server';

import { adminCookie } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export async function POST() {
  const cookie = adminCookie();
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookie.name, '', { httpOnly: true, sameSite: 'lax', maxAge: 0, path: '/' });
  return response;
}
