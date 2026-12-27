import { serverEnv } from '@/lib/env';
import { acquireKey, markKey, recordUnits, touchKey, type ScraperKey } from '@/lib/scraper/keys';
import { BROWSER_JOB_CODE } from '@/lib/scraper/job-code';
import { BROWSER_CAPTURE_CODE } from '@/lib/scraper/capture-code';

/**
 * Browserless /function client with automatic key rotation.
 *
 * One call = one cloud browser session. The key pool supplies the token: when a key
 * is out of units (401) or hard-limited it is marked and the call immediately moves
 * to the next healthy key.
 */

export interface JobItem { url: string; type: string }

export interface JobContext {
  site: string;
  items: JobItem[];
  concurrency?: number;
  budgetMs?: number;
}

export interface JobResult {
  results: Array<Record<string, unknown> & { ok?: boolean; type?: string; url?: string; queue_url?: string; error?: string }>;
  remaining: JobItem[];
  elapsedMs: number;
  navMs?: number;
  _clientMs?: number;
  _keyId?: number;
  _keyLabel?: string;
}

export class ScraperError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 0, code = 'error') {
    super(message);
    this.name = 'ScraperError';
    this.status = status;
    this.code = code;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Classify a Browserless HTTP error into an actionable code. */
export function classifyError(status: number, message: string): 'exhausted' | 'invalid' | 'concurrency' | 'timeout' | 'transient' | 'bad_request' {
  const m = message.toLowerCase();
  if (status === 401 || status === 403) return 'invalid';
  if (status === 429) {
    if (/unit|credit|quota|limit/.test(m) && /exhaust|exceed|reached|out of|insufficient/.test(m)) return 'exhausted';
    return 'concurrency';
  }
  if (status === 400 && /unit|credit|balance|exhaust|quota/.test(m)) return 'exhausted';
  if (status === 408 || status === 504 || /timeout|timed out/.test(m)) return 'timeout';
  if (status >= 500 || status === 0) return 'transient';
  return 'bad_request';
}

async function callOnce(base: string, key: ScraperKey, ctx: JobContext, timeoutMs: number): Promise<{ status: number; text: string; ms: number }> {
  const url = `${base}/function?token=${encodeURIComponent(key.api_key)}&timeout=${Math.max(1000, Math.min(timeoutMs, 120000))}`;
  const t0 = Date.now();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: BROWSER_JOB_CODE,
      context: {
        site: ctx.site,
        items: ctx.items,
        concurrency: ctx.concurrency ?? 6,
        budgetMs: ctx.budgetMs ?? 78000,
      },
    }),
    signal: AbortSignal.timeout(timeoutMs + 30000),
  });
  const text = await res.text();
  return { status: res.status, text, ms: Date.now() - t0 };
}

export async function runBrowserJob(ctx: JobContext, options: { maxKeyAttempts?: number; retriesPerKey?: number } = {}): Promise<JobResult> {
  const base = serverEnv.browserlessBase;
  const timeoutMs = serverEnv.browserlessTimeoutMs;
  const maxKeyAttempts = options.maxKeyAttempts ?? 10;
  const retriesPerKey = options.retriesPerKey ?? 2;
  const tried = new Set<number>();
  let lastError: ScraperError | null = null;

  for (let attempt = 0; attempt < maxKeyAttempts; attempt++) {
    const key = await acquireKey([...tried]);
    if (!key) {
      throw lastError ?? new ScraperError('No healthy Browserless API keys left. Add a key or reset exhausted keys in the admin console.', 0, 'no_keys');
    }
    tried.add(key.id);
    await touchKey(key.id);

    let keyFailed = false;
    for (let r = 0; r < retriesPerKey; r++) {
      let outcome: { status: number; text: string; ms: number };
      try {
        outcome = await callOnce(base, key, ctx, timeoutMs);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        lastError = new ScraperError(`Browserless request failed: ${msg}`, 0, 'transient');
        await sleep(1200 * (r + 1));
        continue;
      }

      if (outcome.status === 200) {
        try {
          const data = JSON.parse(outcome.text) as JobResult;
          data._clientMs = outcome.ms;
          data._keyId = key.id;
          data._keyLabel = key.label;
          await recordUnits(key.id, outcome.ms).catch(() => {});
          return data;
        } catch {
          lastError = new ScraperError('Browserless returned invalid JSON.', 200, 'transient');
          await sleep(800);
          continue;
        }
      }

      const msg = outcome.text.replace(/\s+/g, ' ').slice(0, 300);
      const kind = classifyError(outcome.status, msg);
      lastError = new ScraperError(`Browserless HTTP ${outcome.status}: ${msg}`, outcome.status, kind);

      if (kind === 'invalid') {
        // A 401 can mean a dead key OR an account with no units left; either way this key can't serve now.
        await markKey(key.id, 'invalid', `HTTP ${outcome.status}: ${msg}`);
        keyFailed = true;
        break;
      }
      if (kind === 'exhausted') {
        await markKey(key.id, 'exhausted', `HTTP ${outcome.status}: ${msg}`);
        keyFailed = true;
        break;
      }
      if (kind === 'concurrency') {
        await sleep(2500 * (r + 1));
        continue;
      }
      if (kind === 'timeout' || kind === 'transient') {
        await sleep(1500 * (r + 1));
        continue;
      }
      // bad_request — not worth retrying with another key.
      throw lastError;
    }
    if (!keyFailed) {
      // The key errored transiently on every try; try the next healthy key if any.
      continue;
    }
  }
  throw lastError ?? new ScraperError('Browserless job failed after trying every available key.', 0, 'failed');
}

/**
 * Generic cloud-code runner: posts arbitrary self-contained ESM `code` with a
 * `context` object to /function, rotating keys the same way as runBrowserJob.
 */
export async function runBrowserCode<T = Record<string, unknown>>(code: string, context: Record<string, unknown>, options: { maxKeyAttempts?: number; stealth?: boolean } = {}): Promise<T & { _keyId?: number; _keyLabel?: string; _clientMs?: number }> {
  const base = serverEnv.browserlessBase;
  const timeoutMs = serverEnv.browserlessTimeoutMs;
  const maxKeyAttempts = options.maxKeyAttempts ?? 10;
  const tried = new Set<number>();
  let lastError: ScraperError | null = null;

  for (let attempt = 0; attempt < maxKeyAttempts; attempt++) {
    const key = await acquireKey([...tried]);
    if (!key) throw lastError ?? new ScraperError('No healthy Browserless API keys left. Add a key or reset exhausted keys in the admin console.', 0, 'no_keys');
    tried.add(key.id);
    await touchKey(key.id);
    let keyFailed = false;
    for (let r = 0; r < 2; r++) {
      let outcome: { status: number; text: string; ms: number };
      try {
        const url = `${base}/function?token=${encodeURIComponent(key.api_key)}&timeout=${Math.max(1000, Math.min(timeoutMs, 120000))}${options.stealth ? '&stealth=true' : ''}`;
        const t0 = Date.now();
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, context }),
          signal: AbortSignal.timeout(timeoutMs + 30000),
        });
        outcome = { status: res.status, text: await res.text(), ms: Date.now() - t0 };
      } catch (error) {
        lastError = new ScraperError(`Browserless request failed: ${error instanceof Error ? error.message : String(error)}`, 0, 'transient');
        await sleep(1200 * (r + 1));
        continue;
      }
      if (outcome.status === 200) {
        try {
          const data = JSON.parse(outcome.text) as T & { _keyId?: number; _keyLabel?: string; _clientMs?: number };
          data._clientMs = outcome.ms;
          data._keyId = key.id;
          data._keyLabel = key.label;
          await recordUnits(key.id, outcome.ms).catch(() => {});
          return data;
        } catch {
          lastError = new ScraperError('Browserless returned invalid JSON.', 200, 'transient');
          continue;
        }
      }
      const msg = outcome.text.replace(/\s+/g, ' ').slice(0, 300);
      const kind = classifyError(outcome.status, msg);
      lastError = new ScraperError(`Browserless HTTP ${outcome.status}: ${msg}`, outcome.status, kind);
      if (kind === 'invalid' || kind === 'exhausted') {
        await markKey(key.id, kind === 'invalid' ? 'invalid' : 'exhausted', `HTTP ${outcome.status}: ${msg}`);
        keyFailed = true;
        break;
      }
      if (kind === 'concurrency' || kind === 'timeout' || kind === 'transient') { await sleep(1800 * (r + 1)); continue; }
      throw lastError;
    }
    if (!keyFailed && !tried.size) break;
  }
  throw lastError ?? new ScraperError('Browserless capture failed after trying every available key.', 0, 'failed');
}

export interface CaptureItem { id: string; embedUrl: string; seek?: number }
export interface CaptureResult { id: string; ok: boolean; jpegBase64?: string; width?: number; height?: number; ms?: number; error?: string }

/** Capture one distinct frame per video via the cloud browser (screenshots of the embed player). */
export async function runBrowserCapture(items: CaptureItem[], budgetMs = 80000): Promise<{ results: CaptureResult[]; remaining: CaptureItem[]; _keyId?: number; _keyLabel?: string }> {
  return runBrowserCode<{ results: CaptureResult[]; remaining: CaptureItem[] }>(BROWSER_CAPTURE_CODE, { items, budgetMs });
}

/** Cheap liveness/credit probe for a single key (runs a 1-page job). */
export async function probeKey(apiKey: string): Promise<{ ok: boolean; status: number; message: string }> {
  try {
    const res = await fetch(`${serverEnv.browserlessBase}/function?token=${encodeURIComponent(apiKey)}&timeout=30000`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'export default async () => ({ ok: true });' }),
      signal: AbortSignal.timeout(45000),
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, message: res.ok ? 'Key is live.' : text.replace(/\s+/g, ' ').slice(0, 200) };
  } catch (error) {
    return { ok: false, status: 0, message: error instanceof Error ? error.message : 'network error' };
  }
}
