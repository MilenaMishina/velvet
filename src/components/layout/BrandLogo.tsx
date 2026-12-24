import Link from 'next/link';
import { cn } from '@/lib/utils';

/**
 * Velvet brand lockup — Belle (the red-latex Velvet girl) beside the wordmark.
 * The portrait carries a slow breathing glow + gentle tilt on hover.
 */
export function BrandLogo({ size = 'md', href = '/', className }: { size?: 'sm' | 'md' | 'lg'; href?: string; className?: string }) {
  const img = size === 'lg' ? 'size-14' : size === 'sm' ? 'size-8' : 'size-10';
  const text = size === 'lg' ? 'text-[1.9rem]' : size === 'sm' ? 'text-lg' : 'text-[1.45rem]';
  return (
    <Link href={href} className={cn('group flex shrink-0 items-center gap-2.5', className)} aria-label="Velvet — home">
      <span className={cn('relative grid shrink-0 place-items-center overflow-hidden rounded-xl ring-1 ring-primary/60 transition-transform duration-500 ease-out group-hover:scale-105 group-hover:-rotate-3', img)}
        style={{ background: 'radial-gradient(circle at 50% 35%, #ff3d7f 0%, #7a0f3a 55%, #1b0710 100%)' }}>
        <img src="/brand/belle-face.webp" alt="" className="size-full scale-[1.18] object-cover object-[50%_18%] drop-shadow-[0_0_10px_rgba(255,61,127,0.55)]" draggable={false} />
        <span aria-hidden className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-white/15" />
      </span>
      <span className={cn('relative hidden font-display font-extrabold leading-none tracking-[-0.045em] sm:block', text)}>
        <span className="signal-text bg-[length:200%_auto] animate-[brandSheen_6s_ease-in-out_infinite]">Velvet</span>
        <span aria-hidden className="absolute -bottom-1 left-0 h-[2px] w-full origin-left scale-x-0 rounded-pill signal-gradient transition-transform duration-300 group-hover:scale-x-100" />
      </span>
    </Link>
  );
}
