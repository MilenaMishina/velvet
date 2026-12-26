import { ShieldCheck, Wrench } from 'lucide-react';

/**
 * Maintenance screen — shown to every visitor while maintenance_mode is on.
 * Admins (admin cookie) still see the real site plus a small banner.
 */
export function Maintenance({ message }: { message: string }) {
  return (
    <div className="relative flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center overflow-hidden px-6 py-16 text-center">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="hero-aurora absolute inset-0 opacity-70" />
        <div className="hero-grid absolute inset-0 opacity-60" />
        <div className="hero-noise absolute inset-0" />
      </div>

      <div className="relative">
        <span aria-hidden className="absolute -inset-4 rounded-[2rem] border border-primary/20 animate-[pulse-ring_3s_ease-out_infinite]" />
        <img
          src="/brand/belle-face.webp"
          alt=""
          className="relative size-24 rounded-2xl object-cover shadow-glow ring-1 ring-primary/50 sm:size-28"
          style={{ background: 'radial-gradient(circle at 50% 35%, #ff3d7f 0%, #7a0f3a 55%, #1b0710 100%)' }}
        />
      </div>

      <p className="mt-7 inline-flex items-center gap-2 rounded-pill border border-warning/40 bg-warning/10 px-4 py-1.5 text-xs font-extrabold uppercase tracking-[0.14em] text-warning backdrop-blur-sm">
        <Wrench className="size-3.5" aria-hidden /> Maintenance mode
      </p>
      <h1 className="mt-5 max-w-2xl font-display text-4xl font-extrabold leading-[1.02] tracking-[-0.04em] sm:text-6xl">
        Velvet is getting <span className="signal-text bg-[length:200%_auto] animate-[brandSheen_7s_ease-in-out_infinite]">even smoother.</span>
      </h1>
      <p className="mt-4 max-w-lg text-base leading-relaxed text-foreground-muted">{message}</p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-foreground-subtle">
        <span className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/60 px-3 py-1.5 backdrop-blur-sm">
          <ShieldCheck className="size-3.5 text-success" aria-hidden /> Your account, likes and Kisses are safe.
        </span>
        <span className="rounded-pill border border-line bg-surface/60 px-3 py-1.5 backdrop-blur-sm">
          Operators can sign in at <a href="/admin" className="font-bold text-primary hover:underline">/admin</a>
        </span>
      </div>
    </div>
  );
}

export function MaintenanceBanner() {
  return (
    <div className="fixed inset-x-0 top-16 z-[60] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-warning px-3 py-1.5 text-xs font-bold text-black shadow-card">
      <span className="inline-flex items-center gap-1.5">
        <Wrench className="size-3.5" aria-hidden /> Maintenance mode is ON — visitors see the maintenance screen right now.
      </span>
      <a href="/maintenance" target="_blank" rel="noopener noreferrer" className="rounded-pill bg-black/15 px-2.5 py-0.5 text-[0.66rem] font-extrabold underline-offset-2 hover:bg-black/25 hover:underline">
        Preview screen
      </a>
      <span className="opacity-75">Turn it off in Admin → Settings.</span>
    </div>
  );
}
