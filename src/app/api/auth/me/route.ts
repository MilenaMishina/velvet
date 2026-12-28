import { NextResponse } from 'next/server';

import { getCurrentUser } from '@/lib/auth';
import { ensureSchema, one } from '@/lib/db';
import { getBalance } from '@/lib/wallet';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getCurrentUser();
  let kisses = 0;
  let profile: { username: string | null; avatarUrl: string | null; bannerUrl: string | null; accent: string | null } = {
    username: null, avatarUrl: null, bannerUrl: null, accent: null,
  };
  if (user) {
    try { kisses = await getBalance(user.id); } catch { /* balance is cosmetic here */ }
    try {
      await ensureSchema();
      const row = await one<{ username: string | null; avatar_url: string | null; banner_url: string | null; accent: string | null }>(
        `SELECT username, avatar_url, banner_url, accent FROM users WHERE id = $1`, [user.id],
      );
      if (row) profile = { username: row.username, avatarUrl: row.avatar_url, bannerUrl: row.banner_url, accent: row.accent };
    } catch { /* profile extras are cosmetic here */ }
  }
  const data = user
    ? { user: { ...user, username: profile.username || user.username, avatarUrl: profile.avatarUrl, bannerUrl: profile.bannerUrl, accent: profile.accent }, kisses }
    : { user: null, kisses: 0 };
  return NextResponse.json({ data }, { headers: { 'Cache-Control': 'private, no-store' } });
}
