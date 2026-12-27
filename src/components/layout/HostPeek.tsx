'use client';

/**
 * HostPeek — the Velvet host characters used around the site.
 *
 * One host at a time, staged like a poster: a single full-height figure on a
 * spotlight with a colour aura, a rim glow, a slow breath/tilt, a glint that
 * sweeps across her silhouette, a floor glow, drifting embers, and a soft
 * pointer parallax. Used by AuthScene (login / signup / admin login) and the
 * footer band. All motion is CSS; reduced-motion is respected.
 */
import { useEffect, useRef } from 'react';
import Link from 'next/link';

import { cn } from '@/lib/utils';

export type HostKey = 'belle' | 'kitty' | 'girl_1' | 'girl_2' | 'girl_3' | 'girl_4' | 'girl_5' | 'girl1' | 'gir1X2' | 'girl3X2' | 'girl';

interface HostMeta { src: string; name: string; aspect: number; accent: string; accent2: string }

/** accent / accent2 are "R G B" triplets so CSS can build rgb(var(--a) / alpha). */
export const HOSTS: Record<HostKey, HostMeta> = {
  belle:   { src: '/assets/girls/belle.webp',   name: 'Belle',      aspect: 900 / 792,  accent: '255 61 127',  accent2: '255 169 77' },
  kitty:   { src: '/assets/girls/kitty.webp',   name: 'Kitty',      aspect: 796 / 900,  accent: '255 122 217', accent2: '192 168 255' },
  girl_1:  { src: '/assets/girls/girl_1.webp',  name: 'Girl 1',     aspect: 654 / 1022, accent: '255 159 77',  accent2: '255 61 127' },
  girl_2:  { src: '/assets/girls/girl_2.webp',  name: 'Girl 2',     aspect: 654 / 1022, accent: '255 77 109',  accent2: '255 176 122' },
  girl_3:  { src: '/assets/girls/girl_3.webp',  name: 'Girl 3',     aspect: 654 / 1022, accent: '255 143 61',  accent2: '255 61 127' },
  girl_4:  { src: '/assets/girls/girl_4.webp',  name: 'Girl 4',     aspect: 654 / 1022, accent: '255 143 200', accent2: '192 168 255' },
  girl_5:  { src: '/assets/girls/girl_5.webp',  name: 'Girl 5',     aspect: 654 / 1022, accent: '255 209 102', accent2: '255 159 77' },
  girl1:   { src: '/assets/girls/girl1.webp',   name: 'Girl 1',     aspect: 513 / 964,  accent: '255 122 217', accent2: '255 169 77' },
  gir1X2:  { src: '/assets/girls/gir1X2.webp',  name: 'Girl 1',     aspect: 693 / 1100, accent: '255 159 77',  accent2: '255 61 127' },
  girl3X2: { src: '/assets/girls/girl3X2.webp', name: 'Girl 3',     aspect: 639 / 1100, accent: '255 143 61',  accent2: '255 61 127' },
  girl:    { src: '/assets/girls/girl.webp',    name: 'Velvet girl', aspect: 547 / 976, accent: '255 61 127',  accent2: '255 169 77' },
};

/* Drifting embers around the figure — deterministic so SSR and client agree. */
const EMBERS = [
  { x: 16, d: 7.5, s: 3, delay: -1.2, o: 0.7 },
  { x: 30, d: 9.4, s: 2, delay: -4.1, o: 0.55 },
  { x: 44, d: 6.8, s: 4, delay: -2.6, o: 0.45 },
  { x: 58, d: 10.2, s: 2, delay: -6.3, o: 0.7 },
  { x: 72, d: 8.1, s: 3, delay: -3.4, o: 0.6 },
  { x: 84, d: 11.0, s: 2, delay: -7.7, o: 0.5 },
  { x: 24, d: 12.4, s: 2, delay: -8.9, o: 0.4 },
  { x: 66, d: 9.8, s: 4, delay: -5.2, o: 0.35 },
  { x: 50, d: 13.2, s: 1.5, delay: -0.6, o: 0.65 },
];

interface AuthSceneProps {
  host: HostKey;
  /** The host's one-liner, shown in a speech chip beside her (desktop). */
  line?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * AuthScene — full-viewport split layout for the auth pages:
 *  left: the form (children, on a glass panel); right: ONE host, full height,
 *  with a colour aura / spotlight / glint and pointer parallax.
 */
export function AuthScene({ host, line, children, className }: AuthSceneProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const h = HOSTS[host];

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    let tx = 0, ty = 0;
    const apply = () => {
      raf = 0;
      el.style.setProperty('--mx', tx.toFixed(3));
      el.style.setProperty('--my', ty.toFixed(3));
    };
    const onMove = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth - 0.5) * 2;   // -1..1
      ty = (e.clientY / window.innerHeight - 0.5) * 2;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const onLeave = () => { tx = 0; ty = 0; if (!raf) raf = requestAnimationFrame(apply); };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    return () => { window.removeEventListener('pointermove', onMove); document.removeEventListener('pointerleave', onLeave); if (raf) cancelAnimationFrame(raf); };
  }, []);

  return (
    <div ref={rootRef} className={cn('auth-scene relative isolate overflow-hidden', className)}>
      {/* ambient backdrop: spotlight + faint grid so the dark side isn't empty */}
      <div aria-hidden className="auth-ambient pointer-events-none absolute inset-0">
        <div className="auth-grid" />
        <div className="auth-spot" style={{ ['--a' as string]: h.accent, ['--b' as string]: h.accent2 }} />
      </div>

      {/* the host — one figure, full-bleed right */}
      <div aria-hidden className="auth-stage" style={{ aspectRatio: `${h.aspect}`, ['--a' as string]: h.accent, ['--b' as string]: h.accent2 }}>
        <div className="auth-stage-inner">
          <div className="auth-aura" />
          <div className="auth-poster" />
          <div className="auth-floor" />
          <div className="auth-pedestal" />
          {EMBERS.map((e, i) => (
            <span key={i} className="auth-ember" style={{
              left: `${e.x}%`, width: `${e.s}px`, height: `${e.s}px`,
              ['--ed' as string]: `${e.d}s`, ['--edl' as string]: `${e.delay}s`, ['--eo' as string]: String(e.o),
            }} />
          ))}
          <img src={h.src} alt="" draggable={false} className="auth-host" />
          {/* silhouetted glint sweep */}
          <span className="auth-glint" style={{ WebkitMaskImage: `url(${h.src})`, maskImage: `url(${h.src})` }} />
          {/* rim light: a blurred silhouette copy behind her, tinted with the accent */}
          <span className="auth-rim" style={{ WebkitMaskImage: `url(${h.src})`, maskImage: `url(${h.src})` }} />
        </div>
        {line ? (
          <div className="auth-chip">
            <span className="inline-block size-1.5 shrink-0 rounded-full" style={{ background: `rgb(${h.accent})` }} />
            <span>{line}</span>
          </div>
        ) : null}
      </div>

      {/* readability scrim: solid on the form side, clear before the host */}
      <div aria-hidden className="auth-scrim pointer-events-none absolute inset-0" />

      {/* content column */}
      <div className="relative z-10 mx-auto grid min-h-[calc(100vh-4rem)] w-full max-w-[1560px] items-center px-4 py-10 sm:px-6 lg:grid-cols-2 lg:px-10 xl:px-14">
        <div className="flex w-full justify-center lg:justify-start">{children}</div>
      </div>
    </div>
  );
}

/**
 * HostFooterBand — the single-figure closing band at the foot of every page.
 */
export function HostFooterBand() {
  const h = HOSTS.belle;
  return (
    <section className="relative mt-12 overflow-hidden border-t border-line">
      <div className="relative mx-auto flex min-h-[19rem] max-w-[1720px] items-end justify-between gap-4 px-4 sm:min-h-[20rem] sm:px-6 lg:px-8">
        <div className="relative z-10 max-w-xl self-center py-10 sm:py-12">
          <p className="font-display text-[1.9rem] font-extrabold leading-[0.98] tracking-[-0.045em] sm:text-5xl">
            The night is <span className="signal-text bg-[length:200%_auto] animate-[brandSheen_7s_ease-in-out_infinite]">still young.</span>
          </p>
          <p className="mt-3 max-w-md text-sm text-foreground-muted">
            Create a free account to like posts, save your favourites and pick up right where you left off.
          </p>
          <Link href="/signup" className="signal-gradient mt-6 inline-flex items-center rounded-pill px-6 py-3 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
            Join Velvet
          </Link>
        </div>

        {/* mobile: host is a backdrop behind the copy on the right; sm+: sits at the right of the flex row */}
        <div
          aria-hidden
          className="footer-host-wrap pointer-events-none absolute bottom-0 right-0 z-0 h-[15rem] w-[min(62vw,20rem)] sm:relative sm:z-auto sm:h-[19rem] sm:w-[min(40vw,24rem)] lg:h-[21rem]"
          style={{ ['--a' as string]: h.accent, ['--b' as string]: h.accent2 }}
        >
          <span className="footer-poster" />
          <span className="footer-pedestal" />
          <span className="auth-aura auth-aura-soft" />
          <img src={h.src} alt="" draggable={false} loading="lazy" decoding="async" className="footer-host relative z-[2] h-full w-full object-contain object-bottom" />
          <span className="auth-glint" style={{ WebkitMaskImage: `url(${h.src})`, maskImage: `url(${h.src})` }} />
        </div>

      </div>
      {/* fade the very bottom of the figure into the page */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-background to-transparent" />
    </section>
  );
}
