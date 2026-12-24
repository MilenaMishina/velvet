'use client';

/**
 * ShowcaseDeck — the "Image showcase" landing stage (admin: Settings → Landing page → Image showcase).
 *
 * Instead of the 3D host, the right side of the hero plays a kinetic photo deck:
 *  • a new card CRASHES in from an angle (overshoot + settle + slight camera push),
 *  • holds on the portrait for a beat,
 *  • then it's SHREDDED — eight angled paper strips tear off and fly away with gravity,
 *    each strip on its own tiny delay,
 *  • while the strips are still in the air the NEXT card crashes in over them.
 *
 * Pure CSS 3D transforms (no WebGL, no canvas): every strip is a background-position
 * window over the same image, so slicing costs nothing extra to decode.
 * Respects prefers-reduced-motion (cross-fades only), pauses off-screen / hidden tab,
 * and supports ← / → keys or the on-deck arrows.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface ShowcaseDeckProps {
  images: string[];
  /** Milliseconds a card stays intact before it starts shredding. */
  holdMs?: number;
  className?: string;
  onIndexChange?: (index: number) => void;
}

const STRIPS = 8;
const SHRED_MS = 950;
const CRASH_MS = 700;
// Directions: where the shred strips fly TO. The next card crashes in from the opposite side.
const DIRS = ['diagRight', 'diagLeft', 'right', 'left', 'upRight', 'downRight', 'upLeft', 'downLeft'] as const;
type Dir = (typeof DIRS)[number];
const ANGLES = [-8, 6, -5, 9, -10, 7, -6, 4, -9, 5, -4, 8];

interface CardItem { key: number; src: string; index: number; angle: number; dir: Dir; state: 'in' | 'shred'; }

export function ShowcaseDeck({ images, holdMs = 3300, className, onIndexChange }: ShowcaseDeckProps) {
  const list = useMemo(() => images.filter(Boolean), [images]);
  const [cards, setCards] = useState<CardItem[]>([]);
  const cursor = useRef(0);
  const keySeq = useRef(1);
  const timers = useRef<number[]>([]);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(false);
  const reduceRef = useRef(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const clearTimers = () => { for (const t of timers.current) window.clearTimeout(t); timers.current = []; };
  const later = (fn: () => void, ms: number) => { const t = window.setTimeout(fn, ms); timers.current.push(t); return t; };

  const nextCard = useCallback((): CardItem | null => {
    if (!list.length) return null;
    const idx = cursor.current % list.length;
    const loop = Math.floor(cursor.current / list.length);
    const src = list[idx]!;
    const angle = ANGLES[(idx + loop * 5) % ANGLES.length]!;
    const dir = DIRS[(idx + loop * 3) % DIRS.length]!;
    cursor.current += 1;
    return { key: keySeq.current++, src, index: idx, angle, dir, state: 'in' };
  }, [list]);

  const runCycle = useCallback(() => {
    if (pausedRef.current) return;
    const card = nextCard();
    if (!card) return;
    setActiveIdx(card.index);
    onIndexChange?.(card.index);
    setCards((prev) => [...prev.filter((c) => c.state === 'in').slice(-1), card]);
    // Shred it.
    later(() => setCards((prev) => prev.map((c) => (c.key === card.key ? { ...c, state: 'shred' } : c))), CRASH_MS + holdMs);
    // Remove its strips once they're gone.
    later(() => setCards((prev) => prev.filter((c) => c.key !== card.key)), CRASH_MS + holdMs + SHRED_MS);
    // Next card smashes in while the strips are still falling.
    later(() => runCycle(), CRASH_MS + holdMs + Math.round(SHRED_MS * 0.55));
  }, [holdMs, nextCard, onIndexChange]);

  const runRef = useRef(runCycle);
  useEffect(() => { runRef.current = runCycle; }, [runCycle]);
  const kick = useCallback(() => {
    clearTimers();
    setCards([]);
    pausedRef.current = false;
    runRef.current();
  }, []);

  useEffect(() => {
    reduceRef.current = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // kick() resets the stack — safe under React StrictMode's double-invoke in dev.
    kick();
    return clearTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pause for off-screen / hidden tab: freeze the cycle, resume with a fresh card.
  useEffect(() => {
    let idle = false;
    const apply = () => {
      const el = rootRef.current;
      let off = false;
      if (el) { const r = el.getBoundingClientRect(); off = r.bottom < 60 || r.top > window.innerHeight - 60; }
      const shouldPause = document.hidden || off;
      if (shouldPause && !idle) { idle = true; pausedRef.current = true; clearTimers(); }
      else if (!shouldPause && idle) { idle = false; kick(); }
    };
    document.addEventListener('visibilitychange', apply);
    window.addEventListener('scroll', apply, { passive: true });
    window.addEventListener('resize', apply);
    return () => { document.removeEventListener('visibilitychange', apply); window.removeEventListener('scroll', apply); window.removeEventListener('resize', apply); };
  }, [kick]);

  const jump = useCallback((delta: number) => {
    if (!list.length) return;
    if (delta > 0) { kick(); return; }
    // Back one: step the cursor back two so kick() lands on the previous photo.
    cursor.current = Math.max(0, cursor.current - 2);
    kick();
  }, [kick, list.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const el = rootRef.current; if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.bottom < 80 || r.top > window.innerHeight - 80) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      jump(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [jump]);

  const total = list.length;

  return (
    <div ref={rootRef} className={`showcase-deck ${className ?? ''}`} aria-label="Featured photo showcase" role="group">
      <div aria-hidden className="showcase-halo" />
      <div aria-hidden className="showcase-ring showcase-ring-a" />
      <div aria-hidden className="showcase-ring showcase-ring-b" />

      <div className="showcase-stack">
        {cards.map((c) => (c.state === 'shred'
          ? <ShredCard key={`s-${c.key}`} card={c} />
          : <CrashCard key={`c-${c.key}`} card={c} />))}
      </div>

      <div className="showcase-ui">
        <div className="showcase-count" aria-live="polite">
          <span className="showcase-count-now">{String(activeIdx + 1).padStart(2, '0')}</span>
          <span className="showcase-count-sep">/</span>
          <span className="showcase-count-total">{String(Math.max(1, total)).padStart(2, '0')}</span>
        </div>
        <div className="showcase-btns">
          <button type="button" aria-label="Previous photo" onClick={() => jump(-1)} className="showcase-btn">‹</button>
          <button type="button" aria-label="Next photo" onClick={() => jump(1)} className="showcase-btn">›</button>
        </div>
      </div>

      <div className="showcase-pips" aria-hidden>
        {list.map((_, i) => <span key={i} className={`showcase-pip ${i === activeIdx ? 'is-on' : ''}`} />)}
      </div>
    </div>
  );
}

/* ── One card crashing in ─────────────────────────────────────────────────── */

function CrashCard({ card }: { card: CardItem }) {
  const [settled, setSettled] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setSettled(true), CRASH_MS); return () => window.clearTimeout(t); }, []);
  return (
    <div className={`showcase-card is-crash dir-${card.dir}`} data-settled={settled ? '1' : '0'} style={{ ['--angle' as string]: `${card.angle}deg`, ['--src' as string]: `url(${card.src})` }}>
      <div className="showcase-card-inner" />
      <div className="showcase-card-gloss" aria-hidden />
      <div className="showcase-card-vignette" aria-hidden />
    </div>
  );
}

/* ── One card tearing into strips ─────────────────────────────────────────── */

function ShredCard({ card }: { card: CardItem }) {
  return (
    <div className={`showcase-card is-shred dir-${card.dir}`} style={{ ['--angle' as string]: `${card.angle}deg`, ['--src' as string]: `url(${card.src})` }}>
      {Array.from({ length: STRIPS }, (_, i) => {
        const p = i / (STRIPS - 1); // 0..1 maps to background-position-y for size 100% × STRIPS*100%
        return (
          <div key={i} className="showcase-strip" style={{
            ['--i' as string]: String(i),
            ['--n' as string]: String(STRIPS),
            ['--p' as string]: p.toFixed(4),
            top: `${(i / STRIPS) * 100}%`,
            height: `${100 / STRIPS + 0.6}%`,
          }} />
        );
      })}
    </div>
  );
}

export default ShowcaseDeck;
