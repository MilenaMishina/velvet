'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface PhotoGalleryProps {
  photos: string[];
  title: string;
  /** Heading shown above the grid (hidden when empty). */
  heading?: string;
  /** Compact grid for the extra photos under a video (fewer columns). */
  compact?: boolean;
}

/**
 * Photo grid for gallery posts and the extra photos of mixed posts.
 * Click opens a lightbox with keyboard arrows / Escape and prev-next controls.
 */
export function PhotoGallery({ photos, title, heading, compact }: PhotoGalleryProps) {
  const [open, setOpen] = useState<number | null>(null);
  const count = photos.length;

  const close = useCallback(() => setOpen(null), []);
  const step = useCallback((delta: number) => {
    setOpen((i) => (i == null ? i : (i + delta + count) % count));
  }, [count]);

  useEffect(() => {
    if (open == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, close, step]);

  if (count === 0) return null;

  return (
    <section aria-label={heading || 'Photos'}>
      {heading ? (
        <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-extrabold tracking-[-0.02em]">
          {heading}
          <span className="rounded-pill border border-line px-2 py-0.5 text-[0.65rem] font-bold text-foreground-subtle">{count}</span>
        </h2>
      ) : null}
      <div className={cn('grid gap-2.5', compact ? 'grid-cols-3 sm:grid-cols-4 lg:grid-cols-5' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4')}>
        {photos.map((src, i) => (
          <button
            key={`${src}-${i}`}
            type="button"
            onClick={() => setOpen(i)}
            aria-label={`Open photo ${i + 1} of ${count}`}
            className={cn('group relative block overflow-hidden rounded-card border border-line bg-surface-sunken card-lift focus-visible:ring-2 focus-visible:ring-primary', compact ? 'aspect-square' : 'aspect-[3/4]')}
          >
            <img
              src={src}
              alt={`${title} — photo ${i + 1}`}
              loading={i < 4 ? 'eager' : 'lazy'}
              decoding="async"
              className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            />
            <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/0 opacity-0 transition-all duration-300 group-hover:bg-black/25 group-hover:opacity-100">
              <span className="grid size-9 place-items-center rounded-full bg-black/70 text-white backdrop-blur-sm"><Expand className="size-4" aria-hidden /></span>
            </span>
            <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[0.62rem] font-bold tabular-nums text-white/90">
              {i + 1}/{count}
            </span>
          </button>
        ))}
      </div>

      {open != null ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${title} — photo viewer`}
          className="fixed inset-0 z-[80] flex flex-col bg-black/95 backdrop-blur-sm animate-fade-in"
          onClick={close}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-white/90 sm:px-6">
            <p className="min-w-0 truncate text-xs font-semibold sm:text-sm">{title}</p>
            <span className="shrink-0 text-xs font-bold tabular-nums text-white/70">{open + 1} / {count}</span>
            <button type="button" onClick={close} aria-label="Close photo viewer" className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20">
              <X className="size-5" aria-hidden />
            </button>
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4 sm:px-16">
            {count > 1 ? (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); step(-1); }}
                aria-label="Previous photo"
                className="absolute left-2 z-10 grid size-11 place-items-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/85 sm:left-4"
              >
                <ChevronLeft className="size-6" aria-hidden />
              </button>
            ) : null}
            <img
              src={photos[open]}
              alt={`${title} — photo ${open + 1}`}
              onClick={(e) => e.stopPropagation()}
              className="max-h-full max-w-full select-none rounded-lg object-contain shadow-2xl"
            />
            {count > 1 ? (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); step(1); }}
                aria-label="Next photo"
                className="absolute right-2 z-10 grid size-11 place-items-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/85 sm:right-4"
              >
                <ChevronRight className="size-6" aria-hidden />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
