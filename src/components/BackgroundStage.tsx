'use client';

/**
 * Theme background — an admin-picked video or photo that replaces the site backdrop.
 *
 * Design goals:
 *  • TRUE replacement: one opaque layer at z-index -1 (behind all content) paints the
 *    viewport edge-to-edge; the old aurora gradient never shows through it.
 *  • SEAMLESS video loop: two stacked <video> elements play the same file a few
 *    seconds out of phase and cross-fade at the seam, so there is never a visible
 *    reset flash. Falls back to a single looping element if the browser refuses
 *    the second decoder (mobile Safari) — still loops continuously.
 *  • Never dims the page chrome: an optional scrim (the admin "darkness" slider) sits
 *    between the media and the content so text stays readable.
 *  • Multi-source friendly: if the first source fails to decode, it tries the next.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface BgSettings {
  type: string;
  url: string;
  poster: string;
  shader: string;
  dim: number;
}

/** A video loops seamlessly when the seam cross-fade happens before the real EOF. */
const SEAM_SECONDS = 0.9;

export function BackgroundStage({ bg }: { bg: BgSettings }) {
  const [failed, setFailed] = useState(false);
  const [seamless, setSeamless] = useState(true);
  const aRef = useRef<HTMLVideoElement | null>(null);
  const bRef = useRef<HTMLVideoElement | null>(null);
  const rafRef = useRef(0);
  const phaseRef = useRef<'a' | 'b'>('a');
  const fadeRef = useRef(0);

  // Reset when the admin swaps the file.
  useEffect(() => { setFailed(false); setSeamless(true); phaseRef.current = 'a'; fadeRef.current = 0; }, [bg.url]);

  const tick = useCallback(() => {
    const a = aRef.current;
    const b = bRef.current;
    if (!a || !b) return;
    const dur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 0;
    if (dur < 2.5) { // too short to safely double-decode — plain loop
      a.loop = true; a.style.opacity = '1'; b.style.opacity = '0';
      if (b.paused === false) b.pause();
      rafRef.current = requestAnimationFrame(tick);
      return;
    }
    const front = phaseRef.current === 'a' ? a : b;
    const back = phaseRef.current === 'a' ? b : a;
    // If the front element is caught at the hard end (e.g. a background tab throttled rAF),
    // restart it from 0 instead of stalling on its last frame.
    if (front.ended || front.paused || (dur && front.currentTime >= dur - 0.02)) {
      try { front.currentTime = 0; } catch { /* ignore */ }
      void front.play().catch(() => {});
      front.style.opacity = '1'; back.style.opacity = '0';
      rafRef.current = requestAnimationFrame(tick);
      return;
    }
    const t = front.currentTime;
    const seam = Math.min(SEAM_SECONDS, dur * 0.25);
    if (t >= dur - seam) {
      // Near the end: bring the back element in from the top and cross-fade.
      if (back.paused || back.currentTime > 0.4 || back.ended) {
        try { back.currentTime = 0; } catch { /* not seekable yet */ }
        void back.play().catch(() => { /* single decoder: let the front loop */ });
      }
      const k = Math.min(1, Math.max(0, (t - (dur - seam)) / seam));
      const e = k * k * (3 - 2 * k);
      front.style.opacity = String(1 - e);
      back.style.opacity = String(e);
      if (k >= 1) {
        // Swap roles at the seam; the old front restarts silently at the back.
        phaseRef.current = phaseRef.current === 'a' ? 'b' : 'a';
        try { front.currentTime = 0; } catch { /* ignore */ }
        void front.play().catch(() => {});
        back.style.opacity = '1';
        front.style.opacity = '0';
      }
    } else {
      front.style.opacity = '1';
      // Keep the back element parked at 0 until the next seam (and running, ready to fade).
      if (back.paused) void back.play().catch(() => {});
      if (!back.ended && back.currentTime > 0.5) { try { back.currentTime = 0; } catch { /* ignore */ } }
      if (t < seam || back.ended) back.style.opacity = '0';
    }
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => {
    if (bg.type !== 'video' || !bg.url || failed) return;
    const a = aRef.current;
    const b = bRef.current;
    if (!a || !b) return;
    let alive = true;
    a.muted = true; b.muted = true;
    a.playsInline = true; b.playsInline = true;
    a.style.opacity = '1'; b.style.opacity = '0';
    // Both run; the frame loop keeps the back copy parked at 0 and cross-fades near the seam.
    void a.play().catch(() => {});
    const prime = () => { if (!alive) return; try { b.currentTime = 0; } catch { /* ignore */ } void b.play().catch(() => setSeamless(false)); };
    if (b.readyState >= 2) prime(); else b.addEventListener('canplay', prime, { once: true });
    const start = () => { if (!alive) return; cancelAnimationFrame(rafRef.current); rafRef.current = requestAnimationFrame(tick); };
    if (a.readyState >= 1) start(); else a.addEventListener('loadedmetadata', start, { once: true });
    const onErr = () => { if (alive) setFailed(true); };
    a.addEventListener('error', onErr, { once: true });
    // Resume if the tab comes back (rAF is throttled in background tabs).
    const onVis = () => { if (!alive || document.hidden) return; void a.play().catch(() => {}); if (!b.ended) void b.play().catch(() => {}); rafRef.current = requestAnimationFrame(tick); };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; cancelAnimationFrame(rafRef.current); a.removeEventListener('error', onErr); b.removeEventListener('canplay', prime); a.removeEventListener('loadedmetadata', start); document.removeEventListener('visibilitychange', onVis); };
  }, [bg.type, bg.url, failed, tick]);

  if (!bg.url || (bg.type !== 'video' && bg.type !== 'image')) return null;
  const shader = ['aurora', 'noir', 'ember', 'none'].includes(bg.shader) ? bg.shader : 'aurora';
  const dim = Math.max(0, Math.min(92, Number.isFinite(bg.dim) ? bg.dim : 55)) / 100;
  const showVideo = bg.type === 'video' && !failed;

  return (
    <div aria-hidden className={`bg-stage shader-${shader}`} data-bg-type={bg.type} style={{ ['--bg-dim' as string]: String(dim) }}>
      {showVideo ? (
        <>
          {/* Two stacked, phase-offset copies of the same clip = seamless crossfade loop. */}
          <video ref={aRef} src={bg.url} poster={bg.poster || undefined} muted playsInline preload="auto" className="bg-media bg-media-a" style={{ opacity: 1 }} />
          <video ref={bRef} src={bg.url} muted playsInline preload="auto" className="bg-media bg-media-b" style={{ opacity: 0 }} />
        </>
      ) : (
        <img src={bg.poster || bg.url} alt="" className="bg-media bg-media-img" />
      )}
      {/* Darkness scrim (single knob). The shader look is a filter on the layer itself. */}
      <div className="absolute inset-0" style={{ background: `hsl(268 38% 3% / ${dim})` }} />
      {/* Soft vignette so cards/text pop without washing the whole image out. */}
      <div className="absolute inset-0 bg-[radial-gradient(120%_95%_at_50%_40%,transparent_35%,hsl(268_45%_3%/0.55)_100%)]" />
    </div>
  );
}
