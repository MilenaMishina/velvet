import { ensureSchema, warmPool } from '@/lib/db';
import { ensureSites } from '@/lib/scraper/sites';

/**
 * One-time per-process boot: pool warm-up, schema, default houses, 24h scrape
 * scheduler. Called by server pages/API routes (all dynamic, Node.js runtime).
 * Guarded on globalThis so hot-reload and concurrent requests share one boot.
 */
declare global {
  // eslint-disable-next-line no-var
  var __velvetBoot: Promise<void> | undefined;
}

export function ensureBooted(): Promise<void> {
  if (!globalThis.__velvetBoot) {
    globalThis.__velvetBoot = (async () => {
      // Pay the pooler TLS handshake once, in parallel, instead of on each query.
      await warmPool(5);
      await ensureSchema();
      await ensureSites();
      if (process.env.NEXT_PHASE !== 'phase-production-build') {
        const { startScheduler } = await import('@/lib/scraper/run');
        startScheduler();
      }
    })().catch((error) => {
      globalThis.__velvetBoot = undefined;
      throw error;
    });
  }
  return globalThis.__velvetBoot;
}
