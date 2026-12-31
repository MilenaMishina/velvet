'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

/**
 * Site-wide atmosphere: a thin scroll progress bar, a soft spotlight that follows
 * the pointer behind the content, film grain and a quick sheen on route changes.
 * Everything is pointer-transparent and pauses for reduced-motion visitors.
 */
export function AmbientFX() {
  const pathname = usePathname();
  const barRef = useRef<HTMLSpanElement | null>(null);

  // Route entrance: lift #main in once per navigation. The class is removed
  // after the animation so later DOM updates inside the page never re-trigger it.
  useEffect(() => {
    const main = document.getElementById('main');
    if (!main) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    main.classList.remove('page-enter');
    // Force a reflow so re-adding the class restarts the animation.
    void main.offsetWidth;
    main.classList.add('page-enter');
    const t = window.setTimeout(() => main.classList.remove('page-enter'), 520);
    return () => window.clearTimeout(t);
  }, [pathname]);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.max(0, Math.min(1, window.scrollY / max)) : 0;
      if (barRef.current) barRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (raf) cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    const el = document.documentElement;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (window.matchMedia('(hover: none)').matches) return;
    let raf = 0;
    let x = 50, y = 22;
    const apply = () => {
      raf = 0;
      el.style.setProperty('--aura-x', `${x.toFixed(2)}%`);
      el.style.setProperty('--aura-y', `${y.toFixed(2)}%`);
    };
    const onMove = (e: PointerEvent) => {
      x = (e.clientX / Math.max(1, window.innerWidth)) * 100;
      y = (e.clientY / Math.max(1, window.innerHeight)) * 100;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => { window.removeEventListener('pointermove', onMove); if (raf) cancelAnimationFrame(raf); };
  }, []);

  return (
    <>
      <span ref={barRef} aria-hidden className="scroll-progress" />
      <div aria-hidden className="ambient-aura" />
      <div aria-hidden className="ambient-grain" />
      <span key={pathname} aria-hidden className="route-flash" />
      <div aria-hidden className="cine-vignette" />
    </>
  );
}
