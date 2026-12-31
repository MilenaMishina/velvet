'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUp } from 'lucide-react';

import { BrandLogo } from '@/components/layout/BrandLogo';

const AUTH_PATHS = ['/login', '/signup', '/maintenance'];

export function Footer() {
  const pathname = usePathname() || '/';
  const minimal = AUTH_PATHS.includes(pathname) || pathname.startsWith('/admin');

  if (minimal) {
    return (
      <footer className="relative z-10 border-t border-line py-4">
        <p className="mx-auto max-w-[1720px] px-4 pb-16 text-center text-[0.68rem] font-semibold text-foreground-subtle sm:px-6 md:pb-0 lg:px-8">
          Adults only · 18+ · RTA labelled · Velvet
        </p>
      </footer>
    );
  }

  return (
    <footer className="relative z-10 mt-20 border-t border-line pb-24 md:pb-8">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/45 to-transparent" />
      <div className="mx-auto grid max-w-[1720px] gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
        <div>
          <BrandLogo size="md" />
          <p className="mt-2 max-w-sm text-sm text-foreground-muted">
            A nocturnal index of adult video houses. Velvet links to the publishers’ own pages and streams — nothing is re-hosted.
          </p>
          <p className="mt-4 text-xs text-foreground-subtle">Adults only · 18+ · RTA labelled</p>
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-foreground-subtle">Explore</p>
          <ul className="mt-3 space-y-2 text-sm text-foreground-muted">
            <li><Link href="/trending" className="transition-colors hover:text-primary">Trending today</Link></li>
            <li><Link href="/threads" className="transition-colors hover:text-primary">Threads</Link></li>
            <li><Link href="/live" className="transition-colors hover:text-primary">Live</Link></li>
            <li><Link href="/arena" className="transition-colors hover:text-primary">Arena</Link></li>
            <li><Link href="/wallet" className="transition-colors hover:text-primary">Kisses wallet</Link></li>
            <li><Link href="/search" className="transition-colors hover:text-primary">Search</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-foreground-subtle">Legal</p>
          <ul className="mt-3 space-y-2 text-sm text-foreground-muted">
            <li><Link href="/terms" className="transition-colors hover:text-primary">Terms</Link></li>
            <li><Link href="/privacy" className="transition-colors hover:text-primary">Privacy</Link></li>
            <li><Link href="/dmca" className="transition-colors hover:text-primary">DMCA</Link></li>
            <li><Link href="/2257" className="transition-colors hover:text-primary">2257</Link></li>
            <li><Link href="/contact" className="transition-colors hover:text-primary">Contact</Link></li>
          </ul>
        </div>
      </div>

      {/* Bottom bar: the fine print, the age line and a way back up. */}
      <div className="border-t border-line/70">
        <div className="mx-auto flex max-w-[1720px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-5 sm:px-6 lg:px-8">
          <p className="text-xs text-foreground-subtle" suppressHydrationWarning>
            &copy; {new Date().getFullYear()} Velvet. Every house belongs to its publishers &mdash; Velvet only indexes.
          </p>
          <div className="flex items-center gap-4">
            <p className="text-xs font-semibold text-foreground-subtle">Adults only &middot; 18+ &middot; RTA labelled</p>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="group inline-flex items-center gap-1.5 rounded-pill border border-line px-3 py-1.5 text-[0.68rem] font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-primary"
            >
              <ArrowUp className="size-3 transition-transform duration-300 group-hover:-translate-y-0.5" aria-hidden />
              Back to top
            </button>
          </div>
        </div>
      </div>

    </footer>
  );
}
