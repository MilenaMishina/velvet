import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { addKey, keyPoolSummary, listMaskedKeys } from '@/lib/scraper/keys';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const [keys, summary] = await Promise.all([listMaskedKeys(), keyPoolSummary()]);
  return NextResponse.json({ data: { keys, summary } }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: { label?: unknown; apiKey?: unknown; priority?: unknown; unitsLimit?: unknown };
  try { body = (await request.json()) as typeof body; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  const result = await addKey({
    label: typeof body.label === 'string' ? body.label : undefined,
    apiKey: typeof body.apiKey === 'string' ? body.apiKey : '',
    priority: typeof body.priority === 'number' && Number.isFinite(body.priority) ? body.priority : undefined,
    unitsLimit: typeof body.unitsLimit === 'number' && Number.isFinite(body.unitsLimit) ? body.unitsLimit : undefined,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ data: { id: result.id } });
}
