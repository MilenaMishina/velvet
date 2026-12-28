import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ChevronRight, Eye, MessageCircle, Pin, ShieldCheck, ThumbsUp } from 'lucide-react';

import { ThreadReplyForm } from '@/components/threads/ThreadReplyForm';
import { isAdminRequest } from '@/lib/admin';
import { getCurrentUser } from '@/lib/auth';
import { formatDateTime, formatCompactNumber, formatRelativeTime } from '@/lib/format';
import { categoryAccent, categoryLabel } from '@/lib/forum';
import { getThread } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const data = await getThread(params.id).catch(() => null);
  if (!data || data.thread.status !== 'published') return { title: 'Thread not found' };
  return { title: data.thread.title, description: data.thread.body.slice(0, 160) };
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((x) => x[0]?.toUpperCase() || '').join('') || 'V';
}

/** BHW-style thread view: author column on the left, post on the right, numbered replies. */
export default async function ThreadPage({ params }: { params: { id: string } }) {
  const data = await getThread(params.id).catch(() => null);
  const [user, admin] = await Promise.all([getCurrentUser(), isAdminRequest()]);
  if (!data) notFound();
  const { thread, replies } = data;
  if (thread.status !== 'published' && !admin) notFound();

  const accent = categoryAccent(thread.category);
  const authorLink = thread.authorUsername ? `/@${thread.authorUsername}` : null;

  return (
    <div className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6 lg:px-8">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-foreground-subtle">
        <Link href="/" className="hover:text-foreground">Houses</Link>
        <ChevronRight className="size-3" aria-hidden />
        <Link href="/threads" className="hover:text-foreground">Threads</Link>
        <ChevronRight className="size-3" aria-hidden />
        <span style={{ color: accent }}>{categoryLabel(thread.category)}</span>
      </nav>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <Link href="/threads" className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3.5 py-1.5 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/50 hover:text-foreground">
          <ArrowLeft className="size-3.5" aria-hidden /> All threads
        </Link>
        <div className="flex flex-wrap items-center gap-2 text-[0.68rem] font-bold text-foreground-subtle">
          {thread.pinnedAt ? <span className="inline-flex items-center gap-1 rounded-pill border border-brass/40 bg-brass/10 px-2.5 py-1 text-brass"><Pin className="size-3" aria-hidden /> Pinned</span> : null}
          <span className="inline-flex items-center gap-1 rounded-pill border border-line px-2.5 py-1"><Eye className="size-3" aria-hidden /> {formatCompactNumber(thread.views)} views</span>
          <span className="inline-flex items-center gap-1 rounded-pill border border-line px-2.5 py-1"><MessageCircle className="size-3" aria-hidden /> {formatCompactNumber(replies.length)} replies</span>
        </div>
      </div>

      {/* ── Original post ─────────────────────────────────────────────────── */}
      <article className="forum-shell mt-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-line/70 px-4 py-3 sm:px-5" style={{ background: `linear-gradient(100deg, ${accent}1f, transparent 70%)` }}>
          <span className="forum-prefix" style={{ ['--ca' as string]: accent }}>{thread.prefix || categoryLabel(thread.category)}</span>
          <h1 className="min-w-0 flex-1 font-display text-xl font-extrabold leading-tight tracking-[-0.03em] sm:text-3xl">{thread.title}</h1>
        </div>
        <div className="grid sm:grid-cols-[10.5rem_minmax(0,1fr)]">
          {/* author column */}
          <div className="flex items-center gap-3 border-b border-line/60 bg-surface-sunken/30 p-4 sm:flex-col sm:items-start sm:border-b-0 sm:border-r sm:border-line/60 sm:text-center">
            {authorLink ? (
              <Link href={authorLink} className="forum-avatar !size-14 !rounded-2xl !text-base shadow-lifted" style={{ ['--ca' as string]: accent }}>
                {thread.authorAvatar ? <img src={thread.authorAvatar} alt="" /> : initials(thread.authorName)}
              </Link>
            ) : (
              <span className="forum-avatar !size-14 !rounded-2xl !text-base shadow-lifted" style={{ ['--ca' as string]: accent }}>
                {thread.authorAvatar ? <img src={thread.authorAvatar} alt="" /> : initials(thread.authorName)}
              </span>
            )}
            <div className="min-w-0 sm:w-full">
              {authorLink ? (
                <Link href={authorLink} className="block truncate font-display text-base font-extrabold hover:text-primary">{thread.authorName}</Link>
              ) : (
                <p className="truncate font-display text-base font-extrabold">{thread.authorName}</p>
              )}
              <p className="mt-0.5 text-[0.66rem] font-bold uppercase tracking-[0.1em] text-foreground-subtle">Thread starter</p>
              <p className="mt-1 text-[0.68rem] text-foreground-subtle" suppressHydrationWarning title={formatDateTime(thread.createdAt)}>{formatRelativeTime(thread.createdAt)}</p>
            </div>
            {user?.role === 'admin' ? (
              <span className="inline-flex items-center gap-1 rounded-pill border border-primary/35 bg-primary/10 px-2 py-0.5 text-[0.56rem] font-bold text-primary sm:mx-auto"><ShieldCheck className="size-2.5" aria-hidden /> Moderator</span>
            ) : null}
          </div>

          {/* post body */}
          <div className="min-w-0 p-4 sm:p-5">
            {thread.status !== 'published' ? <span className="mb-3 inline-block rounded-pill bg-warning/15 px-2.5 py-0.5 text-[0.6rem] font-extrabold uppercase text-warning">Hidden · admin view</span> : null}
            <div className="whitespace-pre-line text-[0.95rem] leading-relaxed text-foreground/90">{thread.body}</div>
            {thread.imageUrl ? (
              <div className="mt-4 overflow-hidden rounded-card border border-line bg-surface-sunken shadow-lifted">
                <img src={thread.imageUrl} alt="" className="max-h-[34rem] w-full object-cover" />
              </div>
            ) : null}
            <div className="mt-5 flex items-center justify-between border-t border-line/60 pt-3 text-[0.68rem] font-semibold text-foreground-subtle">
              <span>Posted <span suppressHydrationWarning>{formatDateTime(thread.createdAt)}</span></span>
              <span className="inline-flex items-center gap-1"><ThumbsUp className="size-3" aria-hidden /> #{1}</span>
            </div>
          </div>
        </div>
      </article>

      {/* ── Replies ───────────────────────────────────────────────────────── */}
      <section className="mt-6" aria-labelledby="replies-heading">
        <h2 id="replies-heading" className="inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-[-0.03em]">
          <MessageCircle className="size-5 text-primary" aria-hidden /> {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
        </h2>

        {replies.length === 0 ? (
          <p className="mt-3 rounded-card border border-dashed border-line-strong bg-surface/40 p-6 text-sm text-foreground-muted">No replies yet. Start the conversation.</p>
        ) : (
          <div className="forum-shell mt-3">
            {replies.map((reply, i) => {
              const link = reply.authorUsername ? `/@${reply.authorUsername}` : null;
              return (
                <div key={reply.id} className="forum-row !grid-cols-[2.4rem_minmax(0,1fr)] items-start lg:!grid-cols-[2.4rem_minmax(0,1fr)]" style={{ ['--ca' as string]: accent }}>
                  {link ? (
                    <Link href={link} className="forum-avatar !size-9 !rounded-xl !text-[0.68rem]">
                      {reply.authorAvatar ? <img src={reply.authorAvatar} alt="" /> : initials(reply.authorName)}
                    </Link>
                  ) : (
                    <span className="forum-avatar !size-9 !rounded-xl !text-[0.68rem]">
                      {reply.authorAvatar ? <img src={reply.authorAvatar} alt="" /> : initials(reply.authorName)}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      {link ? (
                        <Link href={link} className="font-bold text-foreground hover:text-primary">{reply.authorName}</Link>
                      ) : (
                        <span className="font-bold text-foreground">{reply.authorName}</span>
                      )}
                      <span className="text-foreground-subtle" suppressHydrationWarning title={formatDateTime(reply.createdAt)}>{formatRelativeTime(reply.createdAt)}</span>
                      <span className="ml-auto text-[0.62rem] font-bold text-foreground-subtle">#{i + 2}</span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-foreground-muted">{reply.body}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-5">
          <ThreadReplyForm threadId={thread.id} signedIn={Boolean(user)} />
        </div>
      </section>
    </div>
  );
}
