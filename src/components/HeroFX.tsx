'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, MessageCircle, Play, Sparkles, TrendingUp } from 'lucide-react';

import { formatCompactNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

const LiveHost = dynamic(() => import('@/components/live-host/LiveHost').then((m) => m.LiveHost), {
  ssr: false,
  loading: () => (
    <div className="grid size-full place-items-center">
      <span className="size-10 animate-spin rounded-full border-2 border-primary/30 border-t-primary" aria-hidden />
    </div>
  ),
});

const ShowcaseStage = dynamic(() => import('@/components/showcase/ShowcaseStage').then((m) => m.ShowcaseStage), {
  ssr: false,
  loading: () => (
    <div className="grid size-full place-items-center">
      <span className="size-10 animate-spin rounded-full border-2 border-primary/30 border-t-primary" aria-hidden />
    </div>
  ),
});

interface HeroProps {
  stats: { posts: number; videos: number; sites: number; today: number };
  houses: Array<{ id: string; name: string; accent: string; accent2: string }>;
  featured?: Array<{ id: string; title: string; thumb: string | null }>;
  /** 'live3d' = the VRM host + companion chat; 'showcase' = kinetic photo deck, no 3D, no chat. */
  landingMode?: 'live3d' | 'showcase';
}

const TAGLINES = [
  'Every house. One velvet index.',
  'Fresh drops from the sources you follow.',
  'Tonight’s picks, ranked by what people actually watch.',
  'Eight thousand posts. Zero clutter.',
];

/**
 * Homepage hero — a living stage.
 *  • Left: headline, rotating tagline, CTAs, live stats.
 *  • Right: the live 3D host (VRM + hand-keyed motion pack). She breathes, blinks and
 *    follows your cursor; click her to play, hold & drag to bend her back/forward.
 *  • Behind: aurora shader, morphing blobs, grid, grain and parallax floaters.
 */
export function HeroFX({ stats, houses, featured = [], landingMode = 'live3d' }: HeroProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [tagline, setTagline] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [hostReady, setHostReady] = useState(false);
  const showcase = landingMode === 'showcase';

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
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-background to-transparent" />
      </div>

      <div className="mx-auto grid max-w-[1720px] items-stretch gap-4 px-4 pb-10 pt-8 sm:px-6 sm:pt-10 lg:min-h-[calc(100vh-4rem)] lg:grid-cols-[1.02fr_0.98fr] lg:gap-0 lg:px-8 lg:pb-0 lg:pt-0">
        {/* ── Copy column ──────────────────────────────────────────────────── */}
        <div className="relative z-10 flex flex-col justify-center py-2 lg:py-16">
          <p className={`inline-flex w-fit items-center gap-2 rounded-pill border border-primary/30 bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-foreground-muted backdrop-blur-sm ${mounted ? 'animate-fade-up' : 'opacity-0'}`}>
            <span className="relative flex size-2" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-70" />
              <span className="relative inline-flex size-2 rounded-full bg-primary" />
            </span>
            {formatCompactNumber(stats.posts)} posts · {formatCompactNumber(stats.videos)} videos · {stats.sites} houses
          </p>

          <h1 id="hero-heading" className={`mt-5 font-display text-[2.65rem] font-extrabold leading-[0.95] tracking-[-0.05em] sm:text-6xl xl:text-[4.6rem] ${mounted ? 'animate-fade-up' : 'opacity-0'}`} style={{ animationDelay: '80ms' }}>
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

          <p className={`mt-4 max-w-md text-sm leading-relaxed text-foreground-muted ${mounted ? 'animate-fade-up' : 'opacity-0'}`} style={{ animationDelay: '200ms' }}>
            {showcase ? (
              <>Tonight’s spotlight — a living wall of covers that crash in and tear away, one after another. Step through the deck or let it play.</>
            ) : (
              <>Meet <span className="font-bold text-foreground">Belle</span> — your live 3D host. She’s not a picture: tap her to play,
              hold &amp; drag to bend her back or forward, then ask her what to watch tonight.</>
            )}
          </p>

          <div className={`mt-6 flex flex-wrap items-center gap-3 ${mounted ? 'animate-fade-up' : 'opacity-0'}`} style={{ animationDelay: '240ms' }}>
            <Link href="#houses" className="signal-gradient group inline-flex items-center gap-2 rounded-pill px-6 py-3 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
              <Sparkles className="size-4 transition-transform group-hover:rotate-12" aria-hidden />
              Explore the houses
            </Link>
            {!showcase ? (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('velvet:open-chat'))}
                className="inline-flex items-center gap-2 rounded-pill border border-primary/45 bg-primary/10 px-6 py-3 text-sm font-bold text-foreground backdrop-blur-sm transition-colors hover:border-primary hover:text-primary"
              >
                <MessageCircle className="size-4 text-primary" aria-hidden /> Talk to Belle
              </button>
            ) : null}
            <Link href="/trending" className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface/70 px-6 py-3 text-sm font-bold text-foreground backdrop-blur-sm transition-colors hover:border-primary/60 hover:text-primary">
              <TrendingUp className="size-4" aria-hidden /> Trending today
            </Link>
            <Link href="/random" prefetch={false} className="inline-flex items-center gap-2 rounded-pill px-4 py-3 text-sm font-bold text-foreground-muted transition-colors hover:text-primary">
              <Play className="size-4" aria-hidden /> Surprise me
            </Link>
          </div>

          {/* Mini stats strip */}
          <dl className={`mt-8 grid max-w-lg grid-cols-3 gap-3 ${mounted ? 'animate-fade-up' : 'opacity-0'}`} style={{ animationDelay: '320ms' }}>
            <div className="rounded-card border border-line bg-surface/60 px-4 py-3 backdrop-blur-sm">
              <dt className="text-[0.62rem] font-bold uppercase tracking-[0.12em] text-foreground-muted">Posts indexed</dt>
              <dd className="mt-1 font-display text-2xl font-extrabold tabular-nums">{formatCompactNumber(stats.posts)}</dd>
            </div>
            <div className="rounded-card border border-line bg-surface/60 px-4 py-3 backdrop-blur-sm">
              <dt className="text-[0.62rem] font-bold uppercase tracking-[0.12em] text-foreground-muted">Videos</dt>
              <dd className="mt-1 font-display text-2xl font-extrabold tabular-nums">{formatCompactNumber(stats.videos)}</dd>
            </div>
            <div className="rounded-card border border-line bg-surface/60 px-4 py-3 backdrop-blur-sm">
              <dt className="text-[0.62rem] font-bold uppercase tracking-[0.12em] text-foreground-muted">Last 24 hours</dt>
              <dd className="mt-1 font-display text-2xl font-extrabold tabular-nums text-primary">+{formatCompactNumber(stats.today)}</dd>
            </div>
          </dl>
        </div>

        {/* ── Stage (3D host or showcase deck) ─────────────────────────────── */}
        <div className="relative -mx-4 min-h-[26rem] sm:mx-0 sm:min-h-[32rem] lg:mx-0 lg:min-h-[38rem]">
          {/* halo + parallax floaters BEHIND the canvas (canvas is transparent).
              In showcase mode the deck owns the stage, so the floaters/chips are hidden. */}
          <div aria-hidden className={cn('pointer-events-none absolute inset-0 overflow-hidden', showcase && 'hidden')}>
            <div className="parallax-layer absolute left-1/2 top-1/2 h-[min(78%,30rem)] w-[min(90%,30rem)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,hsl(345_94%_58%/0.34),hsl(278_88%_60%/0.16)_45%,transparent_68%)] blur-2xl" style={{ ['--depth' as string]: 10 }} />
            <div className="parallax-layer absolute left-[6%] top-[12%] z-10 h-14 w-14 rounded-2xl border border-primary/40 bg-primary/10 backdrop-blur-md sm:h-16 sm:w-16" style={{ ['--depth' as string]: 46, animation: 'floatY 7s ease-in-out infinite' }} />
            <div className="parallax-layer absolute right-[8%] top-[22%] z-10 h-9 w-9 rotate-12 rounded-full border border-accent/50 bg-accent/15 backdrop-blur-md" style={{ ['--depth' as string]: 62, animation: 'floatY 9s ease-in-out infinite', animationDelay: '-2s' }} />
            <div className="parallax-layer absolute bottom-[16%] left-[10%] z-10 h-6 w-6 -rotate-12 rounded-lg border border-brass/50 bg-brass/15 backdrop-blur-md" style={{ ['--depth' as string]: 54, animation: 'floatY 8s ease-in-out infinite', animationDelay: '-4s' }} />
            {/* House chips orbiting the stage */}
            <div className="parallax-layer absolute right-[4%] top-[8%] z-10 hidden flex-col items-end gap-2 sm:flex" style={{ ['--depth' as string]: 18 }}>
              {houses.slice(0, 3).map((h, i) => (
                <span key={h.id} className="flex items-center gap-2 rounded-pill border border-line bg-surface/75 px-3 py-1.5 text-[0.68rem] font-bold text-foreground shadow-card backdrop-blur-md" style={{ animation: `floatY ${6 + i}s ease-in-out infinite`, animationDelay: `${i * -1.4}s` }}>
                  <span className="size-2 rounded-full" style={{ background: `linear-gradient(120deg, ${h.accent}, ${h.accent2})` }} />
                  {h.name}
                </span>
              ))}
            </div>
            {featured[0] ? (
              <Link href={`/watch/${featured[0].id}`} className="parallax-layer group absolute bottom-[8%] left-[2%] z-10 hidden w-[132px] overflow-hidden rounded-card border border-line bg-surface/80 p-2 shadow-lifted backdrop-blur-md 2xl:block" style={{ ['--depth' as string]: 34 }}>
                <div className="relative aspect-[3/4] overflow-hidden rounded-lg bg-surface-sunken">
                  {featured[0].thumb ? <img src={featured[0].thumb} alt="" className="size-full object-cover transition-transform duration-700 group-hover:scale-105" loading="eager" /> : null}
                  <span className="absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-white">Pick of the night</span>
                </div>
                <p className="mt-2 line-clamp-2 text-[0.72rem] font-semibold leading-snug text-foreground">{featured[0].title}</p>
              </Link>
            ) : null}
          </div>

          {/* The stage: live 3D host (transparent canvas over the aurora) OR the kinetic photo deck. */}
          {showcase ? (
            <div className="relative z-[5] h-full min-h-[26rem] w-full sm:min-h-[32rem] lg:min-h-[38rem]">
              <ShowcaseStage />
            </div>
          ) : (
            <div className={`relative z-[5] h-full min-h-[26rem] w-full transition-opacity duration-700 sm:min-h-[32rem] lg:min-h-[38rem] ${hostReady ? 'opacity-100' : 'opacity-0'}`}>
              <LiveHost onStateChange={(s) => setHostReady(s === 'ready')} />
            </div>
          )}

          {/* Scroll cue */}
          <div aria-hidden className="pointer-events-none absolute bottom-1 left-1/2 z-20 hidden -translate-x-1/2 flex-col items-center gap-1 text-[0.62rem] font-bold uppercase tracking-[0.18em] text-foreground-subtle lg:flex">
            Scroll
            <ArrowDown className="size-3.5 animate-bounce" />
          </div>
        </div>
      </div>

      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent" />
    </section>
  );
}
