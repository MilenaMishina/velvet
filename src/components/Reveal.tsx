'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * Scroll-reveal wrapper: children fade+rise in the first time they enter the
 * viewport (IntersectionObserver, no dependency). `delay` staggers siblings.
 */
export function Reveal({ children, className, delay = 0, as: Tag = 'div', id }: { children: React.ReactNode; className?: string; delay?: number; as?: 'div' | 'section' | 'li' | 'article'; id?: string }) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { el.classList.add('is-in'); return; }
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          (entry.target as HTMLElement).classList.add('is-in');
          io.unobserve(entry.target);
        }
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag id={id} ref={ref as never} className={cn('reveal', className)} style={delay ? { transitionDelay: `${delay}ms` } : undefined}>
      {children}
    </Tag>
  );
}
