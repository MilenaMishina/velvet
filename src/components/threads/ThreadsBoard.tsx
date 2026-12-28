'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight, Eye, Flame, ImagePlus, Loader2, MessageCircle, MessagesSquare, Pin, Plus, Send, Settings2, Sparkles, UserPlus, X,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { formatCompactNumber, formatRelativeTime } from '@/lib/format';
import { CATEGORY_META, THREAD_CATEGORIES, THREAD_PREFIXES, categoryAccent, categoryLabel, categorySlug } from '@/lib/forum';
import type { ForumStats, ThreadItem } from '@/lib/queries';

type Filter = 'latest' | 'pinned' | 'discussed';

interface ThreadUser { id: string; displayName: string; role?: string; username?: string | null; avatarUrl?: string | null }

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((x) => x[0]?.toUpperCase() || '').join('') || 'V';
}

function Avatar({ name, url, accent, className }: { name: string; url?: string | null; accent: string; className?: string }) {
  return (
    <span className={cn('forum-avatar', className)} style={{ ['--ca' as string]: accent }}>
      {url ? <img src={url} alt="" loading="lazy" /> : initials(name)}
    </span>
  );
}

function authorHref(username?: string | null) {
  return username ? `/@${username}` : null;
}

function ThreadRow({ thread }: { thread: ThreadItem }) {
  const accent = categoryAccent(thread.category);
  const pinned = Boolean(thread.pinnedAt);
  const href = authorHref(thread.authorUsername);
  const lastIsAuthor = thread.replyCount === 0;
  return (
    <li className="forum-row lg:grid-cols-[2.5rem_minmax(0,1fr)_4.25rem_3.75rem_10.5rem]" style={{ ['--ca' as string]: accent }}>
      {href ? (
        <Link href={href} className="hidden lg:block" aria-label={`${thread.authorName}'s profile`}>
          <Avatar name={thread.authorName} url={thread.authorAvatar} accent={accent} />
        </Link>
      ) : (
        <span className="hidden lg:block"><Avatar name={thread.authorName} url={thread.authorAvatar} accent={accent} /></span>
      )}

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {pinned ? (
            <span className="inline-flex items-center gap-1 rounded-[0.4rem] border border-brass/40 bg-brass/10 px-1.5 py-0.5 text-[0.56rem] font-extrabold uppercase tracking-[0.1em] text-brass">
              <Pin className="size-2.5" aria-hidden /> Pinned
            </span>
          ) : null}
          <span className="forum-prefix" style={{ ['--ca' as string]: accent }}>{thread.prefix || categoryLabel(thread.category)}</span>
          <Link href={`/threads/${thread.id}`} className="min-w-0">
            <span className="forum-title line-clamp-2 text-[0.92rem] text-foreground sm:text-[0.98rem]">{thread.title}</span>
          </Link>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.66rem] font-semibold text-foreground-subtle lg:hidden">
          {href ? <Link href={href} className="font-bold text-foreground-muted hover:text-primary">{thread.authorName}</Link> : <span className="font-bold text-foreground-muted">{thread.authorName}</span>}
          <span aria-hidden>·</span>
          <span suppressHydrationWarning>{formatRelativeTime(thread.createdAt)}</span>
          <span aria-hidden>·</span>
          <span>{thread.replyCount} replies</span>
          <span aria-hidden>·</span>
          <span>{formatCompactNumber(thread.views)} views</span>
        </div>
        <div className="mt-1 hidden items-center gap-2 text-[0.66rem] font-semibold text-foreground-subtle lg:flex">
          <span className="hidden xl:inline" style={{ color: accent }}>{categoryLabel(thread.category)}</span>
          <span className="hidden xl:inline" aria-hidden>·</span>
          {href ? <Link href={href} className="font-bold text-foreground-muted transition-colors hover:text-primary">{thread.authorName}</Link> : <span className="font-bold text-foreground-muted">{thread.authorName}</span>}
          <span aria-hidden>·</span>
          <span suppressHydrationWarning>{formatRelativeTime(thread.createdAt)}</span>
        </div>
      </div>

      <div className="hidden text-center lg:block">
        <span className="forum-stat-num block text-foreground">{formatCompactNumber(thread.replyCount)}</span>
        <span className="text-[0.56rem] font-bold uppercase tracking-[0.1em] text-foreground-subtle">replies</span>
      </div>
      <div className="hidden text-center lg:block">
        <span className="forum-stat-num block text-foreground-muted">{formatCompactNumber(thread.views)}</span>
        <span className="text-[0.56rem] font-bold uppercase tracking-[0.1em] text-foreground-subtle">views</span>
      </div>

      <Link href={`/threads/${thread.id}`} className="hidden min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-surface-raised/70 lg:flex" aria-label={`Open ${thread.title}`}>
        <Avatar name={lastIsAuthor ? thread.authorName : thread.authorName} url={lastIsAuthor ? thread.authorAvatar : null} accent={accent} className="!size-7 !rounded-lg !text-[0.6rem]" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.7rem] font-bold text-foreground-muted">{lastIsAuthor ? 'Started by' : 'Last reply'} {thread.authorName.split(' ')[0]}</span>
          <span className="block truncate text-[0.62rem] text-foreground-subtle" suppressHydrationWarning>{formatRelativeTime(thread.updatedAt)}</span>
        </span>
        <ArrowUpRight className="size-3.5 shrink-0 text-foreground-subtle" aria-hidden />
      </Link>
    </li>
  );
}

/** BHW-style forum board + signed-in composer with category, prefix and image settings. */
export function ThreadsBoard({ threads, forum, user, heading, subheading }: { threads: ThreadItem[]; forum: ForumStats; user: ThreadUser | null; heading: string; subheading: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [filter, setFilter] = useState<Filter>('latest');
  const [category, setCategory] = useState<string>('all');
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [newCategory, setNewCategory] = useState('general');
  const [prefix, setPrefix] = useState<string>('Discussion');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: threads.length };
    for (const t of threads) map[t.category] = (map[t.category] || 0) + 1;
    return map;
  }, [threads]);

  const shown = useMemo(() => {
    let list = [...threads];
    if (category !== 'all') list = list.filter((t) => t.category === category);
    if (filter === 'pinned') list = list.filter((t) => t.pinnedAt);
    if (filter === 'discussed') return list.sort((a, b) => b.replyCount - a.replyCount || Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return list.sort((a, b) => Number(Boolean(b.pinnedAt)) - Number(Boolean(a.pinnedAt)) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [threads, filter, category]);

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
        body: JSON.stringify({ title, body, imageUrl, category: newCategory, prefix }),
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
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-2xl">
            <p className="kicker"><MessagesSquare className="size-3.5" aria-hidden /> Velvet community · 18+</p>
            <h1 className="mt-2.5 font-display text-3xl font-extrabold leading-[0.98] tracking-[-0.045em] sm:text-5xl">
              {heading || 'Threads'} <span className="signal-text bg-[length:200%_auto] animate-[brandSheen_7s_ease-in-out_infinite]">after dark.</span>
            </h1>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-foreground-muted">
              {subheading || 'Talk about what you are watching, share a find, ask the room. Signed-in members can start threads and reply.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {user ? (
              <button type="button" onClick={() => setOpen((v) => !v)} className="signal-gradient inline-flex items-center gap-2 rounded-pill px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 active:scale-95">
                {open ? <X className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />} {open ? 'Close composer' : 'Start a thread'}
              </button>
            ) : (
              <Link href="/login?next=%2Fthreads" className="signal-gradient inline-flex items-center gap-2 rounded-pill px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
                <Sparkles className="size-4" aria-hidden /> Sign in to post
              </Link>
            )}
            <Link href="/signup" className="inline-flex items-center gap-1.5 rounded-pill border border-line px-4 py-2.5 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-primary">
              <UserPlus className="size-3.5" aria-hidden /> Join free
            </Link>
          </div>
        </div>
      </header>

      {user && open ? (
        <form onSubmit={submit} className="thread-composer mt-6">
          <div aria-hidden className="thread-composer-sheen" />
          <div className="relative flex flex-wrap items-center gap-3">
            <Avatar name={user.displayName} url={user.avatarUrl} accent="#ff3d7f" />
            <div className="min-w-0">
              <p className="font-display text-lg font-extrabold leading-none">Start a new thread</p>
              <p className="mt-1 text-xs text-foreground-subtle">Posting as {user.displayName}</p>
            </div>
            <span className="ml-auto inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/60 px-3 py-1 text-[0.62rem] font-bold uppercase tracking-[0.1em] text-foreground-subtle">
              <Settings2 className="size-3" aria-hidden /> Thread settings
            </span>
          </div>
          <div className="relative mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={4} maxLength={120} placeholder="A title that makes people click…" className="w-full rounded-control border border-line bg-surface-sunken/80 px-4 py-3 font-display text-lg font-bold outline-none transition-colors placeholder:text-foreground-subtle focus:border-primary/70 focus:ring-2 focus:ring-primary/20" />
              <div className="flex gap-2">
                <label className="min-w-0">
                  <span className="sr-only">Section</span>
                  <select value={newCategory} onChange={(e) => setNewCategory(e.target.value)} className="h-full w-full rounded-control border border-line bg-surface-sunken/80 px-3 text-xs font-bold text-foreground-muted outline-none focus:border-primary/70 sm:w-auto">
                    {THREAD_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_META[c].label}</option>)}
                  </select>
                </label>
                <label>
                  <span className="sr-only">Prefix</span>
                  <select value={prefix} onChange={(e) => setPrefix(e.target.value)} className="h-full w-full rounded-control border border-line bg-surface-sunken/80 px-3 text-xs font-bold text-foreground-muted outline-none focus:border-primary/70">
                    {THREAD_PREFIXES.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </label>
              </div>
            </div>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} required minLength={2} maxLength={5000} rows={5} placeholder="Share the thought, the find or the question…" className="w-full resize-y rounded-control border border-line bg-surface-sunken/80 px-4 py-3 text-sm leading-relaxed outline-none transition-colors placeholder:text-foreground-subtle focus:border-primary/70 focus:ring-2 focus:ring-primary/20" />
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
                {uploading ? 'Uploading…' : imageUrl ? 'Image attached' : 'Attach an image'}
              </button>
              <span className="text-[0.68rem] text-foreground-subtle">One image · up to 8 MB</span>
              <button type="submit" disabled={busy || uploading} className="signal-gradient ml-auto inline-flex items-center gap-2 rounded-pill px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 disabled:opacity-60">
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />} {busy ? 'Publishing…' : 'Publish thread'}
              </button>
            </div>
          </div>
        </form>
      ) : null}

      <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1fr)_17.5rem]">
        {/* ── Board ─────────────────────────────────────────────────────────── */}
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Thread sections">
            <button type="button" role="tab" aria-selected={category === 'all'} onClick={() => setCategory('all')} className={cn('chip', category === 'all' && 'chip-active')}>
              All sections <span className="ml-1 opacity-60">{counts.all || 0}</span>
            </button>
            {THREAD_CATEGORIES.map((c) => (
              <button key={c} type="button" role="tab" aria-selected={category === c} onClick={() => setCategory(c)} className={cn('chip', category === c && 'chip-active')} style={category === c ? { borderColor: `${CATEGORY_META[c].accent}88`, color: CATEGORY_META[c].accent } : undefined}>
                <span aria-hidden className="mr-1 inline-block size-1.5 rounded-full" style={{ background: CATEGORY_META[c].accent }} />
                {CATEGORY_META[c].label} <span className="ml-0.5 opacity-60">{counts[c] || 0}</span>
              </button>
            ))}
          </div>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Thread filters">
              {([['latest', 'Latest'], ['pinned', 'Pinned'], ['discussed', 'Most discussed']] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className={cn('chip', filter === id && 'chip-active')}>{label}</button>
              ))}
            </div>
            <p className="inline-flex items-center gap-1.5 text-[0.68rem] font-semibold text-foreground-subtle">
              <Flame className="size-3.5 text-primary" aria-hidden /> {threads.length} {threads.length === 1 ? 'thread' : 'threads'} on the board
            </p>
          </div>

          {shown.length === 0 ? (
            <div className="thread-empty">
              <span className="mx-auto grid size-14 place-items-center rounded-full border border-primary/35 bg-primary/10"><MessagesSquare className="size-6 text-primary" aria-hidden /></span>
              <p className="mt-4 font-display text-xl font-extrabold">{threads.length === 0 ? 'The board is quiet… for now.' : 'Nothing in this section yet.'}</p>
              <p className="mt-1 text-sm text-foreground-muted">{user ? 'Be the first to start a thread here.' : 'Sign in and open the first thread of the night.'}</p>
            </div>
          ) : (
            <div className="forum-shell">
              <div className="forum-head lg:grid-cols-[2.5rem_minmax(0,1fr)_4.25rem_3.75rem_10.5rem]">
                <span aria-hidden />
                <span>Topic</span>
                <span className="text-center">Replies</span>
                <span className="text-center">Views</span>
                <span>Last post</span>
              </div>
              <ul>
                {shown.map((t) => <ThreadRow key={t.id} thread={t} />)}
              </ul>
            </div>
          )}
        </div>

        {/* ── Sidebar ───────────────────────────────────────────────────────── */}
        <aside className="space-y-4">
          <div className="forum-side-card">
            <div className="forum-side-head">Forum statistics</div>
            <div className="py-1.5">
              <div className="forum-stat-row"><span className="text-foreground-muted">Members</span><span className="forum-stat-num">{formatCompactNumber(forum.members)}</span></div>
              <div className="forum-stat-row"><span className="text-foreground-muted">Threads</span><span className="forum-stat-num">{formatCompactNumber(forum.threads)}</span></div>
              <div className="forum-stat-row"><span className="text-foreground-muted">Replies</span><span className="forum-stat-num">{formatCompactNumber(forum.replies)}</span></div>
            </div>
            {forum.newestMember ? (
              <div className="flex items-center gap-2.5 border-t border-line/70 px-3.5 py-3">
                <Avatar name={forum.newestMember.displayName} url={forum.newestMember.avatarUrl} accent="#a855f7" className="!size-8" />
                <div className="min-w-0">
                  <p className="text-[0.6rem] font-extrabold uppercase tracking-[0.12em] text-foreground-subtle">Newest member</p>
                  {forum.newestMember.username ? (
                    <Link href={`/@${forum.newestMember.username}`} className="block truncate text-sm font-bold hover:text-primary">{forum.newestMember.displayName}</Link>
                  ) : (
                    <p className="truncate text-sm font-bold">{forum.newestMember.displayName}</p>
                  )}
                </div>
              </div>
            ) : null}
          </div>

          {forum.topPosters.length > 0 ? (
            <div className="forum-side-card">
              <div className="forum-side-head">Top posters</div>
              <ul className="py-1.5">
                {forum.topPosters.map((p, i) => (
                  <li key={`${p.displayName}-${i}`} className="flex items-center gap-2.5 px-3.5 py-1.5">
                    <span className="w-4 text-center font-display text-xs font-extrabold text-brass">{i + 1}</span>
                    <Avatar name={p.displayName} url={p.avatarUrl} accent={['#ff3d7f', '#a855f7', '#f97316', '#22d3ee', '#e879f9'][i % 5]} className="!size-7 !rounded-lg !text-[0.6rem]" />
                    <span className="min-w-0 flex-1">
                      {p.username ? (
                        <Link href={`/@${p.username}`} className="block truncate text-xs font-bold hover:text-primary">{p.displayName}</Link>
                      ) : (
                        <span className="block truncate text-xs font-bold">{p.displayName}</span>
                      )}
                    </span>
                    <span className="text-[0.66rem] font-bold text-foreground-subtle">{p.threads}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="forum-side-card">
            <div className="forum-side-head">Board rules</div>
            <ul className="space-y-2 px-3.5 py-3 text-[0.74rem] leading-relaxed text-foreground-muted">
              <li className="flex gap-2"><span className="text-primary">01</span> Adults only. Members must be 18 or older.</li>
              <li className="flex gap-2"><span className="text-primary">02</span> No minors, doxxing, leaks or revenge content.</li>
              <li className="flex gap-2"><span className="text-primary">03</span> Keep links on-topic — no spam or affiliates.</li>
              <li className="flex gap-2"><span className="text-primary">04</span> Report bad posts with the flag; mods act fast.</li>
            </ul>
          </div>

          <Link href="/threads" className="forum-side-card group flex items-center justify-between gap-2 px-3.5 py-3 transition-colors hover:border-primary/50">
            <span className="inline-flex items-center gap-2 text-xs font-bold text-foreground-muted group-hover:text-foreground">
              <MessageCircle className="size-3.5 text-primary" aria-hidden /> {forum.replies} replies · refreshed live
            </span>
            <Eye className="size-3.5 text-foreground-subtle" aria-hidden />
          </Link>
        </aside>
      </div>
    </div>
  );
}
