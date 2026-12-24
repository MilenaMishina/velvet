'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, Flame, Play, Sparkles, TrendingUp } from 'lucide-react';

import { formatCompactNumber } from '@/lib/format';

interface HeroProps {
  stats: { posts: number; videos: number; sites: number; today: number };
  houses: Array<{ id: string; name: string; accent: string; accent2: string }>;
  featured?: Array<{ id: string; title: string; thumb: string | null }>;
}

const TAGLINES = [
  'Every house. One velvet index.',
  'Fresh drops from the sources you follow.',
  'Tonight’s picks, ranked by what people actually watch.',
  'Eight thousand posts. Zero clutter.',
];

/**
 * Homepage hero — a living stage:
 *  • animated aurora + shader vignette backdrop (pure CSS gradients)
 *  • Belle (red-latex host) and friends as parallax layers driven by pointer + scroll
 *  • rotating tagline, count-up stats and staggered entrance
 */
export function HeroFX({ stats, houses, featured = [] }: HeroProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [tagline, setTagline] = useState(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const id = setInterval(() => setTagline((i) => (i + 1) % TAGLINES.length), 3800);
    return () => clearInterval(id);
  }, []);

  // Pointer + scroll parallax: writes --px / --py (-1..1) on the stage root; children use .parallax-layer with --depth.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    let raf = 0;
    let tx = 0, ty = 0, cx = 0, cy = 0;
    const apply = () => {
      cx += (tx - cx) * 0.08;
      cy += (ty - cy) * 0.08;
      el.style.setProperty('--px', cx.toFixed(3));
      el.style.setProperty('--py', cy.toFixed(3));
      if (Math.abs(tx - cx) > 0.002 || Math.abs(ty - cy) > 0.002) raf = requestAnimationFrame(apply);
      else raf = 0;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(apply); };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width) * 2 - 1;
      ty = ((e.clientY - r.top) / r.height) * 2 - 1;
      kick();
    };
    const onLeave = () => { tx = 0; ty = 0; kick(); };
    const onScroll = () => {
      const r = el.getBoundingClientRect();
      const p = Math.max(-1, Math.min(1, (window.scrollY) / Math.max(1, r.height)));
      el.style.setProperty('--scroll', p.toFixed(3));
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section ref={stageRef} aria-labelledby="hero-heading" className="hero-stage relative isolate overflow-hidden">
      {/* ── Shader backdrop ───────────────────────────────────────────────── */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="hero-aurora absolute inset-0" />
        <div className="hero-blob hero-blob-a parallax-layer" style={{ ['--depth' as string]: 26 }} />
        <div className="hero-blob hero-blob-b parallax-layer" style={{ ['--depth' as string]: 40 }} />
        <div className="hero-blob hero-blob-c parallax-layer" style={{ ['--depth' as string]: 18 }} />
        <div className="hero-grid absolute inset-0" />
        <div className="hero-noise absolute inset-0" />
        {/* bottom fade into the page background */}
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-background to-transparent" />
      </div>

      <div className="mx-auto grid max-w-[1720px] items-center gap-6 px-4 pb-14 pt-10 sm:px-6 sm:pt-14 lg:grid-cols-[1.08fr_0.92fr] lg:px-8 lg:pb-20">
        {/* ── Copy column ──────────────────────────────────────────────────── */}
        <div className="relative z-10">
          <p className={`inline-flex items-center gap-2 rounded-pill border border-primary/30 bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-foreground-muted backdrop-blur-sm ${mounted ? 'animate-fade-up' : 'opacity-0'}`}>
            <span className="relative flex size-2" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-70" />
              <span className="relative inline-flex size-2 rounded-full bg-primary" />
            </span>
            {formatCompactNumber(stats.posts)} posts · {formatCompactNumber(stats.videos)} videos · {stats.sites} houses
          </p>

          <h1 id="hero-heading" className={`mt-6 font-display text-[2.65rem] font-extrabold leading-[0.95] tracking-[-0.05em] sm:text-6xl lg:text-[4.6rem] ${mounted ? 'animate-fade-up' : 'opacity-0'}`} style={{ animationDelay: '80ms' }}>
            The after-hours
            <span className="block">
              <span className="signal-text bg-[length:200%_auto] animate-[brandSheen_7s_ease-in-out_infinite]">index</span>
              <span className="text-foreground-muted"> of the houses</span>
            </span>
            <span className="block text-foreground-muted">you follow.</span>
          </h1>

          <div className={`mt-5 h-6 overflow-hidden text-[0.98rem] text-foreground-muted sm:text-lg ${mounted ? 'animate-fade-up' : 'opacity-0'}`} style={{ animationDelay: '160ms' }}>
            {TAGLINES.map((line, i) => (
              <p key={line} className={`shimmer font-medium transition-all duration-700 ${i === tagline ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-6 opacity-0'}`} style={{ position: i === tagline ? 'relative' : 'absolute' }}>
                {line}
              </p>
            ))}
          </div>

          <div className={`mt-7 flex flex-wrap items-center gap-3 ${mounted ? 'animate-fade-up' : 'opacity-0'}`} style={{ animationDelay: '240ms' }}>
            <Link href="#houses" className="signal-gradient group inline-flex items-center gap-2 rounded-pill px-6 py-3 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
              <Sparkles className="size-4 transition-transform group-hover:rotate-12" aria-hidden />
              Explore the houses
            </Link>
            <Link href="/trending" className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface/70 px-6 py-3 text-sm font-bold text-foreground backdrop-blur-sm transition-colors hover:border-primary/60 hover:text-primary">
              <TrendingUp className="size-4" aria-hidden /> Trending today
            </Link>
            <Link href="/random" prefetch={false} className="inline-flex items-center gap-2 rounded-pill px-4 py-3 text-sm font-bold text-foreground-muted transition-colors hover:text-primary">
              <Play className="size-4" aria-hidden /> Surprise me
            </Link>
          </div>

          {/* Mini stats strip */}
          <dl className={`mt-9 grid max-w-lg grid-cols-3 gap-3 ${mounted ? 'animate-fade-up' : 'opacity-0'}`} style={{ animationDelay: '320ms' }}>
            <div className="rounded-card border border-line bg-surface/60 px-4 py-3 backdrop-blur-sm">
              <dt className="text-[0.62rem] font-bold uppercase tracking-[0.12em] text-foreground-subtle">Posts indexed</dt>
              <dd className="mt-1 font-display text-2xl font-extrabold tabular-nums">{formatCompactNumber(stats.posts)}</dd>
            </div>
            <div className="rounded-card border border-line bg-surface/60 px-4 py-3 backdrop-blur-sm">
              <dt className="text-[0.62rem] font-bold uppercase tracking-[0.12em] text-foreground-subtle">Videos</dt>
              <dd className="mt-1 font-display text-2xl font-extrabold tabular-nums">{formatCompactNumber(stats.videos)}</dd>
            </div>
            <div className="rounded-card border border-line bg-surface/60 px-4 py-3 backdrop-blur-sm">
              <dt className="text-[0.62rem] font-bold uppercase tracking-[0.12em] text-foreground-subtle">Last 24 hours</dt>
              <dd className="mt-1 font-display text-2xl font-extrabold tabular-nums text-primary">+{formatCompactNumber(stats.today)}</dd>
            </div>
          </dl>
        </div>

        {/* ── Character stage ──────────────────────────────────────────────── */}
        <div className="relative hidden min-h-[560px] lg:block" aria-hidden>
          {/* Halo behind Belle */}
          <div className="parallax-layer absolute right-[-6%] top-1/2 h-[520px] w-[520px] -translate-y-1/2 rounded-full bg-[radial-gradient(circle,hsl(345_94%_58%/0.42),transparent_62%)] blur-2xl" style={{ ['--depth' as string]: 10 }} />
          <div className="parallax-layer absolute right-[2%] top-[2%] z-20 h-[560px] w-[560px] select-none" style={{ ['--depth' as string]: -22 }}>
            <div className="absolute inset-0 animate-[floatY_7s_ease-in-out_infinite]">
              <img src="/assets/girls/belle.webp" alt="" draggable={false} className="size-full object-contain drop-shadow-[0_30px_60px_rgba(0,0,0,0.65)] contrast-[1.04] saturate-[1.08]" />
            </div>
          </div>
          {/* Floating mini cards: featured poster + kitty peek */}
          {featured[0] ? (
            <Link href={`/watch/${featured[0].id}`} className="parallax-layer group absolute left-0 top-[6%] z-30 block w-[170px] overflow-hidden rounded-card border border-line bg-surface/80 p-2 shadow-lifted backdrop-blur-md" style={{ ['--depth' as string]: 34 }}>
              <div className="relative aspect-[3/4] overflow-hidden rounded-lg bg-surface-sunken">
                {featured[0].thumb ? <img src={featured[0].thumb} alt="" className="size-full object-cover transition-transform duration-700 group-hover:scale-105" loading="eager" /> : null}
                <span className="absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-white">Pick of the night</span>
              </div>
              <p className="mt-2 line-clamp-2 text-[0.72rem] font-semibold leading-snug text-foreground">{featured[0].title}</p>
            </Link>
          ) : null}
          <div className="parallax-layer absolute bottom-[5%] left-[14%] z-10 h-[290px] w-[290px]" style={{ ['--depth' as string]: 46 }}>
            <div className="absolute inset-0 animate-[floatY_9s_ease-in-out_infinite] [animation-delay:-2.5s]">
              <img src="/assets/girls/kitty.webp" alt="" draggable={false} className="size-full object-contain opacity-90 drop-shadow-[0_20px_40px_rgba(0,0,0,0.6)]" />
            </div>
          </div>
          {/* House tags orbiting the stage */}
          <div className="parallax-layer absolute right-[-2%] top-[8%] z-30 flex flex-col gap-2" style={{ ['--depth' as string]: 18 }}>
            {houses.slice(0, 3).map((h, i) => (
              <span key={h.id} className="flex items-center gap-2 rounded-pill border border-line bg-surface/75 px-3 py-1.5 text-[0.68rem] font-bold text-foreground shadow-card backdrop-blur-md" style={{ animation: `floatY ${6 + i}s ease-in-out infinite`, animationDelay: `${i * -1.4}s` }}>
                <span className="size-2 rounded-full" style={{ background: `linear-gradient(120deg, ${h.accent}, ${h.accent2})` }} />
                {h.name}
              </span>
            ))}
          </div>
          {/* Scroll cue */}
          <div className="absolute bottom-0 left-1/2 z-30 -translate-x-1/2 flex flex-col items-center gap-1 text-[0.62rem] font-bold uppercase tracking-[0.18em] text-foreground-subtle">
            Scroll
            <ArrowDown className="size-3.5 animate-bounce" />
          </div>
        </div>
      </div>

      {/* Mobile hero visual: compact Belle strip so phones get the host too */}
      <div className="pointer-events-none absolute -right-6 bottom-0 z-0 h-[260px] w-[200px] opacity-80 lg:hidden" aria-hidden>
        <img src="/assets/girls/belle.webp" alt="" className="size-full object-contain object-bottom drop-shadow-[0_10px_30px_rgba(0,0,0,0.6)]" />
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent" aria-hidden />
    </section>
  );
}
