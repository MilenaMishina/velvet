import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Radio } from 'lucide-react';

import { LiveDirectory } from '@/components/live/LiveDirectory';
import { getSettings } from '@/lib/db';
import { getLiveRooms } from '@/lib/live';

export const metadata: Metadata = {
  title: 'Live',
  description: 'Velvet Live — browse live rooms by country, category and more. Powered by Stripchat.',
};
export const dynamic = 'force-dynamic';

export default async function LivePage() {
  const [settings, feed] = await Promise.all([
    getSettings(),
    getLiveRooms({ limit: 60, sort: 'popular' }),
  ]);
  const enabled = settings.live_enabled !== '0';
  const safeLive = settings.safe_mode_live === '1';
  const heading = settings.live_heading || 'Velvet Live';
  const reqHeaders = headers();
  const headerCountry = (reqHeaders.get('cf-ipcountry') || reqHeaders.get('x-vercel-ip-country') || reqHeaders.get('x-country-code') || '').toLowerCase();
  const initialCountry = /^[a-z]{2}$/.test(headerCountry) && headerCountry !== 'xx' ? headerCountry : '';

  return (
    <div className="relative">
      {/* ambient glow */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[34rem] overflow-hidden">
        <div className="hero-aurora absolute inset-0 opacity-60" />
        <div className="hero-grid absolute inset-0 opacity-50" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-background to-transparent" />
      </div>

      <div className="mx-auto max-w-[1720px] px-4 py-8 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="inline-flex items-center gap-2 rounded-pill border border-danger/40 bg-danger/10 px-3 py-1 text-[0.66rem] font-extrabold uppercase tracking-[0.16em] text-danger">
              <span className="relative flex size-2" aria-hidden>
                {enabled ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-danger opacity-70" /> : null}
                <span className="relative inline-flex size-2 rounded-full bg-danger" />
              </span>
              {!enabled ? 'Paused' : safeLive ? 'Sample rooms · Safe mode' : 'Live now'}
            </p>
            <h1 className="mt-3 inline-flex items-center gap-3 font-display text-4xl font-extrabold tracking-[-0.045em] sm:text-6xl">
              <span className="signal-text bg-[length:200%_auto] animate-[brandSheen_7s_ease-in-out_infinite]">{heading}</span>
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-foreground-muted">
              {safeLive
                ? 'Safe mode is on for Live. Real rooms and streams are hidden — 8 sample rooms with generated thumbnails are shown instead.'
                : 'Browse live Stripchat rooms by country, category and popularity. Pick a room to open the theater — nothing plays until you choose.'}
            </p>
          </div>
          <p className="inline-flex w-fit items-center gap-2 rounded-pill border border-line bg-surface/70 px-4 py-2 text-xs font-bold text-foreground-muted backdrop-blur-sm">
            <Radio className="size-3.5 text-primary" aria-hidden /> Live directory · powered by Stripchat
          </p>
        </header>

        <div className="mt-7">
          {!enabled ? (
            <div className="flex flex-col items-center rounded-card border border-dashed border-line-strong bg-surface/50 px-6 py-16 text-center">
              <span className="grid size-16 place-items-center rounded-full border border-line bg-surface"><Radio className="size-7 text-foreground-subtle" aria-hidden /></span>
              <h2 className="mt-5 font-display text-2xl font-extrabold">{heading} is paused</h2>
              <p className="mt-2 max-w-md text-sm text-foreground-muted">{settings.live_message || 'Live rooms are paused for now. Check back soon.'}</p>
            </div>
          ) : feed.rooms.length > 0 ? (
            <LiveDirectory initial={feed} affiliateUrl={settings.live_affiliate_url || ''} initialCountry={initialCountry} />
          ) : (
            <div className="flex flex-col items-center rounded-card border border-dashed border-line-strong bg-surface/50 px-6 py-16 text-center">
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
    </div>
  );
}
