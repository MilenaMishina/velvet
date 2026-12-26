'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ExternalLink, Play, RefreshCw, Volume2 } from 'lucide-react';

import type { LiveRoom } from '@/lib/live';
import { cn } from '@/lib/utils';

/** Outbound Stripchat link — uses the operator's tracking link when set. */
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

interface LiveStageProps {
  rooms: LiveRoom[];
  affiliateUrl: string;
  message?: string;
}

/** HLS video player: native on Safari, hls.js everywhere else. */
function HlsVideo({ room, muted, autoPlay }: { room: LiveRoom; muted: boolean; autoPlay: boolean }) {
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
    let hls: { destroy: () => void; startLoad?: () => void } | null = null;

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
            else if (data.type === 'mediaError' && retries < 2) { retries += 1; inst.recoverMediaError(); }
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
        autoPlay={autoPlay}
        playsInline
        controls
        className="size-full bg-black object-contain"
        onPlaying={() => setLoading(false)}
        onError={() => setFailed(true)}
      />
      {loading && !failed ? (
        <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/40">
          <span className="inline-flex items-center gap-2 rounded-pill bg-black/70 px-4 py-2 text-xs font-bold text-white/90 backdrop-blur-sm">
            <span className="size-3 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden />
            Connecting to {room.username}…
          </span>
        </span>
      ) : null}
      {failed ? (
        <span className="pointer-events-none absolute inset-x-0 bottom-14 mx-auto w-fit max-w-[92%] rounded-pill bg-black/80 px-4 py-2 text-center text-xs font-semibold text-white/90 backdrop-blur-sm">
          This room stopped answering. Pick another live room below.
        </span>
      ) : null}
    </>
  );
}

export function LiveStage({ rooms, affiliateUrl }: LiveStageProps) {
  const router = useRouter();
  const [activeId, setActiveId] = useState<number>(rooms[0]?.id ?? 0);
  const [muted, setMuted] = useState(true);
  const [hdOnly, setHdOnly] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const playerRef = useRef<HTMLDivElement | null>(null);

  // If the feed refreshes and the active room left, fall back to the first room.
  useEffect(() => {
    if (rooms.length && !rooms.some((r) => r.id === activeId)) setActiveId(rooms[0]!.id);
  }, [rooms, activeId]);

  const visible = useMemo(() => (hdOnly ? rooms.filter((r) => r.hd) : rooms), [rooms, hdOnly]);
  const active = visible.find((r) => r.id === activeId) || visible[0] || rooms[0] || null;
  const others = visible.filter((r) => r.id !== active?.id);

  const pick = useCallback((room: LiveRoom) => {
    setActiveId(room.id);
    setMuted(true);
    const el = playerRef.current;
    if (el) {
      const top = el.getBoundingClientRect().top + window.scrollY - 84;
      if (window.scrollY > top + 40) window.scrollTo({ top, behavior: 'smooth' });
    }
  }, []);

  const refresh = () => {
    setRefreshing(true);
    router.refresh();
    window.setTimeout(() => setRefreshing(false), 1400);
  };

  if (!active) return null;
  const profileHref = profileUrl(active.username, affiliateUrl);

  return (
    <div className="mt-8 space-y-10">
      {/* ── Featured live stage ─────────────────────────────────────────── */}
      <section ref={playerRef} className="panel overflow-hidden rounded-card shadow-lifted">
        <div className="relative aspect-video max-h-[74vh] w-full bg-black">
          <HlsVideo key={active.id} room={active} muted={muted} autoPlay />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/70 via-black/20 to-transparent" />

          <div className="pointer-events-none absolute left-4 top-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-pill bg-danger px-2.5 py-1 text-[0.66rem] font-extrabold uppercase tracking-[0.12em] text-white shadow-lg">
              <span className="relative flex size-1.5" aria-hidden>
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-80" />
                <span className="relative inline-flex size-1.5 rounded-full bg-white" />
              </span>
              Live
            </span>
            <span className="rounded-pill bg-black/65 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">@{active.username}</span>
            {active.viewers > 0 ? (
              <span className="rounded-pill bg-black/65 px-3 py-1 text-xs font-semibold text-white/85 backdrop-blur-sm">
                {active.viewers.toLocaleString()} watching
              </span>
            ) : null}
            {active.hd ? <span className="rounded-pill bg-black/65 px-2 py-1 text-[0.62rem] font-extrabold text-brass backdrop-blur-sm">HD</span> : null}
          </div>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            title={muted ? 'Turn sound on' : 'Mute sound'}
            aria-label={muted ? 'Turn sound on' : 'Mute sound'}
            className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-pill bg-black/65 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-sm transition-colors hover:bg-black/85"
          >
            <Volume2 className={cn('size-3.5', muted && 'opacity-50')} aria-hidden />
            {muted ? 'Sound off' : 'Sound on'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <p className="font-display text-lg font-extrabold leading-tight">
              {active.username}
              {active.isNew ? <span className="ml-2 rounded-pill bg-primary/15 px-2 py-0.5 align-middle text-[0.6rem] font-extrabold uppercase tracking-wider text-primary">New</span> : null}
            </p>
            <p className="text-xs font-semibold text-foreground-subtle">Live room on Stripchat · switches rooms instantly</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={refresh}
              className="inline-flex items-center gap-1.5 rounded-pill border border-line px-3.5 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground"
            >
              <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} aria-hidden /> Refresh
            </button>
            <a
              href={profileHref}
              target="_blank"
              rel="noopener noreferrer"
              className="signal-gradient inline-flex items-center gap-1.5 rounded-pill px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5"
            >
              Open on Stripchat <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </div>
        </div>
      </section>

      {/* ── Room grid ───────────────────────────────────────────────────── */}
      <section aria-labelledby="live-rooms-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="live-rooms-heading" className="font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">Live rooms</h2>
            <p className="mt-1 text-sm text-foreground-muted">Tap any room to play it in the stage above.</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setHdOnly(false)} className={cn('chip', !hdOnly && 'chip-active')}>All rooms</button>
            <button type="button" onClick={() => setHdOnly(true)} className={cn('chip', hdOnly && 'chip-active')}>HD only</button>
          </div>
        </div>

        {others.length === 0 ? (
          <p className="rounded-card border border-line bg-surface/60 p-6 text-sm text-foreground-muted">More rooms will appear here as they come online.</p>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
            {others.map((room) => (
              <button
                key={room.id}
                type="button"
                onClick={() => pick(room)}
                aria-label={`Watch ${room.username} live`}
                className="group/card relative flex min-w-0 flex-col gap-2 text-left"
              >
                <span className="relative block w-full overflow-hidden rounded-card bg-surface-sunken ring-1 ring-white/[0.05] card-lift">
                  <span className="relative block aspect-[3/4] w-full">
                    {room.snapshotUrl ? (
                      <img
                        src={room.snapshotUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 size-full object-cover transition-transform duration-[600ms] ease-out group-hover/card:scale-[1.05]"
                      />
                    ) : (
                      <span className="absolute inset-0 grid place-items-center bg-gradient-to-br from-surface-raised to-surface-sunken text-xs font-semibold text-foreground-subtle">@{room.username}</span>
                    )}
                    <span aria-hidden className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                    <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-danger px-1.5 py-0.5 text-[0.58rem] font-extrabold uppercase tracking-[0.1em] text-white">
                      <span className="size-1.5 rounded-full bg-white" aria-hidden /> Live
                    </span>
                    {room.viewers > 0 ? (
                      <span className="absolute right-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[0.6rem] font-bold text-white backdrop-blur-sm">
                        {room.viewers >= 1000 ? `${(room.viewers / 1000).toFixed(1)}k` : room.viewers}
                      </span>
                    ) : null}
                    <span aria-hidden className="absolute inset-0 grid place-items-center opacity-0 transition-opacity duration-300 group-hover/card:opacity-100">
                      <span className="signal-gradient grid size-11 place-items-center rounded-full shadow-glow">
                        <Play className="size-4 translate-x-[1px] text-primary-foreground" fill="currentColor" />
                      </span>
                    </span>
                  </span>
                </span>
                <span className="min-w-0 px-0.5">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[0.86rem] font-semibold leading-snug transition-colors group-hover/card:text-primary">{room.username}</span>
                    {room.hd ? <span className="shrink-0 rounded bg-brass/15 px-1.5 py-0.5 text-[0.55rem] font-extrabold uppercase text-brass">HD</span> : null}
                  </span>
                  <span className="mt-0.5 block text-[0.68rem] text-foreground-subtle">Live now on Stripchat</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
