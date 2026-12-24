'use client';

import { useState } from 'react';
import { Heart, Loader2 } from 'lucide-react';

import { formatCompactNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface LikeButtonProps {
  postId: string;
  initialLikes: number;
  initialLiked: boolean;
  signedIn: boolean;
  className?: string;
}

/** Like toggle — signed-in members only (server enforces it too). */
export function LikeButton({ postId, initialLikes, initialLiked, signedIn, className }: LikeButtonProps) {
  const [likes, setLikes] = useState(initialLikes);
  const [liked, setLiked] = useState(initialLiked);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const toggle = async () => {
    if (!signedIn) { setNote('Sign in to like posts.'); return; }
    if (busy) return;
    setBusy(true); setNote(null);
    try {
      const res = await fetch('/api/likes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ postId }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setNote(j?.error || 'Could not save your like.'); return; }
      setLiked(Boolean(j.data.liked)); setLikes(Number(j.data.likes ?? likes));
    } catch { setNote('Could not save your like.'); } finally { setBusy(false); }
  };

  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      <button
        type="button"
        onClick={() => void toggle()}
        aria-pressed={liked}
        disabled={busy}
        className={cn('inline-flex items-center gap-2 rounded-pill px-5 py-2.5 text-sm font-bold transition-colors', liked ? 'signal-gradient text-primary-foreground shadow-glow' : 'border border-line bg-surface text-foreground-muted hover:border-primary/60 hover:text-foreground')}
      >
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Heart className="size-4" fill={liked ? 'currentColor' : 'none'} aria-hidden />}
        {liked ? 'Liked' : 'Like'}
        <span className="tabular-nums opacity-80">{formatCompactNumber(likes)}</span>
      </button>
      {!signedIn ? <a href={`/login?next=/watch/${postId}`} className="text-xs font-semibold text-primary hover:underline">Sign in to like</a> : null}
      {note ? <span className="text-xs text-warning">{note}</span> : null}
    </div>
  );
}
