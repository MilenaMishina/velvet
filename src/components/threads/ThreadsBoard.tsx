'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Flame, ImagePlus, Loader2, MessageCircle, MessagesSquare, Pin, Plus, Send, Sparkles, X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { formatRelativeTime } from '@/lib/format';
import type { ThreadItem } from '@/lib/queries';

type Filter = 'latest' | 'pinned' | 'discussed';

interface ThreadUser { id: string; displayName: string; role?: string }

const GRADIENTS = [
  'linear-gradient(135deg,#ff3d7f 0%,#7b2cff 55%,#ff9f4d 100%)',
  'linear-gradient(135deg,#ff9f4d 0%,#ff3d7f 55%,#8f2cff 100%)',
  'linear-gradient(135deg,#9b5cff 0%,#ff4f9a 55%,#ffc266 100%)',
];

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((x) => x[0]?.toUpperCase() || '').join('') || 'V';
}

function ThreadCard({ thread, index }: { thread: ThreadItem; index: number }) {
  const pinned = Boolean(thread.pinnedAt);
  return (
    <article className={cn('thread-card group/thread reveal is-in', pinned && 'thread-card-pinned')} style={{ transitionDelay: `${Math.min(index, 8) * 45}ms` }}>
      <div aria-hidden className="thread-card-glow" />
      <div className="relative flex items-start gap-3.5">
        <span className="thread-avatar" style={{ backgroundImage: GRADIENTS[index % GRADIENTS.length] }}>{initials(thread.authorName)}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.7rem] font-semibold text-foreground-subtle">
            <span className="font-bold text-foreground">{thread.authorName}</span>
            <span aria-hidden>·</span>
            <span suppressHydrationWarning>{formatRelativeTime(thread.createdAt)}</span>
            {pinned ? (
              <span className="inline-flex items-center gap-1 rounded-pill border border-brass/40 bg-brass/10 px-2 py-0.5 text-[0.58rem] font-extrabold uppercase tracking-[0.12em] text-brass">
                <Pin className="size-2.5" aria-hidden /> Pinned
              </span>
            ) : null}
          </div>
          <Link href={`/threads/${thread.id}`} className="mt-1.5 block">
            <h3 className="line-clamp-2 font-display text-[1.15rem] font-extrabold leading-tight tracking-[-0.025em] text-foreground transition-colors group-hover/thread:text-primary sm:text-[1.3rem]">
              {thread.title}
            </h3>
          </Link>
          <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-foreground-muted">{thread.body}</p>
        </div>
        {thread.imageUrl ? (
          <Link href={`/threads/${thread.id}`} className="thread-thumb hidden shrink-0 sm:block" aria-label={thread.title}>
            <img src={thread.imageUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover transition-transform duration-700 group-hover/thread:scale-110" />
          </Link>
        ) : null}
      </div>
      {thread.imageUrl ? (
        <Link href={`/threads/${thread.id}`} className="thread-thumb-mobile mt-3 block sm:hidden" aria-label={thread.title}>
          <img src={thread.imageUrl} alt="" loading="lazy" decoding="async" className="h-44 w-full object-cover" />
        </Link>
      ) : null}
      <div className="relative mt-4 flex items-center justify-between gap-3 border-t border-line/70 pt-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground-muted">
          <MessageCircle className="size-3.5 text-primary" aria-hidden />
          {thread.replyCount} {thread.replyCount === 1 ? 'reply' : 'replies'}
        </span>
        <Link href={`/threads/${thread.id}`} className="inline-flex items-center gap-1.5 text-xs font-extrabold text-foreground-muted transition-colors hover:text-primary">
          Open thread <ArrowUpRight className="size-3.5 transition-transform group-hover/thread:-translate-y-0.5 group-hover/thread:translate-x-0.5" aria-hidden />
        </Link>
      </div>
    </article>
  );
}

/** Public thread feed + signed-in composer. */
export function ThreadsBoard({ threads, user, heading, subheading }: { threads: ThreadItem[]; user: ThreadUser | null; heading: string; subheading: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [filter, setFilter] = useState<Filter>('latest');
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shown = useMemo(() => {
    const list = [...threads];
    if (filter === 'pinned') return list.filter((t) => t.pinnedAt);
    if (filter === 'discussed') return list.sort((a, b) => b.replyCount - a.replyCount || Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return list.sort((a, b) => Number(Boolean(b.pinnedAt)) - Number(Boolean(a.pinnedAt)) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [threads, filter]);

  const uploadImage = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/threads/upload', { method: 'POST', body: fd });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.data?.url) throw new Error(j?.error || 'Upload failed');
      setImageUrl(j.data.url as string);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/threads', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title, body, imageUrl }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.data?.id) throw new Error(j?.error || 'Could not publish the thread.');
      router.push(`/threads/${j.data.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish the thread.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <header className="threads-hero">
        <div aria-hidden className="threads-hero-aurora" />
        <div className="relative max-w-3xl">
          <p className="kicker"><MessagesSquare className="size-3.5" aria-hidden /> Velvet community · 18+</p>
          <h1 className="mt-3 font-display text-4xl font-extrabold leading-[0.95] tracking-[-0.05em] sm:text-6xl">
            {heading || 'Threads'} <span className="signal-text bg-[length:200%_auto] animate-[brandSheen_7s_ease-in-out_infinite]">after dark.</span>
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-foreground-muted sm:text-base">
            {subheading || 'Talk about what you are watching, share a find, ask the room. Signed-in members can start threads and reply.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {user ? (
              <button type="button" onClick={() => setOpen((v) => !v)} className="signal-gradient inline-flex items-center gap-2 rounded-pill px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 active:scale-95">
                {open ? <X className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />} {open ? 'Close composer' : 'Start a thread'}
              </button>
            ) : (
              <Link href="/login?next=%2Fthreads" className="signal-gradient inline-flex items-center gap-2 rounded-pill px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
                <Sparkles className="size-4" aria-hidden /> Sign in to start a thread
              </Link>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/60 px-3.5 py-2 text-xs font-bold text-foreground-muted backdrop-blur">
              <Flame className="size-3.5 text-primary" aria-hidden /> {threads.length} {threads.length === 1 ? 'thread' : 'threads'} live
            </span>
          </div>
        </div>
      </header>

      {user && open ? (
        <form onSubmit={submit} className="thread-composer mt-6">
          <div aria-hidden className="thread-composer-sheen" />
          <div className="relative flex items-center gap-3">
            <span className="thread-avatar" style={{ backgroundImage: GRADIENTS[0] }}>{initials(user.displayName)}</span>
            <div>
              <p className="font-display text-lg font-extrabold leading-none">Start a new thread</p>
              <p className="mt-1 text-xs text-foreground-subtle">Posting as {user.displayName}</p>
            </div>
          </div>
          <div className="relative mt-4 space-y-3">
            <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={4} maxLength={120} placeholder="A title that makes people click…" className="w-full rounded-control border border-line bg-surface-sunken/80 px-4 py-3 font-display text-lg font-bold outline-none transition-colors placeholder:text-foreground-subtle focus:border-primary/70 focus:ring-2 focus:ring-primary/20" />
            <textarea value={body} onChange={(e) => setBody(e.target.value)} required minLength={2} maxLength={5000} rows={4} placeholder="Share the thought, the find or the question…" className="w-full resize-y rounded-control border border-line bg-surface-sunken/80 px-4 py-3 text-sm leading-relaxed outline-none transition-colors placeholder:text-foreground-subtle focus:border-primary/70 focus:ring-2 focus:ring-primary/20" />
            {imageUrl ? (
              <div className="relative inline-block overflow-hidden rounded-control border border-line">
                <img src={imageUrl} alt="Thread attachment preview" className="h-32 w-auto max-w-full object-cover" />
                <button type="button" onClick={() => setImageUrl(null)} aria-label="Remove image" className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/70 text-white hover:bg-black"><X className="size-3.5" aria-hidden /></button>
              </div>
            ) : null}
            {error ? <p role="alert" className="rounded-control border border-danger/40 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">{error}</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadImage(f); e.target.value = ''; }} />
              <button type="button" disabled={uploading || Boolean(imageUrl)} onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-pill border border-line px-3.5 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground disabled:opacity-50">
                {uploading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <ImagePlus className="size-3.5" aria-hidden />}
                {uploading ? 'Uploading…' : imageUrl ? 'Image attached' : 'Add a photo'}
              </button>
              <span className="text-[0.68rem] text-foreground-subtle">One image · up to 8 MB</span>
              <button type="submit" disabled={busy || uploading} className="signal-gradient ml-auto inline-flex items-center gap-2 rounded-pill px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 disabled:opacity-60">
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />} {busy ? 'Publishing…' : 'Publish thread'}
              </button>
            </div>
          </div>
        </form>
      ) : null}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Thread filters">
          {([['latest', 'Latest'], ['pinned', 'Pinned'], ['discussed', 'Most discussed']] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className={cn('chip', filter === id && 'chip-active')}>{label}</button>
          ))}
        </div>
        <p className="text-xs font-semibold text-foreground-subtle">Pinned threads stay on top for everyone.</p>
      </div>

      {shown.length === 0 ? (
        <div className="thread-empty mt-6">
          <span className="mx-auto grid size-14 place-items-center rounded-full border border-primary/35 bg-primary/10"><MessagesSquare className="size-6 text-primary" aria-hidden /></span>
          <p className="mt-4 font-display text-xl font-extrabold">{threads.length === 0 ? 'The room is quiet… for now.' : 'Nothing in this filter yet.'}</p>
          <p className="mt-1 text-sm text-foreground-muted">{user ? 'Be the first to start a thread.' : 'Sign in and open the first thread of the night.'}</p>
        </div>
      ) : (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          {shown.map((t, i) => <ThreadCard key={t.id} thread={t} index={i} />)}
        </div>
      )}
    </div>
  );
}
