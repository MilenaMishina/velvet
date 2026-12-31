import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface PageHeroProps {
  /** Small pill above the title (icon + short label). */
  kicker?: ReactNode;
  /** The page title. Rendered in the display face with the brand sheen option. */
  title: ReactNode;
  /** One supporting line under the title. */
  subtitle?: ReactNode;
  /** Right-aligned actions (chips, buttons) on wide screens. */
  actions?: ReactNode;
  /** Anything extra that should sit inside the hero (search bar, stats…). */
  children?: ReactNode;
  className?: string;
}

/**
 * The interior-page masthead. Every non-home page opens with this: a staged
 * aurora + grid backdrop, a kicker pill, a display-face title and a signal
 * hairline along the bottom edge. Server-safe, no client JS.
 */
export function PageHero({ kicker, title, subtitle, actions, children, className }: PageHeroProps) {
  return (
    <header className={cn('page-hero relative overflow-hidden', className)}>
      <div className="relative mx-auto max-w-[1720px] px-4 pb-9 pt-8 sm:px-6 sm:pb-10 sm:pt-10 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0">
            {kicker ? <p className="kicker animate-fade-up">{kicker}</p> : null}
            <h1 className={cn('mt-3 font-display text-[2.2rem] font-extrabold leading-[0.98] tracking-[-0.045em] sm:text-5xl', kicker && 'animate-fade-up')} style={kicker ? { animationDelay: '60ms' } : undefined}>
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-foreground-muted animate-fade-up" style={{ animationDelay: '120ms' }}>
                {subtitle}
              </p>
            ) : null}
          </div>
          {actions ? (
            <div className="flex flex-wrap items-center gap-2 animate-fade-up" style={{ animationDelay: '160ms' }}>
              {actions}
            </div>
          ) : null}
        </div>
        {children ? (
          <div className="mt-7 animate-fade-up" style={{ animationDelay: '200ms' }}>
            {children}
          </div>
        ) : null}
      </div>
      <span aria-hidden className="page-hero-edge" />
    </header>
  );
}

/** The sheened brand-gradient span used inside hero titles. */
export function HeroSheen({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('signal-text bg-[length:200%_auto] animate-[brandSheen_7s_ease-in-out_infinite]', className)}>{children}</span>;
}
