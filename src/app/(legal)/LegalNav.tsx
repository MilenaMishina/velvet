'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { cn } from '@/lib/utils';

export const LEGAL_NAV = [
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/dmca', label: 'DMCA' },
  { href: '/2257', label: '2257' },
  { href: '/contact', label: 'Contact' },
] as const;

/** Cross-navigation between the legal documents, with the current one lit. */
export function LegalNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Legal documents" className="mt-6 flex flex-wrap gap-1.5">
      {LEGAL_NAV.map((item) => {
        const active = pathname === item.href;
        return (
          <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} className={cn('chip text-[0.7rem]', active && 'chip-active')}>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
