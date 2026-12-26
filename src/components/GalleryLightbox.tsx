'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

import type { GalleryItem } from '@/lib/queries';

/** Masonry gallery with a full-screen lightbox (click any photo; arrow keys step; Esc closes). */
export function GalleryLightbox({ items }: { items: GalleryItem[] }) {
  const [index, setIndex] = useState<number | null>(null);
  const close = useCallback(() => setIndex(null), []);
  const step = useCallback((dir: number) => {
    setIndex((cur) => (cur == null ? cur : (cur + dir + items.length) % items.length));
  }, [items.length]);

  useEffect(() => {
    if (index == null) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIndex(null);
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [index, step]);

  const active = index != null ? items[index] : null;

  return (
    <>
      <div className="mt-8 columns-2 gap-3 sm:columns-3 lg:columns-4 [&>*]:mb-3">
        {items.map((g, i) => (
          <figure key={g.id} className="group/g relative break-inside-avoid overflow-hidden rounded-card border border-line bg-surface">
            <button type="button" onClick={() => setIndex(i)} aria-label={`Open ${g.title || 'gallery photo'}`} className="block w-full cursor-zoom-in">
              <img src={g.imageUrl} alt={g.title || 'Gallery photo'} loading="lazy" className="w-full object-cover transition-transform duration-700 ease-out group-hover/g:scale-[1.03]" />
            </button>
            {g.title || g.caption ? (
              <figcaption className="p-3">
                {g.title ? <p className="text-sm font-semibold">{g.title}</p> : null}
                {g.caption ? <p className="mt-0.5 text-xs text-foreground-muted">{g.caption}</p> : null}
              </figcaption>
            ) : null}
          </figure>
        ))}
      </div>

      {active ? (
        <div role="dialog" aria-modal="true" aria-label={active.title || 'Gallery photo'} className="fixed inset-0 z-[95] flex flex-col items-center justify-center bg-black/92 p-3 backdrop-blur-md sm:p-8">
          <button type="button" aria-label="Close gallery" onClick={close} className="absolute inset-0 cursor-zoom-out" />
          <div className="lightbox-in relative z-10 flex max-h-full w-full max-w-5xl flex-col items-center">
            <img src={active.imageUrl} alt={active.title || 'Gallery photo'} className="max-h-[80vh] w-auto max-w-full rounded-xl object-contain shadow-[0_30px_120px_-20px_rgba(0,0,0,0.95)]" />
            {(active.title || active.caption) ? (
              <div className="mt-3 max-w-2xl text-center">
                {active.title ? <p className="font-display text-lg font-extrabold text-white">{active.title}</p> : null}
                {active.caption ? <p className="mt-0.5 text-sm text-white/70">{active.caption}</p> : null}
              </div>
            ) : null}
          </div>
          <span className="absolute right-3 top-3 z-20 rounded-pill bg-black/60 px-3 py-1 text-xs font-bold text-white/80 backdrop-blur-sm">{(index ?? 0) + 1} / {items.length}</span>
          <button type="button" onClick={close} aria-label="Close gallery" className="absolute right-3 top-12 z-20 grid size-10 place-items-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/90 sm:right-5 sm:top-5 sm:size-11">
            <X className="size-5" aria-hidden />
          </button>
          {items.length > 1 ? (
            <>
              <button type="button" onClick={() => step(-1)} aria-label="Previous photo" className="absolute left-2 top-1/2 z-20 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/90 sm:left-5">
                <ChevronLeft className="size-5" aria-hidden />
              </button>
              <button type="button" onClick={() => step(1)} aria-label="Next photo" className="absolute right-2 top-1/2 z-20 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/90 sm:right-5">
                <ChevronRight className="size-5" aria-hidden />
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
