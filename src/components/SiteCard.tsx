import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

import { formatCompactNumber, formatRelativeTime } from '@/lib/format';
import type { SiteInfo } from '@/lib/queries';

/**
 * House tile — a compact, 3D-lifting card for one site.
 * The site's own accent drives the glow, so each house reads as its own brand.
 */
export function SiteCard({ site, index = 0 }: { site: SiteInfo; index?: number }) {
  return (
    <Link
      href={`/s/${site.id}`}
      aria-label={`${site.name} — ${formatCompactNumber(site.postCount)} posts`}
      className="house-tile group/house"
      style={{
        ['--hc' as string]: site.accent,
        ['--hc2' as string]: site.accent2,
        animationDelay: `${Math.min(index, 8) * 45}ms`,
      }}
    >
      <span className="house-logo relative z-[2]">
        {site.logoUrl ? (
          <img src={site.logoUrl} alt="" className="size-full object-cover" loading="lazy" decoding="async" />
        ) : (
          <span className="font-display text-base font-extrabold" style={{ color: site.accent }}>{site.name.slice(0, 2)}</span>
        )}
      </span>
      <span className="relative z-[2] min-w-0 flex-1">
        <span className="house-name block truncate text-[0.98rem] text-foreground">{site.name}</span>
        <span className="mt-0.5 block truncate text-[0.66rem] font-semibold text-foreground-subtle">
          {formatCompactNumber(site.postCount)} posts{site.lastScrapedAt ? <> · <span suppressHydrationWarning>{formatRelativeTime(site.lastScrapedAt)}</span></> : null}
        </span>
      </span>
      <span
        aria-hidden
        className="relative z-[2] grid size-7 shrink-0 place-items-center rounded-full border border-line/80 bg-surface/60 text-foreground-muted transition-colors duration-300 group-hover/house:border-transparent group-hover/house:text-white"
        style={{ ['--hc' as string]: site.accent }}
      >
        <ArrowUpRight className="size-3.5 transition-transform duration-300 group-hover/house:-translate-y-0.5 group-hover/house:translate-x-0.5" />
      </span>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] opacity-70 transition-opacity duration-300 group-hover/house:opacity-100"
        style={{ background: `linear-gradient(90deg, ${site.accent}, ${site.accent2})` }}
      />
    </Link>
  );
}
