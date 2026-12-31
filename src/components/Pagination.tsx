import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { cn } from '@/lib/utils';

interface PaginationProps {
  page: number;
  perPage: number;
  total: number;
  basePath: string;
  /** Query params kept on every page link (sort, q, category…). */
  query?: Record<string, string | undefined>;
  /** Optional #fragment to return to the list after a page change. */
  anchor?: string;
  className?: string;
}

function hrefFor(basePath: string, query: Record<string, string | undefined>, page: number, anchor?: string): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v) params.set(k, v);
  if (page > 1) params.set('page', String(page));
  const qs = params.toString();
  return `${basePath}${qs ? `?${qs}` : ''}${anchor ? `#${anchor}` : ''}`;
}

function pageItems(current: number, totalPages: number): Array<number | 'gap'> {
  const wanted = new Set<number>([1, totalPages, current - 1, current, current + 1]);
  if (current <= 3) for (const n of [2, 3, 4]) wanted.add(n);
  if (current >= totalPages - 2) for (const n of [totalPages - 1, totalPages - 2, totalPages - 3]) wanted.add(n);
  const nums = [...wanted].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b);
  const out: Array<number | 'gap'> = [];
  let prev = 0;
  for (const n of nums) {
    if (prev && n - prev > 1) out.push('gap');
    out.push(n);
    prev = n;
  }
  return out;
}

/** Numbered page navigation for catalogue pages (24 posts per page). */
export function Pagination({ page, perPage, total, basePath, query = {}, anchor, className }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, perPage)));
  if (totalPages <= 1) return null;
  const current = Math.min(Math.max(1, page), totalPages);
  const first = (current - 1) * perPage + 1;
  const last = Math.min(total, current * perPage);
  const items = pageItems(current, totalPages);

  return (
    <nav aria-label="Pagination" className={cn('flex flex-col items-center gap-3 pt-8', className)}>
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {current > 1 ? (
          <Link href={hrefFor(basePath, query, current - 1, anchor)} aria-label="Previous page" scroll className="inline-flex h-9 items-center gap-1 rounded-pill border border-line bg-surface/70 px-3.5 text-xs font-bold text-foreground-muted transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/60 hover:text-foreground">
            <ChevronLeft className="size-3.5" aria-hidden /> Prev
          </Link>
        ) : (
          <span aria-disabled="true" className="inline-flex h-9 items-center gap-1 rounded-pill border border-line/60 px-3.5 text-xs font-bold text-foreground-subtle/50">
            <ChevronLeft className="size-3.5" aria-hidden /> Prev
          </span>
        )}

        {items.map((item, i) => item === 'gap' ? (
          <span key={`gap-${i}`} aria-hidden className="px-1.5 text-xs font-bold text-foreground-subtle">…</span>
        ) : (
          <Link
            key={item}
            href={hrefFor(basePath, query, item, anchor)}
            aria-label={`Page ${item}`}
            scroll
            aria-current={item === current ? 'page' : undefined}
            className={cn('grid h-9 min-w-9 place-items-center rounded-pill px-3 text-xs font-extrabold tabular-nums transition-all duration-300', item === current ? 'signal-gradient text-primary-foreground shadow-glow' : 'border border-line bg-surface/70 text-foreground-muted hover:-translate-y-0.5 hover:border-primary/60 hover:text-foreground')}
          >
            {item}
          </Link>
        ))}

        {current < totalPages ? (
          <Link href={hrefFor(basePath, query, current + 1, anchor)} aria-label="Next page" scroll className="inline-flex h-9 items-center gap-1 rounded-pill border border-line bg-surface/70 px-3.5 text-xs font-bold text-foreground-muted transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/60 hover:text-foreground">
            Next <ChevronRight className="size-3.5" aria-hidden />
          </Link>
        ) : (
          <span aria-disabled="true" className="inline-flex h-9 items-center gap-1 rounded-pill border border-line/60 px-3.5 text-xs font-bold text-foreground-subtle/50">
            Next <ChevronRight className="size-3.5" aria-hidden />
          </span>
        )}
      </div>
      <p className="text-[0.7rem] font-semibold text-foreground-subtle">
        Showing {first.toLocaleString()}–{last.toLocaleString()} of {total.toLocaleString()} · Page {current} of {totalPages}
      </p>
    </nav>
  );
}
