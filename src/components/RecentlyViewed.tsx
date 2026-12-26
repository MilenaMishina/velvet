'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { History, X } from 'lucide-react';

const KEY = 'velvet:recent';
const MAX_ITEMS = 12;

export interface RecentPost {
  id: string;
  title: string;
  cover: string | null;
  siteName: string;
  accent: string;
  aspect: number;
  at: number;
}

function readRecent(): RecentPost[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(parsed) ? (parsed as RecentPost[]).filter((p) => p && typeof p.id === 'string' && typeof p.title === 'string') : [];
  } catch { return []; }
}

/** Mounted on the watch page: records the post the member opened (stored in this browser only). */
export function WatchMemory({ post }: { post: { id: string; title: string; cover: string | null; siteName: string; accent: string; aspect: number } }) {
  useEffect(() => {
    try {
      const next: RecentPost[] = [
        { ...post, at: Date.now() },
        ...readRecent().filter((p) => p.id !== post.id),
      ].slice(0, MAX_ITEMS);
      localStorage.setItem(KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('velvet:recent'));
    } catch { /* storage blocked */ }
  }, [post]);
  return null;
}

/** "Pick up where you left off" rail — the last posts opened in this browser. */
export function RecentlyViewed() {
  const [items, setItems] = useState<RecentPost[]>([]);

  useEffect(() => {
    const load = () => setItems(readRecent());
    load();
    window.addEventListener('velvet:recent', load);
    window.addEventListener('storage', load);
    return () => { window.removeEventListener('velvet:recent', load); window.removeEventListener('storage', load); };
  }, []);

  const clear = () => {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    setItems([]);
  };

  if (items.length === 0) return null;

  return (
    <section aria-labelledby="recent-heading" className="mt-10 first:mt-2">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 id="recent-heading" className="inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-[-0.02em] sm:text-2xl">
            <History className="size-4.5 text-primary" aria-hidden /> Pick up where you left off
          </h2>
          <p className="mt-0.5 text-xs text-foreground-muted sm:text-sm">The last posts you opened on this device.</p>
        </div>
        <button type="button" onClick={clear} className="inline-flex shrink-0 items-center gap-1 rounded-pill border border-line px-3 py-1.5 text-[0.68rem] font-bold text-foreground-subtle transition-colors hover:border-primary/50 hover:text-foreground">
          <X className="size-3" aria-hidden /> Clear
        </button>
      </div>
      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        {items.map((p) => {
          const aspect = p.aspect > 0.4 && p.aspect < 1.8 ? p.aspect : 0.75;
          return (
            <Link key={p.id} href={`/watch/${p.id}`} className="group/card relative w-[9.5rem] shrink-0 snap-start sm:w-[10.5rem]">
              <span className="relative block w-full overflow-hidden rounded-card bg-surface-sunken ring-1 ring-white/[0.05] card-lift">
                <span style={{ aspectRatio: String(aspect) }} className="relative block w-full">
                  {p.cover ? (
                    <img src={p.cover} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover transition-transform duration-[600ms] ease-out group-hover/card:scale-[1.05]" />
                  ) : (
                    <span className="absolute inset-0 grid place-items-center bg-gradient-to-br from-surface-raised to-surface-sunken p-3 text-center text-[0.68rem] font-medium text-foreground-subtle"><span className="line-clamp-3">{p.title}</span></span>
                  )}
                  <span aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                  <span className="absolute left-2 top-2 max-w-[72%] truncate rounded-md px-1.5 py-0.5 text-[0.55rem] font-extrabold uppercase tracking-[0.08em] text-white" style={{ background: `${p.accent || '#FF3D7F'}cc` }}>{p.siteName}</span>
                </span>
              </span>
              <span className="mt-1.5 line-clamp-2 block px-0.5 text-[0.78rem] font-semibold leading-snug transition-colors group-hover/card:text-primary">{p.title}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
