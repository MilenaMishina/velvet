import { ensureSchema, query, one } from '@/lib/db';

/**
 * Browserless API key pool.
 *
 * The free tier gives ~1,000 units per account. Operators paste extra keys in the
 * admin console; when one runs out (401, or a 429 that survives a short wait) the
 * pool marks it and the very next call picks the next healthy key with no human
 * intervention. Keys are stored in Postgres and never sent to the browser.
 *
 * Units: Browserless bills 1 unit per 30 seconds of browser time (rounded up, min 1)
 * and the free allowance resets each calendar month. The pool tracks an estimate of
 * consumed units per key against `units_limit`; a key whose estimate reaches the
 * limit is skipped and the next key takes over.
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
  units_limit: number;
  units_used: number;
  units_period: string | null;
  units_checked_at: string | null;
}

/** Billing period key (UTC year-month). Free-plan units reset each month. */
export function currentPeriod(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export async function listKeys(): Promise<ScraperKey[]> {
  await ensureSchema();
  const res = await query<ScraperKey>(
    `SELECT id, label, api_key, provider, enabled, status, priority, last_used_at::text, last_error,
            units_limit, units_used, units_period, units_checked_at::text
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
  unitsLimit: number;
  unitsUsed: number;
  unitsRemaining: number;
  unitsPeriod: string;
  unitsCheckedAt: string | null;
}

export function maskKey(key: string): string {
  if (key.length <= 10) return '••••';
  return `${key.slice(0, 6)}…${key.slice(-4)}`;
}

export async function listMaskedKeys(): Promise<MaskedKey[]> {
  await ensureSchema();
  await syncKeyUsage().catch(() => {});
  const res = await query<ScraperKey & { created_at: string }>(
    `SELECT id, label, api_key, provider, enabled, status, priority, last_used_at::text, last_error, created_at::text,
            units_limit, units_used, units_period, units_checked_at::text
     FROM scraper_keys ORDER BY priority ASC, id ASC`,
  );
  const period = currentPeriod();
  return res.rows.map((k) => {
    // A new month resets the used counter.
    const rolled = k.units_period && k.units_period !== period;
    const used = rolled ? 0 : Number(k.units_used ?? 0);
    const limit = Number(k.units_limit ?? 1000);
    return {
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
      unitsLimit: limit,
      unitsUsed: used,
      unitsRemaining: Math.max(0, limit - used),
      unitsPeriod: period,
      unitsCheckedAt: k.units_checked_at,
    };
  });
}

export async function addKey(input: { label?: string; apiKey: string; priority?: number; unitsLimit?: number }): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  await ensureSchema();
  const apiKey = input.apiKey.trim();
  if (apiKey.length < 16 || /\s/.test(apiKey)) return { ok: false, error: 'That does not look like a Browserless API key.' };
  try {
    const row = await one<{ id: number }>(
      `INSERT INTO scraper_keys (label, api_key, priority, units_period, units_limit) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (api_key) DO UPDATE SET label = EXCLUDED.label, enabled = TRUE, status = 'ok', priority = EXCLUDED.priority, last_error = NULL
       RETURNING id`,
      [input.label?.trim() || 'Browserless key', apiKey, input.priority ?? 100, currentPeriod(), input.unitsLimit ?? 1000],
    );
    return { ok: true, id: row!.id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not save the key.' };
  }
}

export async function updateKey(id: number, patch: { label?: string; enabled?: boolean; priority?: number; reset?: boolean; unitsLimit?: number; resetUnits?: boolean }): Promise<void> {
  await ensureSchema();
  const sets: string[] = [];
  const params: unknown[] = [];
  if (patch.label !== undefined) { params.push(patch.label.trim() || 'Browserless key'); sets.push(`label = $${params.length}`); }
  if (patch.enabled !== undefined) { params.push(patch.enabled); sets.push(`enabled = $${params.length}`); }
  if (patch.priority !== undefined) { params.push(patch.priority); sets.push(`priority = $${params.length}`); }
  if (patch.reset) { sets.push(`status = 'ok'`, `last_error = NULL`); }
  if (patch.unitsLimit !== undefined && Number.isFinite(patch.unitsLimit)) { params.push(Math.max(0, Math.round(patch.unitsLimit))); sets.push(`units_limit = $${params.length}`); }
  if (patch.resetUnits) { sets.push(`units_used = 0`, `units_period = '${currentPeriod()}'`, `units_checked_at = NOW()`); }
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
 * Skips keys disabled, exhausted, invalid, or over their tracked monthly unit limit.
 */
export async function acquireKey(excludeIds: number[] = []): Promise<ScraperKey | null> {
  await ensureSchema();
  const exclude = excludeIds.length ? excludeIds : [0];
  const period = currentPeriod();
  const row = await one<ScraperKey>(
    `SELECT id, label, api_key, provider, enabled, status, priority, last_used_at::text, last_error,
            units_limit, units_used, units_period, units_checked_at::text
     FROM scraper_keys
     WHERE enabled = TRUE AND status = 'ok' AND NOT (id = ANY($1::int[]))
       AND (units_period IS DISTINCT FROM $2 OR units_used < units_limit)
     ORDER BY priority ASC, last_used_at ASC NULLS FIRST, id ASC
     LIMIT 1`,
    [exclude, period],
  );
  return row;
}

export async function touchKey(id: number): Promise<void> {
  await query(`UPDATE scraper_keys SET last_used_at = NOW() WHERE id = $1`, [id]);
}

/**
 * Record estimated units consumed by one cloud session on a key: 1 unit per
 * started 30-second block (minimum 1). Rolls the monthly counter when the
 * stored period is stale, and marks the key exhausted once it crosses its limit.
 */
export async function recordUnits(id: number, elapsedMs: number): Promise<void> {
  const units = Math.max(1, Math.ceil(Math.max(0, elapsedMs) / 30_000));
  const period = currentPeriod();
  await query(
    `UPDATE scraper_keys
     SET units_used = CASE WHEN units_period IS DISTINCT FROM $2 THEN $3 ELSE units_used + $3 END,
         units_period = $2,
         units_checked_at = NOW()
     WHERE id = $1`,
    [id, period, units],
  );
  await query(
    `UPDATE scraper_keys SET status = 'exhausted', last_error = COALESCE(last_error, 'Tracked units reached the monthly limit — add another key or raise the limit.')
     WHERE id = $1 AND status = 'ok' AND units_used >= units_limit`,
    [id],
  );
}

export async function markKey(id: number, status: 'ok' | 'exhausted' | 'invalid', reason: string): Promise<void> {
  await query(`UPDATE scraper_keys SET status = $1, last_error = $2, units_checked_at = NOW() WHERE id = $3`, [status, reason.slice(0, 400), id]);
}

/**
 * Live usage straight from Browserless: GET https://api.browserless.io/v1/account/usage?token=…
 * Returns the real units included / used / remaining for the key's billing period.
 */
export interface LiveKeyUsage {
  included: number;
  used: number;
  remaining: number;
  period: string | null;
  periodEnd: string | null;
}

export async function fetchLiveUsage(apiKey: string): Promise<LiveKeyUsage | null> {
  try {
    const res = await fetch(`https://api.browserless.io/v1/account/usage?token=${encodeURIComponent(apiKey)}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      units?: { included?: unknown; used?: unknown; remaining?: unknown };
      billingPeriod?: { start?: string; end?: string };
    };
    const included = Number(json?.units?.included);
    const used = Number(json?.units?.used);
    if (!Number.isFinite(included) || !Number.isFinite(used)) return null;
    const remainingRaw = Number(json?.units?.remaining);
    const remaining = Number.isFinite(remainingRaw) ? remainingRaw : Math.max(0, included - used);
    const start = json?.billingPeriod?.start ? new Date(json.billingPeriod.start) : null;
    // Month key (YYYY-MM) so it lines up with currentPeriod() in listMaskedKeys().
    const period = start && Number.isFinite(start.getTime()) ? start.toISOString().slice(0, 7) : null;
    return { included, used, remaining, period, periodEnd: json?.billingPeriod?.end ?? null };
  } catch {
    return null;
  }
}

/**
 * Push the real Browserless usage into `scraper_keys` so the admin console always
 * shows the true number of units left (not a local estimate). Throttled to one
 * network read per key every 45 seconds; callers can force a refresh.
 */
export async function syncKeyUsage(force = false): Promise<void> {
  const g = globalThis as unknown as { __velvetKeySync?: Promise<void> };
  if (g.__velvetKeySync) return g.__velvetKeySync;
  g.__velvetKeySync = (async () => {
    await ensureSchema();
    const res = await query<{ id: number; api_key: string; units_checked_at: string | null }>(
      `SELECT id, api_key, units_checked_at::text AS units_checked_at FROM scraper_keys`,
    );
    await Promise.all(res.rows.map(async (k) => {
      const checked = k.units_checked_at ? Date.parse(k.units_checked_at) : 0;
      if (!force && Number.isFinite(checked) && Date.now() - checked < 45_000) return;
      const usage = await fetchLiveUsage(k.api_key);
      if (!usage) return;
      await query(
        `UPDATE scraper_keys
         SET units_limit = $2::int, units_used = $3::int, units_period = $4::text, units_checked_at = NOW(),
             status = CASE
               WHEN status = 'invalid' THEN 'invalid'
               WHEN $3::int >= $2::int THEN 'exhausted'
               WHEN status = 'exhausted' THEN 'ok'
               ELSE status END
         WHERE id = $1::int`,
        [k.id, Math.max(0, Math.round(usage.included)), Math.max(0, Math.round(usage.used)), usage.period ?? currentPeriod()],
      );
    }));
  })().finally(() => { g.__velvetKeySync = undefined; });
  return g.__velvetKeySync;
}

export async function resetExhaustedKeys(): Promise<number> {
  await ensureSchema();
  const res = await query(`UPDATE scraper_keys SET status = 'ok', last_error = NULL WHERE status = 'exhausted' AND enabled = TRUE`);
  return res.rowCount ?? 0;
}

export async function keyPoolSummary(): Promise<{ total: number; ok: number; exhausted: number; invalid: number; disabled: number; unitsRemaining: number }> {
  await ensureSchema();
  await syncKeyUsage().catch(() => {});
  const period = currentPeriod();
  const res = await query<{ total: number; ok: number; exhausted: number; invalid: number; disabled: number; units_remaining: number }>(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE enabled AND status = 'ok' AND units_used < units_limit)::int AS ok,
            COUNT(*) FILTER (WHERE status = 'exhausted')::int AS exhausted,
            COUNT(*) FILTER (WHERE status = 'invalid')::int AS invalid,
            COUNT(*) FILTER (WHERE NOT enabled)::int AS disabled,
            COALESCE(SUM(GREATEST(units_limit - CASE WHEN units_period IS DISTINCT FROM $1 THEN 0 ELSE units_used END, 0)), 0)::int AS units_remaining
     FROM scraper_keys WHERE enabled = TRUE AND status <> 'invalid'`,
    [period],
  );
  const r = res.rows[0];
  return { total: r?.total ?? 0, ok: r?.ok ?? 0, exhausted: r?.exhausted ?? 0, invalid: r?.invalid ?? 0, disabled: r?.disabled ?? 0, unitsRemaining: r?.units_remaining ?? 0 };
}
