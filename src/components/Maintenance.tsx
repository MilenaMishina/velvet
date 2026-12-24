import { Wrench } from 'lucide-react';

/**
 * Maintenance screen — shown to every visitor while maintenance_mode is on.
 * Admins (admin cookie) still see the real site plus a small banner.
 */
export function Maintenance({ message }: { message: string }) {
  return (
    <div className="relative flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center overflow-hidden px-6 text-center">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="hero-aurora absolute inset-0 opacity-70" />
        <div className="hero-grid absolute inset-0 opacity-60" />
      </div>
      <img src="/brand/belle-face.webp" alt="" className="size-24 rounded-2xl object-cover shadow-glow ring-1 ring-primary/50" style={{ background: 'radial-gradient(circle at 50% 35%, #ff3d7f 0%, #7a0f3a 55%, #1b0710 100%)' }} />
      <p className="mt-6 inline-flex items-center gap-2 rounded-pill border border-warning/40 bg-warning/10 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.14em] text-warning">
        <Wrench className="size-3.5" aria-hidden /> Maintenance mode
      </p>
      <h1 className="mt-5 max-w-2xl font-display text-4xl font-extrabold leading-[1.05] tracking-[-0.04em] sm:text-6xl">
        Velvet is getting <span className="signal-text">even smoother.</span>
      </h1>
      <p className="mt-4 max-w-lg text-foreground-muted">{message}</p>
      <p className="mt-8 text-xs font-semibold text-foreground-subtle">Operators can sign in at <a href="/admin" className="text-primary hover:underline">/admin</a>.</p>
    </div>
  );
}

export function MaintenanceBanner() {
  return (
    <div className="fixed inset-x-0 top-16 z-[60] flex items-center justify-center gap-2 bg-warning px-3 py-1.5 text-xs font-bold text-black">
      <Wrench className="size-3.5" aria-hidden /> Maintenance mode is ON — visitors see the maintenance screen. Turn it off in Admin → Settings.
    </div>
  );
}
