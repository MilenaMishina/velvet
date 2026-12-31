'use client';

/**
 * ShowcaseStage — loads the showcase manifest (public/showcase/manifest.json) and
 * renders the ShowcaseDeck. This is the home hero stage.
 */
import { useEffect, useState } from 'react';

import { ShowcaseDeck } from './ShowcaseDeck';
import { cn } from '@/lib/utils';

// Inlined fallback so the deck still works if the manifest fetch fails.
// These are generated placeholder gradients (no photos ship in this repo).
const FALLBACK = Array.from({ length: 12 }, (_, i) => `/api/placeholder?seed=showcase-${String(i + 1).padStart(2, '0')}`);

export function ShowcaseStage({ className, holdMs }: { className?: string; holdMs?: number }) {
  const [images, setImages] = useState<string[]>(FALLBACK);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/showcase/manifest.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { images?: Array<{ src?: string }> } | null) => {
        if (!alive) return;
        const list = Array.isArray(j?.images) ? j!.images.map((x) => (typeof x?.src === 'string' ? x.src : '')).filter(Boolean) : [];
        if (list.length) setImages(list);
      })
      .catch(() => { /* keep fallback */ })
      .finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, []);

  // Preload the first few so the first crash isn't a blank flash.
  useEffect(() => {
    for (const src of images.slice(0, 4)) { const im = new Image(); im.src = src; }
  }, [images]);

  return (
    <div className={cn('relative h-full w-full', className)} data-showcase-loaded={loaded ? '1' : '0'}>
      <ShowcaseDeck images={images} holdMs={holdMs} />
    </div>
  );
}

export default ShowcaseStage;
