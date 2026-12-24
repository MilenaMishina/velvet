'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Heart, Loader2, Play } from 'lucide-react';

import { formatCompactNumber } from '@/lib/format';
import type { PostMedia } from '@/lib/queries';
import { cn } from '@/lib/utils';

const VIEW_THRESHOLD_SECONDS = 5;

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
 * Player for one video, or a switchable list when the post holds several.
 * A view is recorded only after this video has actually played for 5 seconds
 * (accumulated), once per visitor per day server-side.
 */
export function WatchPlayer({ postId, media, initialMediaId, initialViews, initialLikes, initialLiked, signedIn }: WatchPlayerProps) {
  const startIdx = Math.max(0, media.findIndex((m) => m.id === initialMediaId));
  const [idx, setIdx] = useState(startIdx >= 0 ? startIdx : 0);
  const current = media[idx] ?? media[0];
  const [views, setViews] = useState(initialViews);
  const [likes, setLikes] = useState(initialLikes);
  const [liked, setLiked] = useState(initialLiked);
  const [likeBusy, setLikeBusy] = useState(false);
  const [likeNote, setLikeNote] = useState<string | null>(null);
  const [viewCounted, setViewCounted] = useState(false);
  const watchedRef = useRef(0);
  const countingRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const sendView = useCallback(async () => {
    if (countingRef.current) return;
    countingRef.current = true;
    try {
      const res = await fetch('/api/views', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ postId }), keepalive: true,
      });
      if (res.ok) {
        const j = await res.json();
        if (typeof j?.data?.views === 'number') setViews(j.data.views);
        setViewCounted(true);
      }
    } catch { /* best effort */ } finally { setTimeout(() => { countingRef.current = false; }, 4000); }
  }, [postId]);

  // Accumulate played time while the video is playing; fire at 5s.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    let last = 0;
    const onPlay = () => { last = v.currentTime; };
    const iv = setInterval(() => {
      if (!v.paused && !v.ended && v.readyState >= 2) {
        const dt = v.currentTime - last;
        last = v.currentTime;
        if (dt > 0 && dt < 2.5) watchedRef.current += dt;
        if (watchedRef.current >= VIEW_THRESHOLD_SECONDS) void sendView();
      } else {
        last = v.currentTime;
      }
    }, 500);
    return () => clearInterval(iv);
  }, [sendView, idx]);

  // Reset watch accumulator when switching videos.
  useEffect(() => { watchedRef.current = 0; }, [idx]);

  const toggleLike = async () => {
    if (!signedIn) { setLikeNote('Sign in to like posts.'); return; }
    if (likeBusy) return;
    setLikeBusy(true); setLikeNote(null);
    try {
      const res = await fetch('/api/likes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ postId }) });
      const j = await res.json();
      if (!res.ok) { setLikeNote(j?.error || 'Could not save your like.'); return; }
      setLiked(Boolean(j.data.liked)); setLikes(Number(j.data.likes ?? likes));
    } catch { setLikeNote('Could not save your like.'); } finally { setLikeBusy(false); }
  };

  if (!current) {
    return <div className="grid aspect-video w-full place-items-center rounded-card border border-line bg-surface text-sm text-foreground-subtle">No playable media found for this post.</div>;
  }

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-card border border-line bg-black">
        {current.kind === 'video' && current.videoUrl ? (
          <video
            ref={videoRef}
            key={current.id}
            src={current.videoUrl}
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
            allowFullScreen
            scrolling="no"
            className="aspect-video w-full border-0 bg-black"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
        {current.kind === 'video' && !viewCounted ? (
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
        <button
          type="button"
          onClick={() => void toggleLike()}
          aria-pressed={liked}
          disabled={likeBusy}
          className={cn('inline-flex items-center gap-2 rounded-pill px-5 py-2.5 text-sm font-bold transition-colors', liked ? 'signal-gradient text-primary-foreground shadow-glow' : 'border border-line bg-surface text-foreground-muted hover:border-primary/60 hover:text-foreground')}
        >
          {likeBusy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Heart className="size-4" fill={liked ? 'currentColor' : 'none'} aria-hidden />}
          {liked ? 'Liked' : 'Like'}
          <span className="tabular-nums opacity-80">{formatCompactNumber(likes)}</span>
        </button>
        <span className="rounded-pill border border-line px-3.5 py-2 text-xs font-semibold text-foreground-muted">
          <span className="tabular-nums text-foreground">{formatCompactNumber(views)}</span> views
        </span>
        {!signedIn ? <a href={`/login?next=/watch/${postId}`} className="text-xs font-semibold text-primary hover:underline">Sign in to like</a> : null}
        {likeNote ? <span className="text-xs text-warning">{likeNote}</span> : null}
      </div>
    </div>
  );
}
