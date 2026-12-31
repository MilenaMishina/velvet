import Link from 'next/link';
import { ArrowUpRight, Flame, MessagesSquare, Radio, Search, Swords } from 'lucide-react';

const DESTINATIONS = [
  { href: '/trending', label: 'Trending today', icon: Flame },
  { href: '/live', label: 'Live rooms', icon: Radio },
  { href: '/threads', label: 'Threads', icon: MessagesSquare },
  { href: '/arena', label: 'Velvet Arena', icon: Swords },
] as const;

export default function NotFound() {
  return (
    <div className="page-hero relative isolate overflow-hidden">
      {/* staged backdrop: aurora, grid, noise and a spotlight pool under the figure */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="hero-aurora absolute inset-0 opacity-80" />
        <div className="hero-grid absolute inset-0 opacity-60" />
        <div className="hero-noise absolute inset-0" />
        <div
          className="absolute left-1/2 top-[16%] h-[26rem] w-[min(92vw,44rem)] -translate-x-1/2 rounded-full blur-3xl"
          style={{ background: 'radial-gradient(closest-side, rgb(255 61 127 / 0.28), rgb(123 44 255 / 0.14) 52%, transparent 76%)' }}
        />
      </div>

      <div className="mx-auto flex min-h-[72vh] max-w-3xl flex-col items-center justify-center px-4 py-16 text-center sm:px-6">
        {/* The number itself, lit like a marquee */}
        <p
          aria-hidden
          className="select-none font-display text-[7.5rem] font-extrabold leading-none tracking-[-0.06em] sm:text-[11rem]"
          style={{
            background: 'linear-gradient(160deg, hsl(var(--fg)) 18%, hsl(345 94% 66%) 52%, hsl(278 88% 70%) 88%)',
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            filter: 'drop-shadow(0 18px 44px hsl(345 94% 50% / 0.35))',
          }}
        >
          404
        </p>
        <div aria-hidden className="mt-1 h-px w-40" style={{ background: 'linear-gradient(90deg, transparent, hsl(345 94% 62% / 0.8), transparent)' }} />

        <p className="kicker mt-7">
          <Search className="size-3.5" aria-hidden /> Out of the index
        </p>
        <h1 className="mt-3 max-w-xl text-balance font-display text-3xl font-extrabold leading-[1.02] tracking-[-0.04em] sm:text-5xl">
          This page slipped out of the index.
        </h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-foreground-muted sm:text-base">
          The post may have been removed by its publisher, or the link was never quite right. The houses below are always open.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/" className="signal-gradient inline-flex items-center gap-2 rounded-pill px-6 py-3 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
            <Flame className="size-4" aria-hidden /> Back to the houses
          </Link>
          <Link href="/search" className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface/70 px-6 py-3 text-sm font-bold text-foreground-muted backdrop-blur-sm transition-colors hover:border-primary/60 hover:text-foreground">
            <Search className="size-4" aria-hidden /> Search Velvet
          </Link>
        </div>

        {/* Where to go instead */}
        <nav aria-label="Popular destinations" className="mt-12 w-full max-w-xl">
          <p className="text-[0.62rem] font-extrabold uppercase tracking-[0.18em] text-foreground-subtle">Where the night is going</p>
          <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {DESTINATIONS.map((d) => (
              <li key={d.href}>
                <Link
                  href={d.href}
                  className="group flex flex-col items-center gap-2 rounded-control border border-line bg-surface/60 px-3 py-4 backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:border-primary/55 hover:bg-surface-raised/70"
                >
                  <span className="grid size-10 place-items-center rounded-full border border-primary/30 bg-primary/10 text-primary transition-transform duration-300 group-hover:scale-110">
                    <d.icon className="size-4" aria-hidden />
                  </span>
                  <span className="text-xs font-bold text-foreground-muted transition-colors group-hover:text-foreground">{d.label}</span>
                  <ArrowUpRight className="size-3 text-foreground-subtle opacity-0 transition-all duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
