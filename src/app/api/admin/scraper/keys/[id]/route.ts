import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { deleteKey, updateKey } from '@/lib/scraper/keys';

export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = Number(params.id);
  if (!Number.isFinite(id)) return NextResponse.json({ error: 'Bad id' }, { status: 400 });
  let body: { label?: unknown; enabled?: unknown; priority?: unknown; reset?: unknown; unitsLimit?: unknown; resetUnits?: unknown };
  try { body = (await request.json()) as typeof body; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  await updateKey(id, {
    label: typeof body.label === 'string' ? body.label : undefined,
    enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
    priority: typeof body.priority === 'number' && Number.isFinite(body.priority) ? body.priority : undefined,
    reset: body.reset === true,
    unitsLimit: typeof body.unitsLimit === 'number' && Number.isFinite(body.unitsLimit) ? body.unitsLimit : undefined,
    resetUnits: body.resetUnits === true,
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: NextRequest, { params }: { params: { id: string } }) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = Number(params.id);
  if (!Number.isFinite(id)) return NextResponse.json({ error: 'Bad id' }, { status: 400 });
  await deleteKey(id);
  return NextResponse.json({ ok: true });
}
