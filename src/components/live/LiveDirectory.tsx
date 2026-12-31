'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, ExternalLink, Eye, Globe, Loader2, Maximize, Minimize, Play, RefreshCw, Search, Send, Volume2, VolumeX, X,
} from 'lucide-react';

import {
  LIVE_COUNTRIES, LIVE_GENDERS, LIVE_QUICK_COUNTRIES, LIVE_SORTS, LIVE_TAGS, countryName, liveImage,
  type LiveFeed, type LiveGender, type LiveRoom, type LiveSort,
} from '@/lib/live-shared';
import { formatCompactNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

const PAGE_LIMIT = 48;
const ACCENTS = ['#ff2d55', '#ff7a59', '#a855f7', '#ec4899', '#f97316', '#22d3ee', '#fb7185', '#e879f9'];
const GEO_CACHE_KEY = 'velvet:geo:v1';
const CHAT_NAME_KEY = 'velvet:chatname';

function accentFor(id: number): string {
  return ACCENTS[Math.abs(id) % ACCENTS.length]!;
}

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

/** Sample rooms (Safe mode for Live) use negative ids and carry no stream URL. */
function isSampleRoom(room: LiveRoom): boolean {
  return room.id < 0;
}

async function detectCountry(): Promise<string> {
  try {
    const cached = sessionStorage.getItem(GEO_CACHE_KEY);
    if (cached && /^[a-z]{2}$/.test(cached)) return cached;
  } catch { /* private mode */ }
  try {
    const res = await fetch('/api/geo', { cache: 'no-store' });
    const j = await res.json().catch(() => null);
    const code = String(j?.data?.code || '').toLowerCase();
    if (/^[a-z]{2}$/.test(code)) { try { sessionStorage.setItem(GEO_CACHE_KEY, code); } catch { /* ignore */ } return code; }
  } catch { /* try direct lookup */ }
  try {
    const res = await fetch('https://ipwho.is/', { signal: AbortSignal.timeout(4500) });
    const j = (await res.json()) as { success?: boolean; country_code?: string };
    const code = String(j?.country_code || '').toLowerCase();
    if (j?.success !== false && /^[a-z]{2}$/.test(code)) { try { sessionStorage.setItem(GEO_CACHE_KEY, code); } catch { /* ignore */ } return code; }
  } catch { /* unknown */ }
  return '';
}

/** HLS video player with no native controls — the theater draws its own minimal chrome. */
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
        poster={room.snapshotUrl ? liveImage(room.snapshotUrl) : undefined}
        muted={muted}
        autoPlay
        playsInline
        disablePictureInPicture
        controlsList="nodownload noplaybackrate noremoteplayback"
        onContextMenu={(e) => e.preventDefault()}
        className="size-full bg-black object-contain"
        onPlaying={() => setLoading(false)}
        onError={() => setFailed(true)}
      />
      {loading && !failed ? (
        <span className="pointer-events-none absolute inset-0 grid place-items-center">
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
  const accent = accentFor(room.id);
  const sample = isSampleRoom(room);
  return (
    <button
      type="button"
      onClick={() => onOpen(room)}
      aria-label={`Watch ${room.username} live`}
      className="live-room-card group/card relative block w-full text-left"
      style={{ ['--ta' as string]: accent }}
    >
      <span className="relative block aspect-[3/4] w-full overflow-hidden bg-surface-sunken">
        {room.snapshotUrl ? (
          <img
            src={liveImage(room.snapshotUrl)}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover transition-transform duration-[650ms] ease-out group-hover/card:scale-[1.07]"
          />
        ) : (
          <span className="absolute inset-0 grid place-items-center bg-gradient-to-br from-surface-raised to-surface-sunken p-3 text-center text-xs font-semibold text-foreground-subtle">@{room.username}</span>
        )}
        <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-black/35" />

        {sample ? <span className="live-badge">Sample</span> : <span className="live-badge"><span className="live-dot" aria-hidden /> Live</span>}
        {room.viewers > 0 ? (
          <span className="live-viewers"><Eye className="size-2.5" aria-hidden /> {formatCompactNumber(room.viewers)}</span>
        ) : null}

        <span className="absolute inset-x-2 bottom-2 z-[2] flex items-end justify-between gap-2">
          <span className="min-w-0">
            <span className="block truncate text-[0.86rem] font-extrabold leading-tight text-white drop-shadow">{room.username}</span>
            <span className="mt-0.5 flex items-center gap-1 text-[0.62rem] font-semibold text-white/75">
              {room.country ? <><Globe className="size-2.5" aria-hidden /> {countryName(room.country)}</> : (room.languages[0] || 'Live now')}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1">
            {room.hd ? <span className="rounded bg-brass/95 px-1.5 py-0.5 text-[0.5rem] font-extrabold uppercase tracking-wide text-black">HD</span> : null}
            {room.isNew ? <span className="rounded bg-primary/95 px-1.5 py-0.5 text-[0.5rem] font-extrabold uppercase tracking-wide text-primary-foreground">New</span> : null}
          </span>
        </span>

        <span aria-hidden className="absolute inset-0 z-[1] grid place-items-center opacity-0 transition-opacity duration-300 group-hover/card:opacity-100">
          <span className="signal-gradient grid size-12 place-items-center rounded-full shadow-glow transition-transform duration-300 group-hover/card:scale-105">
            <Play className="size-5 translate-x-[1px] text-primary-foreground" fill="currentColor" />
          </span>
        </span>
      </span>
    </button>
  );
}

function CardSkeleton() {
  return (
    <div className="skeleton-shimmer aspect-[3/4] w-full rounded-2xl" aria-hidden />
  );
}

/* ── Live chat ──────────────────────────────────────────────────────────────── */

interface ChatMessage { id: number; author: string; body: string; createdAt: string }
const CHAT_COLORS = ['#ff6b9a', '#ffb020', '#a78bfa', '#38bdf8', '#34d399', '#fb7185', '#f472b6', '#facc15', '#2dd4bf', '#c084fc'];

function colorFor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return CHAT_COLORS[h % CHAT_COLORS.length]!;
}

function LiveChat({ room }: { room: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastIdRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try { setName(localStorage.getItem(CHAT_NAME_KEY) || ''); } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    let alive = true;
    let timer = 0;
    lastIdRef.current = 0;
    setMessages([]);
    const tick = async () => {
      try {
        const qs = new URLSearchParams({ room });
        if (lastIdRef.current) qs.set('after', String(lastIdRef.current));
        const res = await fetch(`/api/live/chat?${qs.toString()}`, { cache: 'no-store' });
        const j = await res.json().catch(() => null);
        if (!alive) return;
        const list: ChatMessage[] = Array.isArray(j?.data?.messages) ? j.data.messages : [];
        if (list.length) {
          lastIdRef.current = Math.max(lastIdRef.current, ...list.map((m) => Number(m.id) || 0));
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            return [...prev, ...list.filter((m) => !seen.has(m.id))].slice(-150);
          });
        }
      } catch { /* keep polling */ }
      if (alive) timer = window.setTimeout(tick, 2800);
    };
    void tick();
    return () => { alive = false; if (timer) window.clearTimeout(timer); };
  }, [room]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    if (nearBottom) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const saveName = (value: string) => {
    const clean = value.replace(/[^\w -]/g, '').trim().slice(0, 20);
    setName(clean);
    try { localStorage.setItem(CHAT_NAME_KEY, clean); } catch { /* ignore */ }
    setEditingName(false);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/live/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ room, body, name: name || undefined }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.data?.message) throw new Error(j?.error || 'Message was not sent.');
      const msg = j.data.message as ChatMessage;
      lastIdRef.current = Math.max(lastIdRef.current, Number(msg.id) || 0);
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg].slice(-150)));
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message was not sent.');
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  return (
    <div className="live-chat min-h-0 flex-1 border-0 lg:rounded-none lg:border-l lg:border-white/10">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
        <p className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.12em] text-foreground-muted">
          <span className="live-dot !bg-danger" aria-hidden /> Live chat
        </p>
        <button type="button" onClick={() => setEditingName((v) => !v)} className="max-w-[9rem] truncate rounded-pill border border-line px-2.5 py-1 text-[0.62rem] font-bold text-foreground-subtle transition-colors hover:border-primary/50 hover:text-foreground" title="Change your chat name">
          {name ? `as ${name}` : 'Set a name'}
        </button>
      </div>
      {editingName ? (
        <form onSubmit={(e) => { e.preventDefault(); saveName(new FormData(e.currentTarget).get('n')?.toString() || ''); }} className="flex gap-2 border-b border-line px-3 py-2">
          <input name="n" defaultValue={name} maxLength={20} placeholder="Your chat name" aria-label="Chat name" className="field-input !py-1.5 !text-xs" />
          <button type="submit" className="signal-gradient shrink-0 rounded-pill px-3 text-[0.68rem] font-extrabold text-primary-foreground">Save</button>
        </form>
      ) : null}
      <div ref={scrollRef} className="live-chat-scroll" aria-live="polite">
        {messages.length === 0 ? (
          <p className="m-auto py-8 text-center text-xs leading-relaxed text-foreground-subtle">
            No messages yet.<br />Be the first to say hi to {room}.
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="live-msg">
              <span className="font-extrabold" style={{ color: colorFor(m.author) }}>{m.author}</span>
              <span className="text-foreground-muted">: </span>
              <span className="text-foreground/90">{m.body}</span>
            </div>
          ))
        )}
      </div>
      {error ? <p role="alert" className="px-3.5 pt-1 text-[0.66rem] font-semibold text-danger">{error}</p> : null}
      <form onSubmit={send} className="flex items-center gap-2 border-t border-line p-2.5">
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={240}
          placeholder={`Message ${room}…`}
          aria-label="Chat message"
          className="field-input !py-2 !text-[0.8rem]"
        />
        <button type="submit" disabled={sending || !text.trim()} aria-label="Send message" className="signal-gradient grid size-9 shrink-0 place-items-center rounded-full text-primary-foreground shadow-glow transition-transform hover:scale-105 disabled:opacity-50">
          {sending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
        </button>
      </form>
    </div>
  );
}

/* ── Directory ──────────────────────────────────────────────────────────────── */

interface LiveDirectoryProps {
  initial: LiveFeed;
  affiliateUrl: string;
  initialCountry?: string;
}

/**
 * Stripchat-style live directory. On load the visitor's country is detected and
 * the grid shows streamers from that country only; the theater overlay shows
 * only the stream plus a live chat column (no player control bar).
 */
export function LiveDirectory({ initial, affiliateUrl, initialCountry = '' }: LiveDirectoryProps) {
  const [rooms, setRooms] = useState<LiveRoom[]>(initial.rooms);
  const [nextOffset, setNextOffset] = useState(initial.nextOffset);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [totalOnline, setTotalOnline] = useState(initial.total);

  const [gender, setGender] = useState<LiveGender>('all');
  const [country, setCountry] = useState('');
  const [geoCountry, setGeoCountry] = useState('');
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
  const [controlsOn, setControlsOn] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const seqRef = useRef(0);
  const skipFirstFetch = useRef(true);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const theaterRef = useRef<HTMLDivElement | null>(null);
  const controlsTimer = useRef(0);
  const userPickedCountry = useRef(false);

  const fetchFeed = useCallback(async (opts: { offset: number; append?: boolean; refresh?: boolean; countryOverride?: string }) => {
    const seq = ++seqRef.current;
    if (opts.append) setLoadingMore(true);
    else if (opts.refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    const effectiveCountry = opts.countryOverride !== undefined ? opts.countryOverride : country;
    try {
      const params = new URLSearchParams();
      params.set('limit', String(PAGE_LIMIT));
      params.set('offset', String(opts.offset));
      if (gender !== 'all') params.set('gender', gender);
      if (effectiveCountry) params.set('country', effectiveCountry);
      if (tag) params.set('tag', tag);
      if (sort !== 'popular') params.set('sort', sort);
      const res = await fetch(`/api/live/rooms?${params.toString()}`, { cache: 'no-store', signal: AbortSignal.timeout(18000) });
      const json = (await res.json().catch(() => ({}))) as { data?: LiveFeed; error?: string };
      if (seq !== seqRef.current) return;
      if (!res.ok || !json.data) throw new Error(json.error || 'Could not load live rooms.');
      const feed = json.data;
      // The upstream feed silently ignores some country codes and returns a global
      // mix — filter here so a country view only ever shows that country's rooms.
      const filtered = effectiveCountry ? feed.rooms.filter((r) => r.country === effectiveCountry) : feed.rooms;
      setRooms((prev) => {
        if (!opts.append) return filtered;
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...filtered.filter((r) => !seen.has(r.id))];
      });
      setNextOffset(feed.nextOffset);
      setHasMore(feed.hasMore && filtered.length > 0);
      if (feed.total > 0) setTotalOnline(feed.total);
      if (opts.refresh) setStatus(`Live rooms refreshed · ${feed.rooms.length} ${feed.rooms.length === 1 ? 'room' : 'rooms'} loaded`);
    } catch (e) {
      if (seq === seqRef.current) setError(e instanceof Error ? e.message : 'Could not load live rooms.');
    } finally {
      if (seq === seqRef.current) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [gender, country, tag, sort]);

  // Detect the visitor's country once, then show that country's rooms first.
  useEffect(() => {
    let alive = true;
    (async () => {
      let code = initialCountry;
      if (!code) {
        try { code = sessionStorage.getItem(GEO_CACHE_KEY) || ''; } catch { /* ignore */ }
      }
      if (!code) code = await detectCountry();
      if (!alive || !code) return;
      setGeoCountry(code);
      if (!userPickedCountry.current) setCountry(code);
    })();
    return () => { alive = false; };
  }, [initialCountry]);

  // Reload from the top whenever a server-side filter changes (not on first mount).
  useEffect(() => {
    if (skipFirstFetch.current) { skipFirstFetch.current = false; return; }
    void fetchFeed({ offset: 0 });
  }, [gender, country, tag, sort, fetchFeed]);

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

  const pickCountry = (code: string) => {
    userPickedCountry.current = true;
    setCountry(code);
  };

  const clearFilters = () => {
    userPickedCountry.current = true;
    const alreadyDefault = gender === 'all' && !country && !tag && sort === 'popular' && !search.trim() && !hdOnly && !newOnly;
    setGender('all'); setCountry(''); setTag(''); setSort('popular'); setSearch(''); setHdOnly(false); setNewOnly(false);
    if (alreadyDefault) void fetchFeed({ offset: 0, refresh: true, countryOverride: '' });
  };

  const refresh = () => {
    if (refreshing || loading) return;
    void fetchFeed({ offset: 0, refresh: true });
  };

  const loadMore = useCallback(() => {
    if (loading || loadingMore || !hasMore) return;
    void fetchFeed({ offset: nextOffset, append: true });
  }, [loading, loadingMore, hasMore, nextOffset, fetchFeed]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loading) return;
    const obs = new IntersectionObserver((entries) => { if (entries[0]?.isIntersecting) loadMore(); }, { rootMargin: '500px 0px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loading, loadMore]);

  const active = activeId != null ? rooms.find((r) => r.id === activeId) || null : null;
  const activeIndex = active ? visible.findIndex((r) => r.id === active.id) : -1;

  const bumpControls = useCallback(() => {
    setControlsOn(true);
    if (controlsTimer.current) window.clearTimeout(controlsTimer.current);
    controlsTimer.current = window.setTimeout(() => setControlsOn(false), 3200);
  }, []);

  const openRoom = useCallback((room: LiveRoom) => {
    setMuted(true);
    setActiveId(room.id);
    setControlsOn(true);
    if (controlsTimer.current) window.clearTimeout(controlsTimer.current);
    controlsTimer.current = window.setTimeout(() => setControlsOn(false), 3200);
  }, []);
  const closeTheater = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setActiveId(null);
  }, []);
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

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (theaterRef.current) await theaterRef.current.requestFullscreen();
    } catch { /* browser refused */ }
  }, []);

  // Theater keyboard shortcuts + body scroll lock + fullscreen state.
  useEffect(() => {
    if (activeId == null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) setActiveId(null);
      else if (e.key === 'ArrowRight') stepRoom(1);
      else if (e.key === 'ArrowLeft') stepRoom(-1);
      else if (e.key.toLowerCase() === 'f') void toggleFullscreen();
    };
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFs);
      if (controlsTimer.current) window.clearTimeout(controlsTimer.current);
    };
  }, [activeId, stepRoom, toggleFullscreen]);

  useEffect(() => () => { if (controlsTimer.current) window.clearTimeout(controlsTimer.current); }, []);

  const quickCountries = LIVE_QUICK_COUNTRIES.map((code) => LIVE_COUNTRIES.find((c) => c.code === code)).filter((c): c is { code: string; name: string } => Boolean(c));

  return (
    <div className="relative">
      {/* ── Filter deck ─────────────────────────────────────────────────── */}
      <section aria-label="Filter live rooms" className="panel relative overflow-hidden rounded-card p-4 sm:p-5">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(45rem_18rem_at_0%_0%,hsl(345_94%_52%/0.14),transparent_60%)]" />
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
            <button type="button" onClick={() => pickCountry('')} aria-pressed={!country} className={cn('chip shrink-0', !country && 'chip-active')}>All countries</button>
            {geoCountry ? (
              <button type="button" onClick={() => pickCountry(country === geoCountry ? '' : geoCountry)} aria-pressed={country === geoCountry} className={cn('chip shrink-0', country === geoCountry && 'chip-active')}>
                <span aria-hidden className="mr-1">{String.fromCodePoint(...[...geoCountry.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)))}</span>
                {countryName(geoCountry)} · you
              </button>
            ) : null}
            {quickCountries.filter((c) => c.code !== geoCountry).map((c) => (
              <button key={c.code} type="button" onClick={() => pickCountry(country === c.code ? '' : c.code)} aria-pressed={country === c.code} className={cn('chip shrink-0', country === c.code && 'chip-active')}>
                {c.name}
              </button>
            ))}
          </div>
          <select value={country} onChange={(e) => pickCountry(e.target.value)} aria-label="Choose a country" className="h-9 shrink-0 rounded-pill border border-line bg-surface px-3 text-xs font-semibold text-foreground-muted outline-none focus:border-primary/60 sm:ml-auto">
            <option value="">More countries…</option>
            {LIVE_COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </div>
      </section>

      {/* ── Result bar ───────────────────────────────────────────────────── */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-foreground-muted">
          <span className="font-extrabold text-foreground tabular-nums">{visible.length}</span> live {visible.length === 1 ? 'room' : 'rooms'} loaded
          {country ? <> from <span className="font-bold text-foreground">{countryName(country)}</span></> : null}
          {totalOnline > 0 ? <span className="text-foreground-subtle"> · {formatCompactNumber(totalOnline)} models online</span> : null}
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
          <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center rounded-card border border-dashed border-line-strong bg-surface/50 px-6 py-14 text-center">
            <span className="grid size-14 place-items-center rounded-full border border-line bg-surface"><Globe className="size-6 text-foreground-subtle" aria-hidden /></span>
            <h2 className="mt-4 font-display text-xl font-extrabold">
              {country ? `No live rooms from ${countryName(country)} right now` : 'No live rooms match these filters'}
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-foreground-muted">
              {country ? 'Your country goes quiet at times. Explore every room on air instead.' : 'Try another country, category or relax the filters — rooms come and go all night.'}
            </p>
            <button type="button" onClick={country ? () => pickCountry('') : clearFilters} className="signal-gradient mt-5 rounded-pill px-5 py-2 text-xs font-extrabold text-primary-foreground shadow-glow">
              Show all rooms
            </button>
          </div>
        ) : (
          <div className={cn('grid grid-cols-2 gap-x-3 gap-y-4 transition-opacity sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6', loading && 'pointer-events-none opacity-40')}>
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

      {status ? (
        <div role="status" className="animate-toast-in fixed bottom-6 left-1/2 z-[100] -translate-x-1/2 rounded-pill border border-success/30 bg-black/85 px-4 py-2 text-xs font-bold text-white shadow-lifted backdrop-blur-md">
          {status}
        </div>
      ) : null}

      {/* ── Theater: stream only + live chat ─────────────────────────────── */}
      {active ? (
        <div
          ref={theaterRef}
          role="dialog"
          aria-modal="true"
          aria-label={`${active.username} live`}
          className="live-theater-backdrop"
        >
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            {/* Stage */}
            <div
              className={cn('relative flex min-h-0 flex-1 items-center justify-center bg-black', !controlsOn && 'cursor-none')}
              onMouseMove={bumpControls}
              onTouchStart={bumpControls}
              onClick={(e) => { if (e.target === e.currentTarget) closeTheater(); }}
            >
              <div className="absolute inset-0">
                {isSampleRoom(active) ? (
                  <div className="relative size-full">
                    {active.snapshotUrl ? <img src={active.snapshotUrl} alt="" className="absolute inset-0 size-full object-cover opacity-55" /> : null}
                    <div className="absolute inset-0 grid place-items-center p-6 text-center">
                      <div>
                        <p className="font-display text-xl font-extrabold text-white sm:text-2xl">Sample room — stream hidden</p>
                        <p className="mt-1.5 text-sm leading-relaxed text-white/70">Safe mode is on for Live. Real rooms and streams are hidden.</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <HlsVideo key={active.id} room={active} muted={muted} />
                )}
              </div>

              {/* Soft vignette so the controls read on bright streams */}
              <div aria-hidden className={cn('pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/70 to-transparent transition-opacity duration-500', controlsOn ? 'opacity-100' : 'opacity-0')} />

              {/* Top chrome */}
              <div className={cn('absolute inset-x-3 top-3 z-10 flex items-start justify-between gap-2 transition-opacity duration-500', controlsOn ? 'opacity-100' : 'pointer-events-none opacity-0')}>
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {isSampleRoom(active) ? <span className="live-badge !static">Sample</span> : <span className="live-badge !static"><span className="live-dot" aria-hidden /> Live</span>}
                  <span className="truncate rounded-pill bg-black/55 px-2.5 py-1 text-xs font-extrabold text-white backdrop-blur-sm">{active.username}</span>
                  {active.viewers > 0 ? <span className="inline-flex items-center gap-1 rounded-pill bg-black/55 px-2 py-1 text-[0.66rem] font-bold text-white/85 backdrop-blur-sm"><Eye className="size-3" aria-hidden /> {active.viewers.toLocaleString()}</span> : null}
                  {active.hd ? <span className="rounded-md bg-black/55 px-1.5 py-0.5 text-[0.56rem] font-extrabold text-brass backdrop-blur-sm">HD</span> : null}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button type="button" onClick={() => void toggleFullscreen()} aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'} className="grid size-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/85">
                    {isFullscreen ? <Minimize className="size-4" aria-hidden /> : <Maximize className="size-4" aria-hidden />}
                  </button>
                  <button type="button" onClick={closeTheater} aria-label="Close live room" className="grid size-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/85">
                    <X className="size-4" aria-hidden />
                  </button>
                </div>
              </div>

              {/* Side arrows */}
              {activeIndex > 0 ? (
                <button type="button" onClick={() => stepRoom(-1)} aria-label="Previous room" className={cn('absolute left-2 top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-opacity duration-500 hover:bg-black/85', controlsOn ? 'opacity-100' : 'pointer-events-none opacity-0')}>
                  <ChevronLeft className="size-5" aria-hidden />
                </button>
              ) : null}
              {activeIndex >= 0 && activeIndex < visible.length - 1 ? (
                <button type="button" onClick={() => stepRoom(1)} aria-label="Next room" className={cn('absolute right-2 top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-opacity duration-500 hover:bg-black/85', controlsOn ? 'opacity-100' : 'pointer-events-none opacity-0')}>
                  <ChevronRight className="size-5" aria-hidden />
                </button>
              ) : null}

              {/* Bottom chrome — sound + external link only (no control bar) */}
              <div className={cn('absolute inset-x-3 bottom-3 z-10 flex items-center justify-between gap-2 transition-opacity duration-500', controlsOn ? 'opacity-100' : 'pointer-events-none opacity-0')}>
                <span className="inline-flex items-center gap-1.5 rounded-pill bg-black/55 px-2.5 py-1 text-[0.66rem] font-semibold text-white/80 backdrop-blur-sm">
                  {active.country ? <><Globe className="size-3" aria-hidden /> {countryName(active.country)}</> : (active.languages[0] || 'Live now')}
                </span>
                <div className="flex items-center gap-1.5">
                  {!isSampleRoom(active) ? (
                    <>
                      <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Turn sound on' : 'Mute sound'} className="grid size-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/85">
                        {muted ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
                      </button>
                      <a href={profileUrl(active.username, affiliateUrl)} target="_blank" rel="noopener noreferrer" className="signal-gradient inline-flex items-center gap-1.5 rounded-pill px-3.5 py-2 text-xs font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
                        Open on Stripchat <ExternalLink className="size-3.5" aria-hidden />
                      </a>
                    </>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Chat column */}
            <aside className="flex h-[40vh] min-h-0 shrink-0 flex-col border-t border-white/10 bg-[#0a0610] lg:h-auto lg:w-[21.5rem] lg:border-l lg:border-t-0">
              <LiveChat key={active.id} room={active.username} />
            </aside>
          </div>
        </div>
      ) : null}
    </div>
  );
}
