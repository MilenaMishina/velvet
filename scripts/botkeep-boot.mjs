#!/usr/bin/env node
/**
 * Deployment entry point for BotKeep.
 *
 * - installs dependencies if missing or package.json changed
 * - builds if there is no production build or NEXT_PUBLIC_* changed
 * - serves Next on 0.0.0.0:$SERVER_PORT (or $PORT / 3000)
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');

function fail(message) { console.error(`[boot] ${message}`); process.exit(1); }
function run(label, command, args) {
  console.log(`[boot] ${label}: ${command} ${args.join(' ')}`);
  const r = spawnSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) fail(`${label} failed with exit code ${r.status}`);
}

/**
 * Dependencies are installed when node_modules is missing OR when any package declared
 * in package.json is absent / at a different version. Needed because the BotKeep GitHub
 * sync only overwrites source files — new packages (three, @pixiv/three-vrm, …) would
 * otherwise never reach node_modules and the build would fail.
 */
function depsOutOfSync() {
  if (!existsSync(path.join(root, 'node_modules'))) return true;
  let pkg;
  try { pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')); } catch { return true; }
  const declared = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  for (const [name, want] of Object.entries(declared)) {
    const manifest = path.join(root, 'node_modules', ...name.split('/'), 'package.json');
    if (!existsSync(manifest)) return true;
    try {
      const have = JSON.parse(readFileSync(manifest, 'utf8')).version;
      const wanted = String(want).replace(/^[\^~=v]/, '');
      if (want && have !== wanted) return true;
    } catch { return true; }
  }
  return false;
}

if (depsOutOfSync()) run('installing dependencies', 'npm', ['ci', '--include=dev']);

const fingerprint = JSON.stringify({
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? '',
  siteName: process.env.NEXT_PUBLIC_SITE_NAME ?? '',
});
const marker = path.join(root, '.next', '.public-env');
const builtWith = existsSync(marker) ? readFileSync(marker, 'utf8') : '';
if (!existsSync(path.join(root, '.next', 'BUILD_ID')) || builtWith !== fingerprint) {
  run('building', process.execPath, [nextBin, 'build']);
  try { writeFileSync(marker, fingerprint); } catch { /* read-only .next → rebuild next boot */ }
}

const rawPort = process.env.SERVER_PORT || process.env.PORT || '3000';
const port = Number(rawPort);
if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`Invalid listening port: ${rawPort}`);
const host = process.env.HOST || '0.0.0.0';
console.log(`[boot] serving on ${host}:${port}`);
const server = spawn(process.execPath, [nextBin, 'start', '-H', host, '-p', String(port)], { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.kill(sig));
server.on('exit', (code) => process.exit(code ?? 0));
