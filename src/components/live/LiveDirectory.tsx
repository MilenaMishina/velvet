'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, ExternalLink, Eye, Globe, Play, RefreshCw, Search, Volume2, VolumeX, X,
} from 'lucide-react';

import {
  LIVE_COUNTRIES, LIVE_GENDERS, LIVE_QUICK_COUNTRIES, LIVE_SORTS, LIVE_TAGS, countryName,
  type LiveFeed, type LiveGender, type LiveRoom, type LiveSort,
} from '@/lib/live-shared';
import { cn } from '@/lib/utils';

const PAGE_LIMIT = 48;

function profileUrl(username: string, affiliateBase: string): string {
  const base = affiliateBase.trim();
  if (base) {
    try {
      const u = new URL(base);
      if (!u.searchParams.has('model')) u.searchParams.set('model', username);
      return u.toString();
    } catch { /* fall through */ }
  }
  return `https://stripchat.com/${encodeURIComponent(username)}`;
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

/** HLS video player: hls.js whenever MSE is available, native HLS only as fallback. */
function HlsVideo({ room, muted }: { room: LiveRoom; muted: boolean }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  useEffect(() => {
    setFailed(false);
    setLoading(true);
    const video = videoRef.current;
    if (!video || !room.streamUrl) return;
    let cancelled = false;
    let hls: { destroy: () => void; startLoad?: () => void; recoverMediaError?: () => void } | null = null;

    const begin = async () => {
      try {
        const mod = await import('hls.js');
        const Hls = mod.default;
        if (cancelled) return;
        // Prefer hls.js whenever MSE is available — some Chromium builds claim native
        // HLS support but then fail to demux the stream.
        if (Hls.isSupported()) {
          const inst = new Hls({ lowLatencyMode: true, liveSyncDurationCount: 3, enableWorker: true });
          hls = inst;
          let retries = 0;
          inst.loadSource(room.streamUrl);
          inst.attachMedia(video);
          inst.on(Hls.Events.MANIFEST_PARSED, () => { if (!cancelled) void video.play().catch(() => {}); });
          inst.on(Hls.Events.ERROR, (_evt, data) => {
            if (!data.fatal || cancelled) return;
            if (data.type === 'networkError' && retries < 2) { retries += 1; inst.startLoad(); }
            else if (data.type === 'mediaError' && retries < 2) { retries += 1; inst.recoverMediaError?.(); }
            else setFailed(true);
          });
          return;
        }
        if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = room.streamUrl;
          void video.play().catch(() => {});
          return;
        }
        setFailed(true);
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void begin();

    return () => {
      cancelled = true;
      try { hls?.destroy(); } catch { /* ignore */ }
      try { video.removeAttribute('src'); video.load(); } catch { /* ignore */ }
    };
  }, [room.streamUrl]);

  return (
    <>
      <video
        key={room.id}
        ref={videoRef}
        poster={room.snapshotUrl || undefined}
        muted={muted}
        autoPlay
        playsInline
        controls
        className="size-full bg-black object-contain"
        onPlaying={() => setLoading(false)}
        onError={() => setFailed(true)}
      />
      {loading && !failed ? (
        <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/50">
          <span className="inline-flex items-center gap-2 rounded-pill bg-black/70 px-4 py-2 text-xs font-bold text-white/90 backdrop-blur-sm">
            <span className="size-3 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden />
            Connecting to {room.username}…
          </span>
        </span>
      ) : null}
      {failed ? (
        <span className="pointer-events-none absolute inset-x-0 bottom-16 mx-auto w-fit max-w-[92%] rounded-pill bg-black/85 px-4 py-2 text-center text-xs font-semibold text-white/90 backdrop-blur-sm">
          This room stopped answering. Close and pick another live room.
        </span>
      ) : null}
    </>
  );
}

function RoomCard({ room, onOpen }: { room: LiveRoom; onOpen: (room: LiveRoom) => void }) {
  const isCouple = room.gender === 'group' || room.gender === 'couple';
  return (
    <button type="button" onClick={() => onOpen(room)} aria-label={`Watch ${room.username} live`} className="group/card relative flex min-w-0 flex-col gap-2 text-left">
      <span className="relative block w-full overflow-hidden rounded-card bg-surface-sunken ring-1 ring-white/[0.06] card-lift">
        <span className="relative block aspect-[3/4] w-full">
          {room.snapshotUrl ? (
            <img
              src={room.snapshotUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute inset-0 size-full object-cover transition-transform duration-[650ms] ease-out group-hover/card:scale-[1.06]"
            />
          ) : (
            <span className="absolute inset-0 grid place-items-center bg-gradient-to-br from-surface-raised to-surface-sunken p-3 text-center text-xs font-semibold text-foreground-subtle">@{room.username}</span>
          )}
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-danger px-1.5 py-0.5 text-[0.56rem] font-extrabold uppercase tracking-[0.1em] text-white shadow-lg">
            <span className="relative flex size-1.5" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-80" />
              <span className="relative inline-flex size-1.5 rounded-full bg-white" />
            </span>
            Live
          </span>
          {room.viewers > 0 ? (
            <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[0.6rem] font-bold text-white backdrop-blur-sm">
              <Eye className="size-2.5" aria-hidden /> {formatCount(room.viewers)}
            </span>
          ) : null}

          <span className="absolute inset-x-2 bottom-2 flex items-end justify-between gap-2">
            <span className="min-w-0">
              <span className="block truncate text-[0.84rem] font-bold leading-tight text-white drop-shadow-sm">{room.username}</span>
              {room.country ? (
                <span className="mt-0.5 inline-flex items-center gap-1 text-[0.62rem] font-semibold text-white/75">
                  <Globe className="size-2.5" aria-hidden /> {countryName(room.country)}
                </span>
              ) : null}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              {room.hd ? <span className="rounded bg-brass/90 px-1.5 py-0.5 text-[0.5rem] font-extrabold uppercase tracking-wide text-black">HD</span> : null}
              {room.isNew ? <span className="rounded bg-primary/90 px-1.5 py-0.5 text-[0.5rem] font-extrabold uppercase tracking-wide text-primary-foreground">New</span> : null}
            </span>
          </span>

          <span aria-hidden className="absolute inset-0 grid place-items-center opacity-0 transition-opacity duration-300 group-hover/card:opacity-100">
            <span className="signal-gradient grid size-12 place-items-center rounded-full shadow-glow transition-transform duration-300 group-hover/card:scale-105">
              <Play className="size-5 translate-x-[1px] text-primary-foreground" fill="currentColor" />
            </span>
          </span>
        </span>
      </span>
      <span className="flex items-center justify-between gap-2 px-0.5 text-[0.66rem] text-foreground-subtle">
        <span className="truncate font-semibold text-foreground-muted">{isCouple ? 'Couple / group' : 'Live now on Stripchat'}</span>
        {room.favorites > 0 ? <span className="shrink-0">{formatCount(room.favorites)} fans</span> : null}
      </span>
    </button>
  );
}

function CardSkeleton() {
  return (
    <div className="space-y-2">
      <div className="skeleton aspect-[3/4] w-full rounded-card" />
      <div className="skeleton h-3 w-3/5" />
      <div className="skeleton h-2.5 w-2/5" />
    </div>
  );
}

interface LiveDirectoryProps {
  initial: LiveFeed;
  affiliateUrl: string;
}

/**
 * Stripchat-style live directory: never starts a stream on load. Visitors browse
 * by gender, category, country or search, then open a room in a clean theater
 * overlay that shows only the video and a slim control bar.
 */
export function LiveDirectory({ initial, affiliateUrl }: LiveDirectoryProps) {
  const [rooms, setRooms] = useState<LiveRoom[]>(initial.rooms);
  const [nextOffset, setNextOffset] = useState(initial.nextOffset);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [totalOnline, setTotalOnline] = useState(initial.total);

  const [gender, setGender] = useState<LiveGender>('all');
  const [country, setCountry] = useState('');
  const [tag, setTag] = useState('');
  const [sort, setSort] = useState<LiveSort>('popular');
  const [search, setSearch] = useState('');
  const [hdOnly, setHdOnly] = useState(false);
  const [newOnly, setNewOnly] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(initial.error || null);
  const [status, setStatus] = useState<string | null>(null);

  const [activeId, setActiveId] = useState<number | null>(null);
  const [muted, setMuted] = useState(true);

  const seqRef = useRef(0);
  const skipFirstFetch = useRef(true);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const fetchFeed = useCallback(async (opts: { offset: number; append?: boolean; refresh?: boolean }) => {
    const seq = ++seqRef.current;
    if (opts.append) setLoadingMore(true);
    else if (opts.refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('limit', String(PAGE_LIMIT));
      params.set('offset', String(opts.offset));
      if (gender !== 'all') params.set('gender', gender);
      if (country) params.set('country', country);
      if (tag) params.set('tag', tag);
      if (sort !== 'popular') params.set('sort', sort);
      const res = await fetch(`/api/live/rooms?${params.toString()}`, { cache: 'no-store', signal: AbortSignal.timeout(18000) });
      const json = (await res.json().catch(() => ({}))) as { data?: LiveFeed; error?: string };
      if (seq !== seqRef.current) return;
      if (!res.ok || !json.data) throw new Error(json.error || 'Could not load live rooms.');
      const feed = json.data;
      setRooms((prev) => {
        if (!opts.append) return feed.rooms;
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...feed.rooms.filter((r) => !seen.has(r.id))];
      });
      setNextOffset(feed.nextOffset);
      setHasMore(feed.hasMore && feed.rooms.length > 0);
      if (feed.total > 0) setTotalOnline(feed.total);
      if (opts.refresh) setStatus(`Live rooms refreshed · ${feed.rooms.length} ${feed.rooms.length === 1 ? 'room' : 'rooms'} loaded`);
    } catch (e) {
      if (seq === seqRef.current) setError(e instanceof Error ? e.message : 'Could not load live rooms.');
    } finally {
      if (seq === seqRef.current) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [gender, country, tag, sort]);

  // Reload from the top whenever a server-side filter changes (not on first mount).
  useEffect(() => {
    if (skipFirstFetch.current) { skipFirstFetch.current = false; return; }
    void fetchFeed({ offset: 0 });
  }, [gender, country, tag, sort, fetchFeed]);

  // Clear the little status toast.
  useEffect(() => {
    if (!status) return;
    const t = window.setTimeout(() => setStatus(null), 2800);
    return () => window.clearTimeout(t);
  }, [status]);

  const visible = useMemo(() => {
    let list = rooms;
    const needle = search.trim().toLowerCase();
    if (needle) list = list.filter((r) => r.username.toLowerCase().includes(needle));
    if (hdOnly) list = list.filter((r) => r.hd);
    if (newOnly) list = list.filter((r) => r.isNew);
    if (gender === 'couple') list = list.filter((r) => r.gender !== 'female');
    return list;
  }, [rooms, search, hdOnly, newOnly, gender]);

  const visibleRef = useRef<LiveRoom[]>(visible);
  visibleRef.current = visible;

  const hasFilters = Boolean(country || tag || hdOnly || newOnly || search.trim() || gender !== 'all' || sort !== 'popular');

  const clearFilters = () => {
    const alreadyDefault = gender === 'all' && !country && !tag && sort === 'popular' && !search.trim() && !hdOnly && !newOnly;
    setGender('all'); setCountry(''); setTag(''); setSort('popular'); setSearch(''); setHdOnly(false); setNewOnly(false);
    if (alreadyDefault) void fetchFeed({ offset: 0, refresh: true });
  };

  const refresh = () => {
    if (refreshing || loading) return;
    void fetchFeed({ offset: 0, refresh: true });
  };

  const loadMore = useCallback(() => {
    if (loading || loadingMore || !hasMore) return;
    void fetchFeed({ offset: nextOffset, append: true });
  }, [loading, loadingMore, hasMore, nextOffset, fetchFeed]);

  // Auto-load the next page when the sentinel scrolls close.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loading) return;
    const obs = new IntersectionObserver((entries) => { if (entries[0]?.isIntersecting) loadMore(); }, { rootMargin: '500px 0px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loading, loadMore]);

  const active = activeId != null ? rooms.find((r) => r.id === activeId) || null : null;
  const activeIndex = active ? visible.findIndex((r) => r.id === active.id) : -1;

  const openRoom = useCallback((room: LiveRoom) => {
    setMuted(true);
    setActiveId(room.id);
  }, []);
  const closeTheater = useCallback(() => setActiveId(null), []);
  const stepRoom = useCallback((dir: number) => {
    setActiveId((cur) => {
      const list = visibleRef.current;
      if (cur == null || list.length === 0) return cur;
      const idx = list.findIndex((r) => r.id === cur);
      if (idx < 0) return cur;
      const next = list[(idx + dir + list.length) % list.length];
      setMuted(true);
      return next ? next.id : cur;
    });
  }, []);

  // Theater keyboard shortcuts + body scroll lock.
  useEffect(() => {
    if (activeId == null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveId(null);
      else if (e.key === 'ArrowRight') stepRoom(1);
      else if (e.key === 'ArrowLeft') stepRoom(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [activeId, stepRoom]);

  const quickCountries = LIVE_QUICK_COUNTRIES.map((code) => LIVE_COUNTRIES.find((c) => c.code === code)).filter((c): c is { code: string; name: string } => Boolean(c));

  return (
    <div className="relative">
      {/* ── Filter deck ─────────────────────────────────────────────────── */}
      <section aria-label="Filter live rooms" className="panel relative overflow-hidden rounded-card p-4 sm:p-5">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(45rem_18rem_at_0%_0%,hsl(345_94%_52%/0.12),transparent_60%)]" />
        <div className="relative flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1" role="tablist" aria-label="Room type">
            {LIVE_GENDERS.map((g) => (
              <button key={g.id} type="button" role="tab" aria-selected={gender === g.id} onClick={() => setGender(g.id)} className={cn('chip shrink-0', gender === g.id && 'chip-active')}>
                {g.label}
              </button>
            ))}
          </div>
          <div className="flex flex-1 items-center gap-2">
            <label className="panel flex h-10 min-w-0 flex-1 items-center gap-2 rounded-pill px-3.5 focus-within:border-primary/60">
              <Search className="size-4 shrink-0 text-foreground-subtle" aria-hidden />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search room or model…" aria-label="Search live rooms" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-foreground-subtle" />
              {search ? (
                <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="grid size-6 shrink-0 place-items-center rounded-full text-foreground-subtle hover:text-foreground"><X className="size-3.5" aria-hidden /></button>
              ) : null}
            </label>
            <select value={sort} onChange={(e) => setSort(e.target.value as LiveSort)} aria-label="Sort live rooms" className="h-10 shrink-0 rounded-pill border border-line bg-surface px-3 text-xs font-bold text-foreground outline-none focus:border-primary/60">
              {LIVE_SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
        </div>

        <div className="relative mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[0.64rem] font-extrabold uppercase tracking-[0.14em] text-foreground-subtle">Categories</span>
          <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1">
            {LIVE_TAGS.map((t) => (
              <button key={t.id} type="button" onClick={() => setTag(tag === t.id ? '' : t.id)} aria-pressed={tag === t.id} className={cn('chip shrink-0', tag === t.id && 'chip-active')}>
                {t.label}
              </button>
            ))}
          </div>
          <span className="hidden h-5 w-px shrink-0 bg-line sm:block" aria-hidden />
          <div className="flex shrink-0 items-center gap-1.5">
            <button type="button" onClick={() => setHdOnly((v) => !v)} aria-pressed={hdOnly} className={cn('chip shrink-0', hdOnly && 'chip-active')}>HD only</button>
            <button type="button" onClick={() => setNewOnly((v) => !v)} aria-pressed={newOnly} className={cn('chip shrink-0', newOnly && 'chip-active')}>New</button>
          </div>
        </div>

        <div className="relative mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[0.64rem] font-extrabold uppercase tracking-[0.14em] text-foreground-subtle"><Globe className="size-3.5" aria-hidden /> Country</span>
          <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1">
            <button type="button" onClick={() => setCountry('')} aria-pressed={!country} className={cn('chip shrink-0', !country && 'chip-active')}>All countries</button>
            {quickCountries.map((c) => (
              <button key={c.code} type="button" onClick={() => setCountry(country === c.code ? '' : c.code)} aria-pressed={country === c.code} className={cn('chip shrink-0', country === c.code && 'chip-active')}>
                {c.name}
              </button>
            ))}
          </div>
          <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Choose a country" className="h-9 shrink-0 rounded-pill border border-line bg-surface px-3 text-xs font-semibold text-foreground-muted outline-none focus:border-primary/60 sm:ml-auto">
            <option value="">More countries…</option>
            {LIVE_COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </div>
      </section>

      {/* ── Result bar ───────────────────────────────────────────────────── */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-foreground-muted">
          <span className="font-extrabold text-foreground tabular-nums">{visible.length}</span> live {visible.length === 1 ? 'room' : 'rooms'} loaded
          {totalOnline > 0 ? <span className="text-foreground-subtle"> · {formatCount(totalOnline)} models online on Stripchat</span> : null}
        </p>
        <div className="flex items-center gap-2">
          {hasFilters ? (
            <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1.5 rounded-pill border border-line px-3.5 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground">
              <X className="size-3.5" aria-hidden /> Clear filters
            </button>
          ) : null}
          <button type="button" onClick={refresh} disabled={refreshing || loading} className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3.5 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground disabled:opacity-60">
            <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} aria-hidden />
            {refreshing ? 'Refreshing…' : 'Refresh rooms'}
          </button>
        </div>
      </div>

      {error && rooms.length > 0 ? (
        <p className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-card border border-warning/35 bg-warning/10 px-4 py-3 text-sm text-warning">
          {error}
          <button type="button" onClick={refresh} className="rounded-pill border border-warning/40 px-3 py-1 text-xs font-bold hover:bg-warning/10">Try again</button>
        </p>
      ) : null}

      {/* ── Room grid ────────────────────────────────────────────────────── */}
      <section aria-label="Live rooms" className="mt-5">
        {loading && visible.length === 0 ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center rounded-card border border-dashed border-line-strong bg-surface/50 px-6 py-14 text-center">
            <span className="grid size-14 place-items-center rounded-full border border-line bg-surface"><Globe className="size-6 text-foreground-subtle" aria-hidden /></span>
            <h2 className="mt-4 font-display text-xl font-extrabold">No live rooms match these filters</h2>
            <p className="mt-1.5 max-w-md text-sm text-foreground-muted">Try another country, category or relax the filters — rooms come and go all night.</p>
            <button type="button" onClick={clearFilters} className="signal-gradient mt-5 rounded-pill px-5 py-2 text-xs font-extrabold text-primary-foreground shadow-glow">Show all rooms</button>
          </div>
        ) : (
          <div className={cn('grid grid-cols-2 gap-x-3 gap-y-6 transition-opacity sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6', loading && 'pointer-events-none opacity-40')}>
            {visible.map((room) => <RoomCard key={room.id} room={room} onOpen={openRoom} />)}
          </div>
        )}
      </section>

      {/* ── Load more ────────────────────────────────────────────────────── */}
      {visible.length > 0 ? (
        <div ref={sentinelRef} className="flex flex-col items-center gap-2 py-10">
          {hasMore ? (
            <button type="button" onClick={loadMore} disabled={loadingMore || loading} className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface/70 px-6 py-2.5 text-sm font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground disabled:opacity-60">
              {loadingMore ? <span className="size-4 animate-spin rounded-full border-2 border-foreground-subtle/40 border-t-foreground" aria-hidden /> : null}
              {loadingMore ? 'Loading more rooms…' : 'Load more rooms'}
            </button>
          ) : (
            <p className="text-xs font-semibold text-foreground-subtle">That&apos;s every room in this view — try another country or category.</p>
          )}
          <p className="max-w-xl text-center text-[0.68rem] leading-relaxed text-foreground-subtle">
            Rooms stream live from Stripchat. Nothing plays until you pick a room. Adults only · 18+.
          </p>
        </div>
      ) : null}

      {/* ── Status toast ─────────────────────────────────────────────────── */}
      {status ? (
        <div role="status" className="animate-toast-in fixed bottom-6 left-1/2 z-[100] -translate-x-1/2 rounded-pill border border-success/30 bg-black/85 px-4 py-2 text-xs font-bold text-white shadow-lifted backdrop-blur-md">
          {status}
        </div>
      ) : null}

      {/* ── Theater overlay: video only ──────────────────────────────────── */}
      {active ? (
        <div role="dialog" aria-modal="true" aria-label={`${active.username} live on Stripchat`} className="fixed inset-0 z-[95] flex items-center justify-center p-2 sm:p-6">
          <button type="button" aria-label="Close live room" onClick={closeTheater} className="absolute inset-0 cursor-default bg-black/90 backdrop-blur-md" />

          <div className="live-modal-in relative z-10 flex w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-black shadow-[0_30px_120px_-20px_rgba(0,0,0,0.95)]">
            <div className="relative aspect-video max-h-[78vh] w-full bg-black">
              <HlsVideo key={active.id} room={active} muted={muted} />

              <button type="button" onClick={closeTheater} aria-label="Close live room" className="absolute right-3 top-3 z-10 grid size-10 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/90">
                <X className="size-5" aria-hidden />
              </button>

              {activeIndex > 0 ? (
                <button type="button" onClick={() => stepRoom(-1)} aria-label="Previous room" className="absolute left-2 top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/85">
                  <ChevronLeft className="size-5" aria-hidden />
                </button>
              ) : null}
              {activeIndex >= 0 && activeIndex < visible.length - 1 ? (
                <button type="button" onClick={() => stepRoom(1)} aria-label="Next room" className="absolute right-2 top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/85">
                  <ChevronRight className="size-5" aria-hidden />
                </button>
              ) : null}

              <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-md bg-danger px-2 py-1 text-[0.58rem] font-extrabold uppercase tracking-[0.1em] text-white">
                  <span className="size-1.5 rounded-full bg-white" aria-hidden /> Live
                </span>
                {active.hd ? <span className="rounded-md bg-black/65 px-1.5 py-0.5 text-[0.58rem] font-extrabold text-brass backdrop-blur-sm">HD</span> : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-black px-3 py-2.5 sm:px-4">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-white/85">
                <span className="truncate text-sm font-extrabold text-white">{active.username}</span>
                {active.viewers > 0 ? <span className="inline-flex items-center gap-1"><Eye className="size-3" aria-hidden /> {active.viewers.toLocaleString()} watching</span> : null}
                {active.country ? <span className="inline-flex items-center gap-1"><Globe className="size-3" aria-hidden /> {countryName(active.country)}</span> : null}
                {active.isNew ? <span className="rounded bg-primary/85 px-1.5 py-0.5 text-[0.55rem] font-extrabold uppercase text-primary-foreground">New</span> : null}
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Turn sound on' : 'Mute sound'} className="inline-flex items-center gap-1.5 rounded-pill border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-white/90 transition-colors hover:bg-white/10">
                  {muted ? <VolumeX className="size-3.5" aria-hidden /> : <Volume2 className="size-3.5" aria-hidden />}
                  {muted ? 'Sound off' : 'Sound on'}
                </button>
                <a href={profileUrl(active.username, affiliateUrl)} target="_blank" rel="noopener noreferrer" className="signal-gradient inline-flex items-center gap-1.5 rounded-pill px-3.5 py-1.5 text-xs font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
                  Open on Stripchat <ExternalLink className="size-3.5" aria-hidden />
                </a>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
