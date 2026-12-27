import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

import { formatCompactNumber, formatRelativeTime } from '@/lib/format';
import type { SiteInfo } from '@/lib/queries';

/**
 * House card — one per site on the homepage.
 * The site's own accent drives the cover glow, so each house reads as its own brand.
 */
export function SiteCard({ site, index = 0 }: { site: SiteInfo; index?: number }) {
  return (
    <Link
      href={`/s/${site.id}`}
      className="group/card card-lift lux-card relative flex min-h-[15.5rem] flex-col justify-between overflow-hidden rounded-card border border-line bg-surface p-5 sm:p-6"
      style={{ ['--site-accent' as string]: site.accent, ['--site-accent-2' as string]: site.accent2 }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-70 transition-opacity duration-500 group-hover/card:opacity-100"
        style={{
          background: `radial-gradient(120% 90% at 100% 0%, ${site.accent}33, transparent 58%), radial-gradient(90% 80% at 0% 100%, ${site.accent2}22, transparent 60%)`,
        }}
      />
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-[3px]"
        style={{ background: `linear-gradient(90deg, ${site.accent}, ${site.accent2})` }}
      />

      <div className="relative flex items-start justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span
            className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white shadow-card ring-2 sm:size-16"
            style={{ ['--tw-ring-color' as string]: `${site.accent}88` }}
          >
            {site.logoUrl ? (
              <img src={site.logoUrl} alt="" className="size-full object-cover" loading="lazy" decoding="async" />
            ) : (
              <span className="font-display text-xl font-extrabold" style={{ color: site.accent }}>{site.name.slice(0, 2)}</span>
            )}
          </span>
          <div className="min-w-0">
            <p className="font-display text-[1.35rem] font-extrabold leading-tight tracking-[-0.03em] text-foreground sm:text-2xl">{site.name}</p>
            <p className="mt-0.5 truncate text-xs font-semibold text-foreground-subtle">{site.domain}</p>
          </div>
        </div>
        <span className="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-surface/70 text-foreground-muted transition-all duration-300 group-hover/card:border-transparent group-hover/card:text-white" style={{ ['--site-accent' as string]: site.accent }}>
          <ArrowUpRight className="size-4 transition-transform duration-300 group-hover/card:-translate-y-0.5 group-hover/card:translate-x-0.5" aria-hidden />
        </span>
      </div>

      <div className="relative mt-5">
        <p className="line-clamp-2 text-sm leading-relaxed text-foreground-muted">{site.tagline}</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-foreground-subtle">
          <span className="text-foreground">{formatCompactNumber(site.postCount)} posts</span>
          <span>{formatCompactNumber(site.videoCount)} videos</span>
          {site.lastScrapedAt ? <span suppressHydrationWarning>updated {formatRelativeTime(site.lastScrapedAt)}</span> : null}
        </div>
      </div>
    </Link>
  );
}
