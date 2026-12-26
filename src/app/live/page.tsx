import type { Metadata } from 'next';
import { Radio } from 'lucide-react';

import { LiveStage } from '@/components/live/LiveStage';
import { getSettings } from '@/lib/db';
import { getLiveRooms } from '@/lib/live';

export const metadata: Metadata = {
  title: 'Live',
  description: 'Velvet Live — live rooms streaming right now on Stripchat.',
};
export const dynamic = 'force-dynamic';

export default async function LivePage() {
  const [settings, feed] = await Promise.all([getSettings(), getLiveRooms(60)]);
  const enabled = settings.live_enabled !== '0';
  const heading = settings.live_heading || 'Velvet Live';

  return (
    <div className="relative">
      {/* ambient glow */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[32rem] overflow-hidden">
        <div className="hero-aurora absolute inset-0 opacity-60" />
        <div className="hero-grid absolute inset-0 opacity-50" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-background to-transparent" />
      </div>

      <div className="mx-auto max-w-[1720px] px-4 py-8 sm:px-6 lg:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 rounded-pill border border-danger/40 bg-danger/10 px-3 py-1 text-[0.66rem] font-extrabold uppercase tracking-[0.16em] text-danger">
              <span className="relative flex size-2" aria-hidden>
                {enabled ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-danger opacity-70" /> : null}
                <span className="relative inline-flex size-2 rounded-full bg-danger" />
              </span>
              {enabled ? 'Live now' : 'Paused'}
            </p>
            <h1 className="mt-3 inline-flex items-center gap-3 font-display text-4xl font-extrabold tracking-[-0.045em] sm:text-6xl">
              <span className="signal-text bg-[length:200%_auto] animate-[brandSheen_7s_ease-in-out_infinite]">{heading}</span>
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-foreground-muted">
              Live rooms streaming right now on Stripchat. Pick a room to start watching — mute is on until you turn the sound up.
            </p>
          </div>
          {feed.rooms.length > 0 ? (
            <p className="rounded-pill border border-line bg-surface/70 px-4 py-2 text-xs font-bold text-foreground-muted backdrop-blur-sm">
              <span className="text-foreground">{feed.rooms.length}</span> rooms live · powered by Stripchat
            </p>
          ) : null}
        </header>

        {!enabled ? (
          <div className="mt-12 flex flex-col items-center rounded-card border border-dashed border-line-strong bg-surface/50 px-6 py-16 text-center">
            <span className="grid size-16 place-items-center rounded-full border border-line bg-surface"><Radio className="size-7 text-foreground-subtle" aria-hidden /></span>
            <h2 className="mt-5 font-display text-2xl font-extrabold">{heading} is paused</h2>
            <p className="mt-2 max-w-md text-sm text-foreground-muted">{settings.live_message || 'Live rooms are paused for now. Check back soon.'}</p>
          </div>
        ) : feed.rooms.length > 0 ? (
          <LiveStage
            rooms={feed.rooms}
            affiliateUrl={settings.live_affiliate_url || ''}
            message={settings.live_message || ''}
          />
        ) : (
          <div className="mt-12 flex flex-col items-center rounded-card border border-dashed border-line-strong bg-surface/50 px-6 py-16 text-center">
            <span className="relative grid size-16 place-items-center rounded-full border border-line bg-surface">
              <Radio className="size-7 text-primary" aria-hidden />
              <span className="absolute inset-0 rounded-full border border-primary/50 animate-pulse-ring" aria-hidden />
            </span>
            <h2 className="mt-5 font-display text-2xl font-extrabold">No rooms are live right now</h2>
            <p className="mt-2 max-w-md text-sm text-foreground-muted">
              {feed.error || settings.live_message || 'The live rooms come and go — check back in a minute.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
