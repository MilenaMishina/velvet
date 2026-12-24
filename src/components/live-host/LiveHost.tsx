'use client';

/**
 * LiveHost — the hero 3D stage.
 *
 * Mounts a WebGL canvas, boots LiveHostStage (VRM + motion pack + sculpt), shows a
 * glam loading state while the 15 MB avatar streams, then hands control to the visitor:
 *  • click a body zone → she reacts with a line + expression + body language
 *  • press and hold, drag up/down/left/right → she arches back, bows forward or sways
 *  • long-press without moving → she bends forward and looks up at you until you let go
 *  • she idles, blinks, breathes, follows your cursor, and does random antics
 *
 * Pauses its render loop while scrolled out of view to keep the page fast.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Hand, Heart, Loader2, Sparkles, Volume2, VolumeX, Wand2 } from 'lucide-react';

import { LiveHostStage, type ZoneKey } from './stage';
import { registerDockHost, registerFullHost, unregisterDockHost, unregisterFullHost } from './registry';
import { cn } from '@/lib/utils';

export interface LiveHostProps {
  className?: string;
  /** 'hero' = big full-body stage, 'dock' = compact widget. */
  variant?: 'hero' | 'dock';
  /** Emit reactions so a parent (hero bubble) can show them. */
  onReaction?: (zone: string, text: string) => void;
  onStateChange?: (state: 'loading' | 'ready' | 'error') => void;
  /** Avatars available; default comes from the public/vrm manifest. */
  modelUrl?: string;
  /** Compact mode for the floating widget / chat panel: hides chrome, head-and-shoulders camera. */
  dense?: boolean;
}

const ZONE_HINTS: Record<ZoneKey, string> = {
  head: 'pat her head',
  cheek: 'pinch her cheek',
  chest: 'poke her heart',
  waist: 'tickle her waist',
  hips: 'tap her hip',
  legs: 'bump her leg',
};

export function LiveHost({ className, variant = 'hero', onReaction, onStateChange, modelUrl, dense = false }: LiveHostProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<LiveHostStage | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [bubble, setBubble] = useState<{ text: string; key: number } | null>(null);
  const [hover, setHover] = useState<ZoneKey | null>(null);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [activeClip, setActiveClip] = useState<string>('');
  const bubbleTimer = useRef<number | null>(null);

  const showBubble = useCallback((text: string) => {
    setBubble({ text, key: Date.now() });
    if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
    bubbleTimer.current = window.setTimeout(() => setBubble(null), 5200);
  }, []);

  useEffect(() => {
    onStateChange?.(status);
  }, [status, onStateChange]);

  // Boot the stage once the canvas exists.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    let cancelled = false;
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const stage = new LiveHostStage({
      canvas,
      modelUrl: modelUrl || '/vrm/host/victoria.vrm',
      packUrl: `${window.location.origin}/vrm/clips/annie-blender/`,
      reducedMotion: reduced,
      dock: variant === 'dock',
      onProgress: (loaded, total) => { if (!cancelled) setProgress(Math.min(1, loaded / Math.max(1, total))); },
      onReady: () => {
        if (cancelled) return;
        setStatus('ready'); stageRef.current = stage;
        if (variant === 'dock') { stage.setMode('dock'); registerDockHost(stage); }
        else registerFullHost(stage);
      },
      onReaction: (zone, text) => { if (!cancelled) { showBubble(text); onReaction?.(zone, text); } },
      onBend: (_kind, s) => { if (!cancelled && s > 0.02) setHover(null); },
      onError: (msg) => { if (!cancelled) { setStatus('error'); setError(msg); } },
    });
    stageRef.current = stage;
    // Debug/test handle: only the hero stage claims it (the dock must not clobber it).
    if (variant === 'hero') (window as unknown as Record<string, unknown>).__velvetHost = stage;

    stage.load().catch((e: unknown) => {
      console.error('[live-host] load failed', e);
      if (!cancelled) {
        setStatus('error');
        setError(e instanceof Error ? e.message : 'Could not load the 3D host.');
      }
    });

    const ro = new ResizeObserver(() => { try { stage.resize(); } catch { /* not ready yet */ } });
    ro.observe(wrap);

    // Pause rendering when the stage is off-screen (or the tab is hidden).
    const io = new IntersectionObserver((entries) => {
      const vis = entries[0]?.isIntersecting ?? true;
      setPaused(!vis);
      stage.setPaused(!vis);
    }, { threshold: 0.02 });
    io.observe(wrap);

    const onVis = () => { const hidden = document.hidden; if (hidden) stage.setPaused(true); else if (!pausedRef.current) stage.setPaused(false); };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      ro.disconnect();
      io.disconnect();
      if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
      if (variant === 'dock') unregisterDockHost(stage); else unregisterFullHost(stage);
      stage.dispose();
      if (variant === 'hero' && (window as unknown as Record<string, unknown>).__velvetHost === stage) delete (window as unknown as Record<string, unknown>).__velvetHost;
      stageRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pausedRef = useRef(false);
  useEffect(() => { pausedRef.current = paused; }, [paused]);

  // Pointer hover readout for the little zone hint chip.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const move = (e: PointerEvent) => {
      const st = stageRef.current;
      if (!st) return;
      const r = canvas.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width;
      const fy = (e.clientY - r.top) / r.height;
      setHover(st.zoneAtPublic(fx, fy));
    };
    const leave = () => setHover(null);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerleave', leave);
    return () => { canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerleave', leave); };
  }, []);

  const action = useCallback((name: 'wave' | 'dance' | 'bend' | 'stretch') => {
    const st = stageRef.current;
    if (!st) return;
    if (name === 'wave') { st.playClipSafe('wave'); st.setMood('happy', 2200, true); showBubble('Hiii 👋 Welcome to Velvet.'); }
    else if (name === 'dance') { st.playClipSafe('dance'); st.setMood('joyful', 4200, true); showBubble('Put on something with a beat. 💃'); }
    else if (name === 'stretch') { st.playClipSafe('fidget_stretch'); st.setMood('sleepy', 2400, true); showBubble('Mmm… stretch break. ✨'); }
    else { st.bendDemo('back'); st.setMood('amused', 2400, true); showBubble('Watch this… arch! 😏'); }
  }, [showBubble]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      stageRef.current?.setVoiceEnabled(!next);
      return next;
    });
  }, []);

  return (
    <div ref={wrapRef} className={cn('live-host relative', variant === 'hero' ? 'h-full w-full' : 'w-full', className)} data-status={status}>
      <canvas
        ref={canvasRef}
        aria-label="Belle — live 3D host. Click her to play, hold and drag to bend her back or forward."
        role="img"
        className={cn(
          'live-host-canvas block size-full touch-none select-none transition-opacity duration-700',
          status === 'ready' ? 'opacity-100' : 'opacity-0',
        )}
      />

      {/* Loading / error veil */}
      {status !== 'ready' ? (
        <div className="absolute inset-0 grid place-items-center">
          {dense ? (
            status === 'loading' ? <Loader2 className="size-5 animate-spin text-primary/80" aria-hidden /> : <span className="text-[0.6rem] font-bold text-foreground-subtle">3D offline</span>
          ) : status === 'loading' ? (
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="relative grid size-20 place-items-center">
                <span className="absolute inset-0 rounded-full border-2 border-primary/30" />
                <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-primary" style={{ animationDuration: '1.4s' }} />
                <span className="absolute inset-2 rounded-full bg-primary/15 blur-md" />
                <Sparkles className="size-6 text-primary" aria-hidden />
              </div>
              <div>
                <p className="font-display text-sm font-extrabold tracking-tight">Waking Belle up…</p>
                <p className="mt-1 text-[0.7rem] font-semibold text-foreground-subtle tabular-nums">{Math.round(progress * 100)}% · streaming her 3D model</p>
              </div>
              <div className="h-1 w-40 overflow-hidden rounded-full bg-surface-raised">
                <div className="h-full rounded-full signal-gradient transition-[width] duration-300" style={{ width: `${Math.max(6, Math.round(progress * 100))}%` }} />
              </div>
            </div>
          ) : (
            <div className="max-w-xs rounded-card border border-danger/40 bg-surface/85 p-4 text-center backdrop-blur-md">
              <p className="text-sm font-bold text-foreground">The 3D host could not start</p>
              <p className="mt-1 text-xs text-foreground-muted">{error || 'Your browser may not support WebGL.'}</p>
            </div>
          )}
        </div>
      ) : null}

      {/* Reaction bubble */}
      {variant === 'hero' && status === 'ready' ? (
        <div
          key={bubble?.key ?? 'none'}
          aria-live="polite"
          className={cn(
            'pointer-events-none absolute right-2 top-2 z-20 max-w-[15rem] rounded-2xl rounded-br-sm border border-primary/35 bg-surface/85 px-3.5 py-2 text-[0.8rem] font-semibold leading-snug text-foreground shadow-lifted backdrop-blur-md transition-all duration-300 sm:right-4 sm:top-4',
            bubble ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0',
          )}
        >
          {bubble?.text ?? ''}
        </div>
      ) : null}

      {/* Hover zone hint + hold hint (hero only) */}
      {variant === 'hero' && !dense && status === 'ready' ? (
        <>
          {/* Hint pill: top-centre of the stage so it never collides with the action dock. */}
          <div className="pointer-events-none absolute left-1/2 top-3 z-20 hidden -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-pill border border-line bg-surface/80 px-3.5 py-1.5 text-[0.66rem] font-bold text-foreground-muted backdrop-blur-md sm:flex">
            {hover ? (
              <><Hand className="size-3 text-primary" aria-hidden /> {ZONE_HINTS[hover]} — click to play</>
            ) : (
              <><Wand2 className="size-3 text-primary" aria-hidden /> Click her to play · hold &amp; drag to bend her back, forward or sideways</>
            )}
          </div>
          {/* Action dock: anchored bottom-left inside the stage. */}
          <div className="absolute bottom-3 left-3 z-20 flex items-center gap-1 rounded-pill border border-line bg-surface/80 p-1 backdrop-blur-md">
            {([
              { k: 'wave', label: 'Wave' },
              { k: 'dance', label: 'Dance' },
              { k: 'bend', label: 'Bend' },
              { k: 'stretch', label: 'Stretch' },
            ] as const).map((b) => (
              <button
                key={b.k}
                type="button"
                onClick={() => action(b.k)}
                className="rounded-pill px-2.5 py-1.5 text-[0.66rem] font-bold text-foreground-muted transition-colors hover:bg-surface-raised hover:text-primary"
              >
                {b.label}
              </button>
            ))}
            <button type="button" onClick={toggleMute} aria-label={muted ? 'Unmute her voice' : 'Mute her voice'} title={muted ? 'Unmute voice' : 'Mute voice'} className="grid size-7 place-items-center rounded-full text-foreground-muted transition-colors hover:bg-surface-raised hover:text-primary">
              {muted ? <VolumeX className="size-3.5" aria-hidden /> : <Volume2 className="size-3.5" aria-hidden />}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
