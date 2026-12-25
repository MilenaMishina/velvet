#!/usr/bin/env node
/**
 * Altare deploy helper.
 *
 * Altare App Hosting builds and deploys every push to `main` automatically, so
 * deploying is: push to GitHub → wait for the new version to answer /health.
 *
 *   node scripts/deploy.mjs            # push main, then wait for /health 200
 *   node scripts/deploy.mjs --wait-only
 *
 * Reads GITHUB_TOKEN from .env.local (or the environment). Never prints secrets.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

for (const f of ['.env.local', '.env']) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const WAIT_ONLY = process.argv.includes('--wait-only');
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://velvet.go.altare.global').replace(/\/+$/, '');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function health() {
  try { return (await fetch(`${SITE}/health`, { signal: AbortSignal.timeout(12000) })).status; } catch { return 'down'; }
}

async function waitHealthy(timeoutMin = 12) {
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
  const ghToken = (process.env.GITHUB_TOKEN || '').trim();
  if (!ghToken) { console.error('GITHUB_TOKEN missing (.env.local)'); process.exit(1); }
  const auth = Buffer.from(`x-access-token:${ghToken}`).toString('base64');
  try {
    execFileSync('git', ['-c', `http.extraHeader=AUTHORIZATION: Basic ${auth}`, 'push', 'origin', 'main'], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    log('pushed main to GitHub — Altare will build and deploy automatically');
  } catch (e) {
    log('git push failed:', String(e.stderr || e.message).replace(ghToken, '[redacted]').slice(0, 300));
    process.exit(1);
  }
}

const ok = await waitHealthy(14);
if (!ok) { log('site did not become healthy in time — check Altare → Deployments → build log'); process.exit(1); }
log('LIVE:', SITE);
