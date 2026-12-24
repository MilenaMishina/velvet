import Link from 'next/link';
import { cn } from '@/lib/utils';

const SORTS = [
  { key: 'newest', label: 'Newest' },
  { key: 'trending', label: 'Trending' },
  { key: 'viewed', label: 'Most viewed' },
  { key: 'liked', label: 'Most liked' },
  { key: 'oldest', label: 'Oldest' },
] as const;

export function SortChips({ basePath, current, extra = {} }: { basePath: string; current: string; extra?: Record<string, string | undefined> }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {SORTS.map((s) => {
        const params = new URLSearchParams();
        for (const [k, v] of Object.entries(extra)) if (v) params.set(k, v);
        if (s.key !== 'newest') params.set('sort', s.key);
        const qs = params.toString();
        return (
          <Link key={s.key} href={`${basePath}${qs ? `?${qs}` : ''}`} className={cn('chip', current === s.key && 'chip-active')} scroll={false}>
            {s.label}
          </Link>
        );
      })}
    </div>
  );
}
