import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, LockKeyhole, Sparkles } from 'lucide-react';

import { KissIcon } from '@/components/KissIcon';
import { PostCard } from '@/components/PostCard';
import { getCurrentUser } from '@/lib/auth';
import { formatRelativeTime } from '@/lib/format';
import { listUnlockedPosts } from '@/lib/queries';
import { getBalance, ledgerForUser } from '@/lib/wallet';

export const metadata: Metadata = { title: 'Kisses wallet', description: 'Your Velvet Kisses balance, unlocks and history.' };
export const dynamic = 'force-dynamic';

export default async function WalletPage() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-full border border-primary/35 bg-primary/10 shadow-glow">
          <KissIcon className="size-9" />
        </span>
        <h1 className="mt-5 font-display text-3xl font-extrabold tracking-[-0.03em]">Your Kisses wallet</h1>
        <p className="mt-2 text-foreground-muted">Sign in to see your Velvet Kisses balance and unlock locked posts.</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link href="/login?next=/wallet" className="signal-gradient inline-flex rounded-pill px-6 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow">Sign in</Link>
          <Link href="/signup?next=/wallet" className="inline-flex rounded-pill border border-line px-6 py-2.5 text-sm font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground">Create account</Link>
        </div>
      </div>
    );
  }

  const [balance, ledger, unlocked] = await Promise.all([
    getBalance(user.id),
    ledgerForUser(user.id, 30),
    listUnlockedPosts(user.id, 24),
  ]);

  return (
    <div className="mx-auto max-w-[1720px] px-4 py-10 sm:px-6 lg:px-8">
      {/* ── Balance hero ─────────────────────────────────────────────────── */}
      <section className="edge-top-light relative overflow-hidden rounded-card border border-primary/25 bg-surface shadow-lifted">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute inset-0 bg-[radial-gradient(55rem_26rem_at_10%_-30%,hsl(345_94%_52%/0.35),transparent_62%),radial-gradient(44rem_24rem_at_92%_0%,hsl(278_88%_60%/0.24),transparent_60%)]" />
          <div className="hero-grid absolute inset-0 opacity-40" />
        </div>
        <div className="relative flex flex-col gap-6 px-6 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-9 sm:py-10">
          <div className="flex items-center gap-5">
            <span className="relative grid size-20 shrink-0 place-items-center rounded-2xl border border-primary/40 bg-black/40 shadow-glow backdrop-blur-md sm:size-24">
              <KissIcon className="size-11 sm:size-14" />
            </span>
            <div>
              <p className="inline-flex items-center gap-1.5 text-[0.66rem] font-extrabold uppercase tracking-[0.18em] text-foreground-subtle">
                <Sparkles className="size-3 text-brass" aria-hidden /> Velvet Kisses
              </p>
              <p className="mt-1 font-display text-5xl font-extrabold leading-none tracking-[-0.04em] tabular-nums sm:text-6xl">
                {balance}
                <span className="ml-2 align-middle font-display text-lg font-bold text-foreground-muted sm:text-xl">{balance === 1 ? 'Kiss' : 'Kisses'}</span>
              </p>
              <p className="mt-2 max-w-md text-sm text-foreground-muted">
                Hi {user.displayName} — spend Kisses to unlock locked videos and photo sets. An unlock stays on your account for good.
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2 text-sm sm:min-w-[13rem]">
            <div className="rounded-control border border-line bg-surface/70 px-4 py-3 backdrop-blur-sm">
              <p className="text-[0.62rem] font-bold uppercase tracking-[0.12em] text-foreground-subtle">Unlocked posts</p>
              <p className="mt-0.5 font-display text-2xl font-extrabold tabular-nums">{unlocked.length}</p>
            </div>
            <p className="text-[0.7rem] leading-relaxed text-foreground-subtle">
              New members get welcome Kisses. Operators can gift more from the admin console.
            </p>
          </div>
        </div>
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* ── Unlocked posts ─────────────────────────────────────────────── */}
        <section>
          <h2 className="inline-flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.03em]">
            <LockKeyhole className="size-5 text-primary" aria-hidden /> Your unlocked posts
          </h2>
          {unlocked.length === 0 ? (
            <div className="empty-state mt-5">
              <span className="empty-state-icon" aria-hidden><LockKeyhole className="size-7" /></span>
              <h3 className="mt-5 font-display text-xl font-extrabold tracking-[-0.02em]">Nothing unlocked yet</h3>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-foreground-muted">
                Open any locked post and spend Kisses to add it here. An unlock stays on your account for good.
              </p>
              <div className="suggest-row mt-5">
                <Link href="/trending" className="chip chip-active">Find something worth unlocking</Link>
                <Link href="/#latest" className="chip">Fresh uploads</Link>
              </div>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 xl:grid-cols-4">
              {unlocked.map((post) => <PostCard key={post.id} post={post} unlocked />)}
            </div>
          )}
        </section>

        {/* ── Ledger ─────────────────────────────────────────────────────── */}
        <aside>
          <h2 className="font-display text-2xl font-extrabold tracking-[-0.03em]">History</h2>
          {ledger.length === 0 ? (
            <div className="mt-4 rounded-card border border-dashed border-line-strong/80 bg-surface/50 p-6 text-center">
              <p className="text-sm font-semibold text-foreground-muted">No Kisses activity yet.</p>
              <p className="mt-1 text-xs leading-relaxed text-foreground-subtle">Welcome Kisses and unlocks will show up here with their dates.</p>
            </div>
          ) : (
            <ul className="mt-4 space-y-2">
              {ledger.map((row) => {
                const gain = row.delta > 0;
                return (
                  <li key={row.id} className="ledger-row flex items-start gap-3 rounded-card border border-line bg-surface px-4 py-3">
                    <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-full ${gain ? 'bg-success/15 text-success' : 'bg-primary/15 text-primary'}`}>
                      {gain ? <ArrowDownLeft className="size-4" aria-hidden /> : <ArrowUpRight className="size-4" aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold">{row.reason || (gain ? 'Kisses added' : 'Kisses spent')}</span>
                        <span className={`shrink-0 text-sm font-extrabold tabular-nums ${gain ? 'text-success' : 'text-primary'}`}>{gain ? '+' : ''}{row.delta}</span>
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[0.7rem] text-foreground-subtle">
                        <span suppressHydrationWarning>{formatRelativeTime(row.createdAt)}</span>
                        {row.postId ? (
                          <>
                            <span aria-hidden>·</span>
                            <Link href={`/watch/${row.postId}`} className="truncate font-semibold text-primary hover:underline">
                              {row.postTitle || 'Open post'}
                            </Link>
                          </>
                        ) : null}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
