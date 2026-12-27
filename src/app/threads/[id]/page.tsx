import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, MessageCircle, Pin, ShieldCheck } from 'lucide-react';

import { ThreadReplyForm } from '@/components/threads/ThreadReplyForm';
import { isAdminRequest } from '@/lib/admin';
import { getCurrentUser } from '@/lib/auth';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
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

export default async function ThreadPage({ params }: { params: { id: string } }) {
  const data = await getThread(params.id).catch(() => null);
  const [user, admin] = await Promise.all([getCurrentUser(), isAdminRequest()]);
  if (!data) notFound();
  const { thread, replies } = data;
  if (thread.status !== 'published' && !admin) notFound();

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-6 sm:px-6 lg:px-8">
      <Link href="/threads" className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3.5 py-1.5 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/50 hover:text-foreground">
        <ArrowLeft className="size-3.5" aria-hidden /> All threads
      </Link>

      <article className="thread-detail mt-4">
        <div aria-hidden className="thread-detail-aurora" />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground-subtle">
            <span className="thread-avatar !size-9 !text-xs" style={{ backgroundImage: 'linear-gradient(135deg,#ff3d7f,#7b2cff 55%,#ff9f4d)' }}>{initials(thread.authorName)}</span>
            <span className="font-bold text-foreground">{thread.authorName}</span>
            <span aria-hidden>·</span>
            <span suppressHydrationWarning title={formatDateTime(thread.createdAt)}>{formatRelativeTime(thread.createdAt)}</span>
            {thread.pinnedAt ? <span className="inline-flex items-center gap-1 rounded-pill border border-brass/40 bg-brass/10 px-2 py-0.5 text-[0.58rem] font-extrabold uppercase tracking-[0.12em] text-brass"><Pin className="size-2.5" aria-hidden /> Pinned</span> : null}
            {thread.status !== 'published' ? <span className="rounded-pill bg-warning/15 px-2 py-0.5 text-[0.58rem] font-extrabold uppercase text-warning">Hidden · admin view</span> : null}
            {user?.role === 'admin' ? <span className="inline-flex items-center gap-1 rounded-pill border border-primary/35 bg-primary/10 px-2 py-0.5 text-[0.58rem] font-bold text-primary"><ShieldCheck className="size-3" aria-hidden /> Moderator</span> : null}
          </div>
          <h1 className="mt-4 font-display text-3xl font-extrabold leading-[1.02] tracking-[-0.04em] sm:text-5xl">{thread.title}</h1>
          {thread.imageUrl ? (
            <div className="mt-5 overflow-hidden rounded-card border border-line bg-surface-sunken shadow-lifted">
              <img src={thread.imageUrl} alt="" className="max-h-[34rem] w-full object-cover" />
            </div>
          ) : null}
          <p className="mt-5 whitespace-pre-line text-[0.98rem] leading-relaxed text-foreground-muted">{thread.body}</p>
        </div>
      </article>

      <section className="mt-8" aria-labelledby="replies-heading">
        <h2 id="replies-heading" className="inline-flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.03em]">
          <MessageCircle className="size-5 text-primary" aria-hidden /> {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
        </h2>

        {replies.length === 0 ? (
          <p className="mt-4 rounded-card border border-dashed border-line-strong bg-surface/40 p-6 text-sm text-foreground-muted">No replies yet. Start the conversation.</p>
        ) : (
          <ol className="mt-4 space-y-3">
            {replies.map((reply, i) => (
              <li key={reply.id} className="thread-reply">
                <div className="flex items-center gap-2.5">
                  <span className="thread-avatar !size-8 !text-[0.64rem]" style={{ backgroundImage: i % 2 ? 'linear-gradient(135deg,#ff9f4d,#ff3d7f 55%,#8f2cff)' : 'linear-gradient(135deg,#9b5cff,#ff4f9a 55%,#ffc266)' }}>{initials(reply.authorName)}</span>
                  <span className="text-sm font-bold">{reply.authorName}</span>
                  <span className="text-xs text-foreground-subtle" suppressHydrationWarning title={formatDateTime(reply.createdAt)}>{formatRelativeTime(reply.createdAt)}</span>
                </div>
                <p className="mt-2.5 whitespace-pre-line pl-10 text-sm leading-relaxed text-foreground-muted">{reply.body}</p>
              </li>
            ))}
          </ol>
        )}

        <div className="mt-6">
          <ThreadReplyForm threadId={thread.id} signedIn={Boolean(user)} />
        </div>
      </section>
    </div>
  );
}
