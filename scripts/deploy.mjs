#!/usr/bin/env node
/**
 * BotKeep deploy helper.
 *
 *   node scripts/deploy.mjs            # push main, merge-sync, force rebuild, restart, wait healthy
 *   node scripts/deploy.mjs --replace  # same but with replace-mode sync (see README for when)
 *   node scripts/deploy.mjs --wait-only
 *
 * Reads BOTKEEP_API_KEY + GITHUB_TOKEN from .env.local (or the environment) and the
 * workload id from BOTKEEP_WORKLOAD_ID (default below). Never prints secrets.
 *
 * Why the ".next delete" step: BotKeep's GitHub sync only overwrites source files.
 * Next's production build in .next/ is reused by `next start` as long as it exists
 * (botkeep-boot.mjs only rebuilds when .next is missing or NEXT_PUBLIC_* changed),
 * so after a source-only sync the old build would keep serving — deleting .next
 * and restarting forces a fresh build.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// --- load .env.local --------------------------------------------------------
for (const f of ['.env.local', '.env']) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const args = process.argv.slice(2);
const REPLACE = args.includes('--replace');
const WAIT_ONLY = args.includes('--wait-only');

const KEY = (process.env.BOTKEEP_API_KEY || '').trim();
const WORKLOAD = (process.env.BOTKEEP_WORKLOAD_ID || '8f600c4c-e4fb-4bda-9d4d-d14bda5c1b6b').trim();
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://velvet.bot-keep.xyz').replace(/\/+$/, '');
const BASE = `https://api.botkeep.cloud/api/v1/developer/workloads/${WORKLOAD}`;
if (!KEY) { console.error('BOTKEEP_API_KEY missing (.env.local)'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function api(pathname, { method = 'GET', body, ok = [200, 201, 202, 204], retries = 6 } = {}) {
  for (let i = 0; i < retries; i++) {
    let res, text = '';
    try {
      const headers = { Authorization: `Bearer ${KEY}` };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (method !== 'GET') headers['Idempotency-Key'] = randomUUID();
      res = await fetch(BASE + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000) });
      text = await res.text();
    } catch (e) { log(`  ${pathname}: network (${e.message}) — retry`); await sleep(6000); continue; }
    if (ok.includes(res.status)) { try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; } }
    if (res.status === 429 || res.status === 409) {
      const wait = Math.max(2000, Number(res.headers.get('retry-after') || 0) * 1000 || 6000 * (i + 1));
      log(`  ${pathname}: ${res.status} (rate-limited/busy) — wait ${Math.round(wait / 1000)}s`);
      await sleep(wait); continue;
    }
    console.error(`  ${pathname}: HTTP ${res.status} ${text.slice(0, 200)}`);
    return { status: res.status, data: text, error: true };
  }
  return { status: 0, data: 'exhausted', error: true };
}

async function health() { try { return (await fetch(`${SITE}/health`, { signal: AbortSignal.timeout(12000) })).status; } catch { return 'down'; } }

async function waitHealthy(timeoutMin = 15) {
  const end = Date.now() + timeoutMin * 60000;
  while (Date.now() < end) {
    const h = await health();
    log('health', h);
    if (h === 200) return true;
    await sleep(15000);
  }
  return false;
}

if (!WAIT_ONLY) {
  // 1) push local main to GitHub
  const ghToken = (process.env.GITHUB_TOKEN || '').trim();
  if (ghToken) {
    const auth = Buffer.from(`x-access-token:${ghToken}`).toString('base64');
    try {
      execFileSync('git', ['-c', `http.extraHeader=AUTHORIZATION: Basic ${auth}`, 'push', 'origin', 'main'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
      log('pushed main to GitHub');
    } catch (e) { log('git push failed:', String(e.stderr || e.message).replace(ghToken, '[redacted]').slice(0, 200)); process.exit(1); }
  } else log('GITHUB_TOKEN not set — skipping push (deploying whatever is on origin/main)');

  // 2) start the GitHub sync
  const g = await api('/github');
  if (g.error) process.exit(1);
  const mode = REPLACE ? 'replace' : 'merge';
  log(`sync ${mode} — workload at ${String(g.data.source?.commit || '').slice(0, 8)} → origin/main`);
  const r = await api('/github/sync', { method: 'POST', ok: [200, 202], body: { repository: 'MilenaMishina/velvet', branch: 'main', access: 'public', mode, revision: g.data.revision, confirmation: 'velvet', requestId: randomUUID(), restart: false } });
  if (r.error) process.exit(1);

  // 3) wait until the sync operation completes
  for (let i = 0; i < 90; i++) {
    await sleep(12000);
    const s = await api('/github');
    if (s.error) continue;
    const phase = s.data.progress?.phase || 'idle';
    log('sync phase', phase, s.data.progress ? `${s.data.progress.completed}/${s.data.progress.total}` : '', 'commit', String(s.data.source?.commit || '').slice(0, 8));
    if (phase === 'complete' || phase === 'idle' || !s.data.progress) break;
  }

  // 4) force a fresh Next build: delete .next, restart
  const del = await api('/files/batch', { method: 'POST', ok: [200, 202], body: { action: 'delete', paths: ['/.next'] } });
  log('delete /.next →', del.status, JSON.stringify(del.data).slice(0, 80));
  await sleep(2000);
  const act = await api('/actions', { method: 'POST', ok: [200, 202], body: { action: 'restart' } });
  log('restart →', act.status);
}

const ok = await waitHealthy(18);
if (!ok) { log('site did not become healthy in time — check BotKeep logs'); process.exit(1); }
log('LIVE:', SITE);
