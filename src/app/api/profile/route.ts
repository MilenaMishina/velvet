import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getCurrentUser, isSameOriginRequest } from '@/lib/auth';
import { invalidateCaches } from '@/lib/db';
import { getEditableProfile, updateProfile } from '@/lib/profile';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

/** GET /api/profile — the signed-in member's editable profile. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401, headers: NO_STORE });
  const own = await getEditableProfile(user.id);
  if (!own) return NextResponse.json({ error: 'Account not found.' }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ data: { own } }, { headers: NO_STORE });
}

/** PATCH /api/profile — update username, display name, bio, avatar, banner, accent, links. */
export async function PATCH(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401, headers: NO_STORE });
  if (user.suspended) return NextResponse.json({ error: 'This account is suspended.' }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = (await request.json()) as Record<string, unknown>; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  const result = await updateProfile(user.id, {
    username: body.username,
    displayName: body.displayName,
    bio: body.bio,
    avatarUrl: body.avatarUrl,
    bannerUrl: body.bannerUrl,
    accent: body.accent,
    location: body.location,
    website: body.website,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status, headers: NO_STORE });
  invalidateCaches();
  const own = await getEditableProfile(user.id);
  return NextResponse.json({ data: { profile: result.profile, own } }, { headers: NO_STORE });
}
