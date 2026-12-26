'use client';

import { useEffect } from 'react';

/**
 * Remembers the scroll position of every page in this tab and puts the visitor
 * back exactly where they left when they press Back (browser button or the
 * in-page Back button). Also restores after a hard reload.
 *
 * The saved position is retried for a short window so it still lands correctly
 * while the next page is still rendering its cards.
 */

const STORAGE_KEY = 'velvet:scroll-map';

function readMap(): Record<string, number> {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch { return {}; }
}

function writeMap(map: Record<string, number>): void {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch { /* private mode */ }
}

export function ScrollManager() {
  useEffect(() => {
    const keyNow = () => window.location.pathname + window.location.search;
    let lastKey = keyNow();
    let saveTimer = 0;
    let restoreTimer = 0;
    let until = 0;
    let cancelled = false;
    let restoring = false;

    const saveNow = (key = lastKey) => {
      const y = Math.round(window.scrollY);
      if (y < 0) return;
      const map = readMap();
      map[key] = y;
      const keys = Object.keys(map);
      if (keys.length > 150) {
        // Drop the oldest-looking entries (keeps the map tiny).
        for (const k of keys.slice(0, keys.length - 150)) delete map[k];
      }
      writeMap(map);
    };

    const stopRestore = () => {
      if (restoreTimer) { window.clearInterval(restoreTimer); restoreTimer = 0; }
      restoring = false;
    };

    const onScroll = () => {
      if (restoring) return;
      lastKey = keyNow();
      if (saveTimer) return;
      saveTimer = window.setTimeout(() => { saveTimer = 0; saveNow(); }, 140);
    };

    const cancelEvents: Array<keyof WindowEventMap> = ['wheel', 'touchstart', 'keydown', 'mousedown', 'click'];
    const onUser = () => { cancelled = true; stopRestore(); };

    const jump = (y: number) => window.scrollTo({ top: y, left: 0, behavior: 'instant' as ScrollBehavior });

    // Keep putting the page back at the saved offset for a short window so it
    // still lands correctly while cards/images render. A timer (not rAF) is
    // used so it also works in background tabs, where rAF is paused.
    const restore = (y: number, durationMs: number) => {
      cancelled = false;
      stopRestore();
      restoring = true;
      until = performance.now() + durationMs;
      jump(y);
      restoreTimer = window.setInterval(() => {
        if (cancelled || performance.now() > until) { stopRestore(); return; }
        jump(y);
      }, 120);
    };

    const onPop = () => {
      const key = keyNow();
      lastKey = key;
      // Read the saved offset now, before Next.js scrolls the new page to the top.
      const y = readMap()[key];
      // Wait one tick so Next.js has swapped in the route, then restore.
      window.setTimeout(() => {
        if (keyNow() !== key) return;
        if (typeof y === 'number' && y > 24) restore(y, 2600);
      }, 30);
    };

    // Mark real in-app navigations so the Back button knows history is ours,
    // and flush the scroll position right away so Back lands here even if the
    // debounce timer never gets to run before the route changes.
    const onAnyClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      try {
        const u = new URL(a.href, window.location.href);
        if (u.origin === window.location.origin && (u.pathname !== window.location.pathname || u.search !== window.location.search)) {
          lastKey = keyNow();
          if (!restoring) saveNow(lastKey);
          sessionStorage.setItem('velvet:in-app-nav', '1');
        }
      } catch { /* ignore */ }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('popstate', onPop);
    document.addEventListener('click', onAnyClick, true);
    for (const ev of cancelEvents) window.addEventListener(ev, onUser, { passive: true });
    window.addEventListener('pagehide', () => saveNow());

    // Hard reload / browser back-forward reload of the same URL.
    const saved = readMap()[keyNow()];
    if (typeof saved === 'number' && saved > 24) {
      window.setTimeout(() => { if (keyNow() === lastKey) restore(saved, 1800); }, 50);
    }

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('popstate', onPop);
      document.removeEventListener('click', onAnyClick, true);
      for (const ev of cancelEvents) window.removeEventListener(ev, onUser);
      stopRestore();
      if (saveTimer) window.clearTimeout(saveTimer);
    };
  }, []);

  return null;
}
