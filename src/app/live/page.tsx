import type { Metadata } from 'next';
import { Radio } from 'lucide-react';

import { getSettings } from '@/lib/db';

export const metadata: Metadata = { title: 'Live', description: 'Velvet Live — live rooms, coming soon.' };
export const dynamic = 'force-dynamic';

export default async function LivePage() {
  const settings = await getSettings();
  const enabled = settings.live_enabled !== '0';
  return (
    <div className="mx-auto flex max-w-[1720px] flex-col items-center px-4 py-24 text-center sm:px-6 lg:px-8">
      <span className="relative grid size-20 place-items-center rounded-full border border-line bg-surface">
        <Radio className="size-8 text-primary" aria-hidden />
        {enabled ? <span className="absolute inset-0 rounded-full border border-primary/60 animate-pulse-ring" aria-hidden /> : null}
      </span>
      <p className="mt-6 rounded-pill border border-line bg-surface px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-brass">{enabled ? 'In progress' : 'Paused'}</p>
      <h1 className="mt-4 font-display text-4xl font-extrabold tracking-[-0.04em] sm:text-6xl">{settings.live_heading || 'Velvet Live'}</h1>
      <p className="mt-4 max-w-lg text-foreground-muted">{settings.live_message || 'Live rooms are being wired up. Check back soon.'}</p>
    </div>
  );
}
