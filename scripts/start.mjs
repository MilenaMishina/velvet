#!/usr/bin/env node
/**
 * Production start command (Altare App Hosting runs `npm start`).
 *
 * Altare installs dependencies and runs `npm run build` before this, so the start
 * script only serves the built app on 0.0.0.0:$PORT.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';

const root = process.cwd();
const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');

const rawPort = process.env.PORT || process.env.SERVER_PORT || '3000';
const port = Number(rawPort);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`[start] Invalid listening port: ${rawPort}`);
  process.exit(1);
}
const host = process.env.HOST || '0.0.0.0';
console.log(`[start] serving on ${host}:${port}`);
const server = spawn(process.execPath, [nextBin, 'start', '-H', host, '-p', String(port)], {
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production' },
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.kill(sig));
server.on('exit', (code) => process.exit(code ?? 0));
