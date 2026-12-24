import { ensureSchema, query, one } from '@/lib/db';

/**
 * Browserless API key pool.
 *
 * The free tier gives ~1,000 units per account. Operators paste extra keys in the
 * admin console; when one runs out (401, or a 429 that survives a short wait) the
 * pool marks it and the very next call picks the next healthy key with no human
 * intervention. Keys are stored in Postgres and never sent to the browser.
 */

export interface ScraperKey {
  id: number;
  label: string;
  api_key: string;
  provider: string;
  enabled: boolean;
  status: 'ok' | 'exhausted' | 'invalid';
  priority: number;
  last_used_at: string | null;
  last_error: string | null;
}

export async function listKeys(): Promise<ScraperKey[]> {
  await ensureSchema();
  const res = await query<ScraperKey>(
    `SELECT id, label, api_key, provider, enabled, status, priority, last_used_at::text, last_error
     FROM scraper_keys ORDER BY priority ASC, id ASC`,
  );
  return res.rows;
}

/** Keys safe to show to an admin — the secret is masked. */
export interface MaskedKey {
  id: number;
  label: string;
  maskedKey: string;
  provider: string;
  enabled: boolean;
  status: string;
  priority: number;
  lastUsedAt: string | null;
  lastError: string | null;
  createdAt: string;
}

export function maskKey(key: string): string {
  if (key.length <= 10) return '••••';
  return `${key.slice(0, 6)}…${key.slice(-4)}`;
}

export async function listMaskedKeys(): Promise<MaskedKey[]> {
  await ensureSchema();
  const res = await query<ScraperKey & { created_at: string }>(
    `SELECT id, label, api_key, provider, enabled, status, priority, last_used_at::text, last_error, created_at::text
     FROM scraper_keys ORDER BY priority ASC, id ASC`,
  );
  return res.rows.map((k) => ({
    id: k.id,
    label: k.label,
    maskedKey: maskKey(k.api_key),
    provider: k.provider,
    enabled: k.enabled,
    status: k.status,
    priority: k.priority,
    lastUsedAt: k.last_used_at,
    lastError: k.last_error,
    createdAt: k.created_at,
  }));
}

export async function addKey(input: { label?: string; apiKey: string; priority?: number }): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  await ensureSchema();
  const apiKey = input.apiKey.trim();
  if (apiKey.length < 16 || /\s/.test(apiKey)) return { ok: false, error: 'That does not look like a Browserless API key.' };
  try {
    const row = await one<{ id: number }>(
      `INSERT INTO scraper_keys (label, api_key, priority) VALUES ($1, $2, $3)
       ON CONFLICT (api_key) DO UPDATE SET label = EXCLUDED.label, enabled = TRUE, status = 'ok', priority = EXCLUDED.priority, last_error = NULL
       RETURNING id`,
      [input.label?.trim() || 'Browserless key', apiKey, input.priority ?? 100],
    );
    return { ok: true, id: row!.id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not save the key.' };
  }
}

export async function updateKey(id: number, patch: { label?: string; enabled?: boolean; priority?: number; reset?: boolean }): Promise<void> {
  await ensureSchema();
  const sets: string[] = [];
  const params: unknown[] = [];
  if (patch.label !== undefined) { params.push(patch.label.trim() || 'Browserless key'); sets.push(`label = $${params.length}`); }
  if (patch.enabled !== undefined) { params.push(patch.enabled); sets.push(`enabled = $${params.length}`); }
  if (patch.priority !== undefined) { params.push(patch.priority); sets.push(`priority = $${params.length}`); }
  if (patch.reset) { sets.push(`status = 'ok'`, `last_error = NULL`); }
  if (!sets.length) return;
  params.push(id);
  await query(`UPDATE scraper_keys SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
}

export async function deleteKey(id: number): Promise<void> {
  await ensureSchema();
  await query(`DELETE FROM scraper_keys WHERE id = $1`, [id]);
}

/**
 * Pick a healthy key (lowest priority number first, least recently used first).
 * Returns null when every key is disabled, exhausted or invalid.
 */
export async function acquireKey(excludeIds: number[] = []): Promise<ScraperKey | null> {
  await ensureSchema();
  const exclude = excludeIds.length ? excludeIds : [0];
  const row = await one<ScraperKey>(
    `SELECT id, label, api_key, provider, enabled, status, priority, last_used_at::text, last_error
     FROM scraper_keys
     WHERE enabled = TRUE AND status = 'ok' AND NOT (id = ANY($1::int[]))
     ORDER BY priority ASC, last_used_at ASC NULLS FIRST, id ASC
     LIMIT 1`,
    [exclude],
  );
  return row;
}

export async function touchKey(id: number): Promise<void> {
  await query(`UPDATE scraper_keys SET last_used_at = NOW() WHERE id = $1`, [id]);
}

export async function markKey(id: number, status: 'ok' | 'exhausted' | 'invalid', reason: string): Promise<void> {
  await query(`UPDATE scraper_keys SET status = $1, last_error = $2 WHERE id = $3`, [status, reason.slice(0, 400), id]);
}

export async function resetExhaustedKeys(): Promise<number> {
  await ensureSchema();
  const res = await query(`UPDATE scraper_keys SET status = 'ok', last_error = NULL WHERE status = 'exhausted' AND enabled = TRUE`);
  return res.rowCount ?? 0;
}

export async function keyPoolSummary(): Promise<{ total: number; ok: number; exhausted: number; invalid: number; disabled: number }> {
  await ensureSchema();
  const res = await query<{ total: number; ok: number; exhausted: number; invalid: number; disabled: number }>(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE enabled AND status = 'ok')::int AS ok,
            COUNT(*) FILTER (WHERE status = 'exhausted')::int AS exhausted,
            COUNT(*) FILTER (WHERE status = 'invalid')::int AS invalid,
            COUNT(*) FILTER (WHERE NOT enabled)::int AS disabled
     FROM scraper_keys`,
  );
  return res.rows[0] ?? { total: 0, ok: 0, exhausted: 0, invalid: 0, disabled: 0 };
}
