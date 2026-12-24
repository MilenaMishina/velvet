import Link from 'next/link';

import { BrandLogo } from '@/components/layout/BrandLogo';
import { HostFooterBand } from '@/components/layout/HostPeek';

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line pb-24 md:pb-8">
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
            <li><Link href="/trending" className="hover:text-foreground">Trending today</Link></li>
            <li><Link href="/gallery" className="hover:text-foreground">Gallery</Link></li>
            <li><Link href="/live" className="hover:text-foreground">Live</Link></li>
            <li><Link href="/search" className="hover:text-foreground">Search</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-foreground-subtle">Legal</p>
          <ul className="mt-3 space-y-2 text-sm text-foreground-muted">
            <li><Link href="/terms" className="hover:text-foreground">Terms</Link></li>
            <li><Link href="/privacy" className="hover:text-foreground">Privacy</Link></li>
            <li><Link href="/dmca" className="hover:text-foreground">DMCA</Link></li>
            <li><Link href="/2257" className="hover:text-foreground">2257</Link></li>
            <li><Link href="/contact" className="hover:text-foreground">Contact</Link></li>
          </ul>
        </div>
      </div>
      <HostFooterBand />
    </footer>
  );
}
