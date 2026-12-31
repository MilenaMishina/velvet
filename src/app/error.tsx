'use client';

import Link from 'next/link';
import { AlertTriangle, House, RefreshCw } from 'lucide-react';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="page-hero relative isolate overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="hero-aurora absolute inset-0 opacity-70" />
        <div className="hero-grid absolute inset-0 opacity-50" />
        <div className="hero-noise absolute inset-0" />
      </div>

      <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-4 py-16 text-center sm:px-6">
        <span className="empty-state-icon !size-20" aria-hidden>
          <AlertTriangle className="size-8" />
        </span>
        <p className="kicker mt-7">
          <AlertTriangle className="size-3.5" aria-hidden /> Server hiccup
        </p>
        <h1 className="mt-3 text-balance font-display text-3xl font-extrabold leading-[1.02] tracking-[-0.04em] sm:text-4xl">
          Something broke on our side.
        </h1>
        <p className="mt-3 max-w-sm text-sm leading-relaxed text-foreground-muted">
          The page could not load. This is on us, not on you — try again, or head back to the houses while we sort it out.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={() => reset()}
            className="signal-gradient group inline-flex items-center gap-2 rounded-pill px-6 py-3 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5"
          >
            <RefreshCw className="size-4 transition-transform duration-500 group-hover:rotate-180" aria-hidden />
            Try again
          </button>
          <Link href="/" className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface/70 px-6 py-3 text-sm font-bold text-foreground-muted backdrop-blur-sm transition-colors hover:border-primary/60 hover:text-foreground">
            <House className="size-4" aria-hidden /> Back to the houses
          </Link>
        </div>
      </div>
    </div>
  );
}
