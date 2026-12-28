'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowUpRight, Eye, MapPin, Radio } from 'lucide-react';

import { countryName, liveImage, type LiveRoom } from '@/lib/live-shared';
import { formatCompactNumber } from '@/lib/format';

const ACCENTS = ['#ff2d55', '#ff7a59', '#a855f7', '#ec4899', '#f97316', '#22d3ee', '#fb7185', '#e879f9'];
const GEO_CACHE_KEY = 'velvet:geo:v1';

type State =
  | { phase: 'loading' }
  | { phase: 'ready'; rooms: LiveRoom[]; country: string }
  | { phase: 'empty'; country: string }
  | { phase: 'error' };

async function detectCountry(serverCountry?: string): Promise<string> {
  if (serverCountry && /^[a-z]{2}$/.test(serverCountry)) return serverCountry;
  try {
    const cached = sessionStorage.getItem(GEO_CACHE_KEY);
    if (cached && /^[a-z]{2}$/.test(cached)) return cached;
  } catch { /* private mode */ }
  try {
    const res = await fetch('/api/geo', { cache: 'no-store' });
    const j = await res.json().catch(() => null);
    const code = String(j?.data?.code || '').toLowerCase();
    if (/^[a-z]{2}$/.test(code)) {
      try { sessionStorage.setItem(GEO_CACHE_KEY, code); } catch { /* ignore */ }
      return code;
    }
  } catch { /* try direct lookup */ }
  try {
    const res = await fetch('https://ipwho.is/', { signal: AbortSignal.timeout(4500) });
    const j = (await res.json()) as { success?: boolean; country_code?: string };
    const code = String(j?.country_code || '').toLowerCase();
    if (j?.success !== false && /^[a-z]{2}$/.test(code)) {
      try { sessionStorage.setItem(GEO_CACHE_KEY, code); } catch { /* ignore */ }
      return code;
    }
  } catch { /* unknown */ }
  return '';
}

/**
 * HomeLiveStrip — "Live from {your country}" on the landing page.
 * Detects the visitor's country and shows only streamers broadcasting from it.
 */
export function HomeLiveStrip({ serverCountry = '' }: { serverCountry?: string }) {
  const [state, setState] = useState<State>({ phase: 'loading' });

  useEffect(() => {
    let alive = true;
    (async () => {
      const country = await detectCountry(serverCountry);
      try {
        const qs = new URLSearchParams({ limit: '12', sort: 'popular' });
        if (country) qs.set('country', country);
        const res = await fetch(`/api/live/rooms?${qs.toString()}`, { cache: 'no-store' });
        const j = await res.json().catch(() => null);
        if (!alive) return;
        const allRooms: LiveRoom[] = Array.isArray(j?.data?.rooms) ? j.data.rooms : [];
        // The upstream ignores some country codes and answers with a global mix — keep only the visitor's country.
        const rooms = country ? allRooms.filter((r) => r.country === country) : allRooms;
        if (!res.ok && rooms.length === 0) { setState({ phase: 'error' }); return; }
        setState(rooms.length ? { phase: 'ready', rooms, country } : { phase: 'empty', country });
      } catch {
        if (alive) setState({ phase: 'error' });
      }
    })();
    return () => { alive = false; };
  }, [serverCountry]);

  const label = state.phase === 'ready' || state.phase === 'empty'
    ? (state.country ? `Live from ${countryName(state.country)}` : 'Live right now')
    : 'Live right now';
  const flag = state.phase === 'ready' || state.phase === 'empty'
    ? (state.country ? String.fromCodePoint(...[...state.country.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '')
    : '';

  return (
    <section aria-labelledby="home-live-heading" className="mt-12">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="kicker"><Radio className="size-3.5" aria-hidden /> Velvet Live · on air</p>
          <h2 id="home-live-heading" className="mt-2 inline-flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">
            {flag ? <span aria-hidden className="text-[1.35rem] leading-none">{flag}</span> : null}
            {label}
            <span className="live-badge relative ml-1 !static">
              <span className="live-dot" aria-hidden /> Live
            </span>
          </h2>
        </div>
        <Link href="/live" className="inline-flex items-center gap-1 text-xs font-bold text-foreground-subtle transition-colors hover:text-primary">
          Open Live <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>

      {state.phase === 'loading' ? (
        <div className="live-strip" aria-hidden>
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="skeleton-shimmer h-[14rem] w-[10.5rem] shrink-0 rounded-2xl" />
          ))}
        </div>
      ) : state.phase === 'ready' ? (
        <div className="live-strip no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0">
          {state.rooms.map((room, i) => {
            const accent = ACCENTS[i % ACCENTS.length];
            return (
              <Link
                key={room.id}
                href={`/live?room=${encodeURIComponent(room.username)}`}
                className="live-tile"
                style={{ ['--ta' as string]: accent }}
                aria-label={`${room.username} live with ${room.viewers} viewers`}
              >
                <div className="live-tile-media">
                  <img src={liveImage(room.snapshotUrl)} alt="" loading="lazy" decoding="async" />
                </div>
                <span className="live-badge"><span className="live-dot" aria-hidden /> Live</span>
                <span className="live-viewers"><Eye className="size-2.5" aria-hidden />{formatCompactNumber(room.viewers)}</span>
                <span className="live-tile-body block">
                  <span className="block truncate text-[0.82rem] font-extrabold text-white">{room.username}</span>
                  <span className="mt-0.5 flex items-center gap-1 text-[0.62rem] font-semibold text-white/70">
                    {room.country ? <><MapPin className="size-2.5" aria-hidden />{countryName(room.country)}</> : (room.languages[0] || 'Live now')}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      ) : state.phase === 'empty' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong/70 bg-surface/40 px-5 py-4">
          <p className="text-sm text-foreground-muted">
            No streamers from {state.country ? countryName(state.country) : 'your country'} are live this minute.
          </p>
          <Link href="/live" className="signal-gradient inline-flex items-center gap-1.5 rounded-pill px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
            Explore every room <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface/50 px-5 py-4">
          <p className="text-sm text-foreground-muted">Live rooms could not load right now.</p>
          <Link href="/live" className="inline-flex items-center gap-1.5 rounded-pill border border-line px-4 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-primary">
            Open Live <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      )}
    </section>
  );
}
