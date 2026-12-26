import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { adminUserRows, changeUserRole, removeUser } from '@/lib/auth';
import { grantKisses } from '@/lib/wallet';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const users = await adminUserRows(200);
  if (!users.ok) return NextResponse.json({ error: users.error }, { status: 502 });
  return NextResponse.json({ data: { users: users.data } }, { headers: { 'Cache-Control': 'no-store' } });
}

/** PATCH { id, role } or { id, kissesDelta } */
export async function PATCH(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: { id?: unknown; role?: unknown; kissesDelta?: unknown };
  try { body = (await request.json()) as typeof body; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  if (body.kissesDelta !== undefined) {
    const delta = Number(body.kissesDelta);
    if (!Number.isFinite(delta) || delta === 0) return NextResponse.json({ error: 'Enter a non-zero Kisses amount.' }, { status: 400 });
    const res = await grantKisses(id, delta, delta > 0 ? 'Admin gift' : 'Admin deduction');
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ data: { user: { id, kisses: res.kisses } } });
  }

  if (body.role !== 'admin' && body.role !== 'member') return NextResponse.json({ error: 'id and role required' }, { status: 400 });
  const res = await changeUserRole(id, body.role);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 502 });
  return NextResponse.json({ data: { user: res.data } });
}

export async function DELETE(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = request.nextUrl.searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  const res = await removeUser(id);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 502 });
  return NextResponse.json({ ok: true });
}
