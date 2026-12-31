'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';

import { LikeButton } from '@/components/LikeButton';
import { formatCompactNumber } from '@/lib/format';
import type { PostMedia } from '@/lib/queries';
import { cn } from '@/lib/utils';

const VIEW_THRESHOLD_SECONDS = 5;
const FRAME_VIEW_TICK_MS = 500;

interface WatchPlayerProps {
  postId: string;
  media: PostMedia[];
  initialMediaId?: string;
  initialViews: number;
  initialLikes: number;
  initialLiked: boolean;
  signedIn: boolean;
}

/**
 * EroMe and VideoCelebs files reject requests without their own Referer, so they go through /api/video.
 * VideoCelebs links carry short-lived tokens, so the post id goes along and the route resolves a fresh one.
 */
function playbackUrl(url: string, postId: string): string {
  try {
    const parsed = new URL(url);
    if (/^v\d+\.erome\.com$/i.test(parsed.hostname)) {
      return `/api/video?url=${encodeURIComponent(url)}`;
    }
    if (/(^|\.)videocelebs\.net$/i.test(parsed.hostname)) {
      return `/api/video?post=${encodeURIComponent(postId)}&url=${encodeURIComponent(url)}`;
    }
    return url;
  } catch {
    return url;
  }
}

/**
 * Player for one video, or a switchable list when the post holds several.
 *
 * A view is recorded only after five seconds of real watching:
 *  - direct video: accumulated playback time while the video is playing;
 *  - embedded frame: accumulated time while the frame is visible in the tab.
 * Every completed watch counts as a new view, even for the same visitor.
 */
export function WatchPlayer({ postId, media, initialMediaId, initialViews, initialLikes, initialLiked, signedIn }: WatchPlayerProps) {
  const startIdx = Math.max(0, media.findIndex((m) => m.id === initialMediaId));
  const [idx, setIdx] = useState(startIdx >= 0 ? startIdx : 0);
  const current = media[idx] ?? media[0];
  const [views, setViews] = useState(initialViews);
  const [viewCounted, setViewCounted] = useState(false);
  const watchedRef = useRef(0);
  const countedRef = useRef(false);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const sendView = useCallback(async () => {
    if (countedRef.current) return;
    countedRef.current = true;
    try {
      const res = await fetch('/api/views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId }),
        keepalive: true,
      });
      if (res.ok) {
        const j = await res.json().catch(() => null);
        if (typeof j?.data?.views === 'number') setViews(j.data.views);
        setViewCounted(true);
      } else {
        // Let a later attempt retry if the request was rejected (for example offline).
        window.setTimeout(() => { countedRef.current = false; }, 8000);
      }
    } catch {
      window.setTimeout(() => { countedRef.current = false; }, 8000);
    }
  }, [postId]);

  // Count real watch time for direct videos, and visible time for embedded frames.
  useEffect(() => {
    watchedRef.current = 0;
    if (!current) return;

    if (current.kind === 'video' && current.videoUrl) {
      const v = videoRef.current;
      if (!v) return;
      let last = v.currentTime;
      const resetClock = () => { last = v.currentTime; };
      const onTimeUpdate = () => {
        if (v.paused || v.ended) { last = v.currentTime; return; }
        const dt = v.currentTime - last;
        last = v.currentTime;
        if (dt > 0 && dt < 2.5) watchedRef.current += dt;
        if (watchedRef.current >= VIEW_THRESHOLD_SECONDS) void sendView();
      };
      v.addEventListener('play', resetClock);
      v.addEventListener('seeking', resetClock);
      v.addEventListener('seeked', resetClock);
      v.addEventListener('timeupdate', onTimeUpdate);
      return () => {
        v.removeEventListener('play', resetClock);
        v.removeEventListener('seeking', resetClock);
        v.removeEventListener('seeked', resetClock);
        v.removeEventListener('timeupdate', onTimeUpdate);
      };
    }

    if (current.kind === 'iframe') {
      const el = frameRef.current;
      if (!el) return;
      let visible = false;
      let last = performance.now();
      const io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          visible = Boolean(entry && entry.isIntersecting && entry.intersectionRatio >= 0.5);
          last = performance.now();
        },
        { threshold: [0, 0.5, 1] },
      );
      io.observe(el);
      const iv = window.setInterval(() => {
        const now = performance.now();
        const dt = Math.min(1000, Math.max(0, now - last));
        last = now;
        if (visible && document.visibilityState === 'visible') {
          watchedRef.current += dt / 1000;
          if (watchedRef.current >= VIEW_THRESHOLD_SECONDS) void sendView();
        }
      }, FRAME_VIEW_TICK_MS);
      return () => {
        io.disconnect();
        window.clearInterval(iv);
      };
    }
  }, [current, idx, sendView]);

  if (!current) {
    return <div className="grid aspect-video w-full place-items-center rounded-card border border-line bg-surface text-sm text-foreground-subtle">No playable media found for this post.</div>;
  }

  const isDirectVideo = current.kind === 'video' && Boolean(current.videoUrl);
  const sourceUrl = isDirectVideo ? playbackUrl(current.videoUrl as string, postId) : '';

  return (
    <div className="space-y-4">
      <div ref={frameRef} className="relative overflow-hidden rounded-card border border-line bg-black shadow-lifted ring-1 ring-white/[0.06]">
        {isDirectVideo ? (
          <video
            ref={videoRef}
            key={current.id}
            src={sourceUrl}
            poster={current.thumbnailUrl || undefined}
            controls
            playsInline
            preload="metadata"
            className="max-h-[78vh] w-full bg-black object-contain"
          />
        ) : (
          <iframe
            key={current.id}
            src={current.embedUrl}
            title="Embedded video player"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            scrolling="no"
            loading="lazy"
            className="aspect-video w-full border-0 bg-black"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
        {!viewCounted ? (
          <span className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-pill bg-black/70 px-2.5 py-1 text-[0.66rem] font-semibold text-white/85 backdrop-blur-sm">
            <Play className="size-3" aria-hidden /> {VIEW_THRESHOLD_SECONDS}s counts as a view
          </span>
        ) : null}
      </div>

      {/* Per-video switcher when the post holds more than one video */}
      {media.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          {media.map((m, i) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setIdx(i)}
              className={cn('flex items-center gap-2 rounded-control border px-2 py-1.5 text-xs font-semibold transition-colors', i === idx ? 'border-primary bg-primary/10 text-foreground' : 'border-line text-foreground-muted hover:text-foreground')}
            >
              <span className="relative block h-9 w-12 overflow-hidden rounded bg-surface-sunken">
                {m.thumbnailUrl ? <img src={m.thumbnailUrl} alt="" className="size-full object-cover" /> : null}
              </span>
              Video {i + 1}
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <LikeButton postId={postId} initialLikes={initialLikes} initialLiked={initialLiked} signedIn={signedIn} />
        <span className="rounded-pill border border-line px-3.5 py-2 text-xs font-semibold text-foreground-muted">
          <span className="tabular-nums text-foreground">{formatCompactNumber(views)}</span> views
        </span>
      </div>
    </div>
  );
}
