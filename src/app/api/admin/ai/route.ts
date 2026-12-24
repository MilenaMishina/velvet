import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin';
import { listProviders, PROVIDER_KINDS, testProvider, type ProviderKind } from '@/lib/ai';
import { invalidateCaches, one, query } from '@/lib/db';

export const dynamic = 'force-dynamic';

function mask(key: string): string {
  if (!key) return '';
  if (key.length <= 10) return '••••';
  return `${key.slice(0, 5)}…${key.slice(-4)}`;
}

/** GET — providers (keys masked) + the static kind catalogue. */
export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const providers = (await listProviders()).map((p) => ({ ...p, api_key: mask(p.api_key), hasKey: Boolean(p.api_key) }));
  return NextResponse.json({ data: { providers, kinds: PROVIDER_KINDS } }, { headers: { 'Cache-Control': 'no-store' } });
}

const KINDS: ProviderKind[] = ['openai', 'anthropic', 'gemini'];

/** POST — add a provider { label, kind, base_url, api_key, model, priority, enabled } */
export async function POST(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });
  const kind = (KINDS.includes(b.kind as ProviderKind) ? b.kind : 'openai') as ProviderKind;
  const model = typeof b.model === 'string' ? b.model.trim() : '';
  const apiKey = typeof b.api_key === 'string' ? b.api_key.trim() : '';
  if (!model) return NextResponse.json({ error: 'Model is required.' }, { status: 400 });
  if (kind !== 'openai' && !apiKey) return NextResponse.json({ error: 'API key is required for this provider.' }, { status: 400 });
  if (kind === 'openai' && !apiKey && !(typeof b.base_url === 'string' && b.base_url.trim())) return NextResponse.json({ error: 'API key is required.' }, { status: 400 });
  const row = await one<{ id: number }>(
    `INSERT INTO ai_providers (label, kind, base_url, api_key, model, priority, enabled) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [String(b.label ?? '').trim() || `${kind} · ${model}`, kind, String(b.base_url ?? '').trim(), apiKey, model,
      Number.isFinite(Number(b.priority)) ? Math.round(Number(b.priority)) : 100, b.enabled !== false],
  );
  return NextResponse.json({ data: { id: row!.id } });
}

/** PATCH — update or test one provider. Body: { id, ...fields } or { id, action: 'test' } */
export async function PATCH(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = Number(b?.id);
  if (!b || !Number.isFinite(id)) return NextResponse.json({ error: 'id required' }, { status: 400 });

  if (b.action === 'test') {
    const providers = await listProviders();
    const p = providers.find((x) => x.id === id);
    if (!p) return NextResponse.json({ error: 'Provider not found.' }, { status: 404 });
    const out = await testProvider(p);
    return NextResponse.json({ data: out });
  }

  const sets: string[] = []; const params: unknown[] = [];
  const set = (col: string, v: unknown) => { params.push(v); sets.push(`${col} = $${params.length}`); };
  if (typeof b.label === 'string') set('label', b.label.trim() || 'AI provider');
  if (KINDS.includes(b.kind as ProviderKind)) set('kind', b.kind);
  if (typeof b.base_url === 'string') set('base_url', b.base_url.trim());
  if (typeof b.model === 'string') set('model', b.model.trim());
  if (typeof b.priority === 'number' && Number.isFinite(b.priority)) set('priority', Math.round(b.priority));
  if (typeof b.enabled === 'boolean') set('enabled', b.enabled);
  // Only overwrite the key when a new non-masked value is provided.
  if (typeof b.api_key === 'string' && b.api_key.trim() && !b.api_key.includes('…')) set('api_key', b.api_key.trim());
  if (b.reset === true) sets.push('last_error = NULL');
  if (!sets.length) return NextResponse.json({ ok: true });
  params.push(id);
  await query(`UPDATE ai_providers SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = Number(request.nextUrl.searchParams.get('id'));
  if (!Number.isFinite(id)) return NextResponse.json({ error: 'id required' }, { status: 400 });
  await query(`DELETE FROM ai_providers WHERE id = $1`, [id]);
  invalidateCaches();
  return NextResponse.json({ ok: true });
}
