import { NextResponse } from 'next/server';

import { getCurrentUser } from '@/lib/auth';
import { getBalance } from '@/lib/wallet';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getCurrentUser();
  let kisses = 0;
  if (user) {
    try { kisses = await getBalance(user.id); } catch { /* balance is cosmetic here */ }
  }
  return NextResponse.json({ data: { user, kisses } }, { headers: { 'Cache-Control': 'private, no-store' } });
}
