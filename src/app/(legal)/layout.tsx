import Link from 'next/link';
import { Scale } from 'lucide-react';

import { LegalNav } from './LegalNav';

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-hero relative isolate overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="hero-aurora absolute inset-0 opacity-55" />
        <div className="hero-grid absolute inset-0 opacity-40" />
      </div>

      <div className="mx-auto max-w-3xl px-4 pb-16 pt-10 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-control border border-primary/35 bg-primary/10 text-primary shadow-glow backdrop-blur-sm">
            <Scale className="size-5" aria-hidden />
          </span>
          <div>
            <p className="text-[0.62rem] font-extrabold uppercase tracking-[0.18em] text-foreground-subtle">Velvet · the paperwork</p>
            <p className="font-display text-sm font-extrabold tracking-[-0.01em]">Plain words, no fine print games</p>
          </div>
        </div>

        {/* Cross-navigation between the legal documents */}
        <div className="mt-6">
          <LegalNav />
        </div>

        <article className="legal-doc panel glass-deep mt-6 rounded-card p-6 sm:p-10">
          {children}
        </article>

        <p className="mt-6 text-center text-xs text-foreground-subtle">
          Questions about any of these? <Link href="/contact" className="font-bold text-primary hover:underline">Contact the operators</Link> — a human reads every message.
        </p>
      </div>
    </div>
  );
}
