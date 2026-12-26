import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { adminUserRows, changeUserRole, removeUser, updateUserPassword, updateUserProfile, updateUserSuspended } from '@/lib/auth';
import { getBalance, grantKisses } from '@/lib/wallet';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const users = await adminUserRows(1000);
  if (!users.ok) return NextResponse.json({ error: users.error }, { status: 502 });
  return NextResponse.json({ data: { users: users.data } }, { headers: { 'Cache-Control': 'no-store' } });
}

const MAX_KISSES = 10_000_000;

/**
 * PATCH — edit one account. Accepts any mix of:
 *   displayName (string), email (string), password (string, 8+),
 *   role ('admin' | 'member'), suspended (boolean),
 *   kissesDelta (signed integer) or kissesSet (new balance).
 */
export async function PATCH(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: {
    id?: unknown; role?: unknown; kissesDelta?: unknown; kissesSet?: unknown;
    displayName?: unknown; email?: unknown; password?: unknown; suspended?: unknown;
  };
  try { body = (await request.json()) as typeof body; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const existing = await adminUserRows(1000);
  const before = existing.ok ? existing.data.find((u) => u.id === id) : undefined;
  if (existing.ok && !before) return NextResponse.json({ error: 'User not found.' }, { status: 404 });

  let changed = false;
  let notice: string | undefined;

  // Suspend / reactivate first so other edits apply to the right account state.
  if (typeof body.suspended === 'boolean') {
    const res = await updateUserSuspended(id, body.suspended);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    changed = true;
    notice = body.suspended ? 'Account suspended' : 'Account reactivated';
  }

  if (typeof body.displayName === 'string' || typeof body.email === 'string') {
    const res = await updateUserProfile(id, {
      displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      email: typeof body.email === 'string' ? body.email : undefined,
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    changed = true;
    notice = 'Profile updated';
  }

  if (typeof body.password === 'string' && body.password.length > 0) {
    const res = await updateUserPassword(id, body.password);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    changed = true;
    notice = 'Password updated';
  }

  if (body.kissesSet !== undefined) {
    const target = Number(body.kissesSet);
    if (!Number.isFinite(target) || target < 0 || target > MAX_KISSES) {
      return NextResponse.json({ error: `Enter a Kisses balance between 0 and ${MAX_KISSES}.` }, { status: 400 });
    }
    const current = await getBalance(id);
    const delta = Math.round(target) - current;
    if (delta !== 0) {
      const res = await grantKisses(id, delta, 'Admin set balance');
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    }
    changed = true;
    notice = `Balance set to ${Math.round(target)} Kisses`;
  } else if (body.kissesDelta !== undefined) {
    const delta = Number(body.kissesDelta);
    if (!Number.isFinite(delta) || delta === 0) return NextResponse.json({ error: 'Enter a non-zero Kisses amount.' }, { status: 400 });
    const res = await grantKisses(id, delta, delta > 0 ? 'Admin gift' : 'Admin deduction');
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    changed = true;
    notice = `${delta > 0 ? 'Gifted' : 'Removed'} ${Math.abs(Math.round(delta))} Kisses`;
  }

  if (body.role !== undefined) {
    if (body.role !== 'admin' && body.role !== 'member') return NextResponse.json({ error: 'Role must be admin or member.' }, { status: 400 });
    const res = await changeUserRole(id, body.role);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status || 502 });
    changed = true;
    notice = `Role set to ${body.role}`;
  }

  if (!changed) return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });

  const fresh = await adminUserRows(1000);
  const user = fresh.ok ? fresh.data.find((u) => u.id === id) : undefined;
  return NextResponse.json({ data: { user, notice } }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = request.nextUrl.searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  const res = await removeUser(id);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status || 502 });
  return NextResponse.json({ ok: true, data: { id } });
}
