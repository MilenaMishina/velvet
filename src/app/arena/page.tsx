import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Bot, Flame, ShieldCheck, Swords, Timer, Trophy, Users } from 'lucide-react';

import { arenaLeaderboard } from '@/lib/arena';
import type { ArenaLeaderEntry } from '@/lib/arena-shared';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Arena',
  description:
    'Velvet Arena — fast 30-second duels and interactive games. Meet Jiggle Duel: tap, jiggle, and out-score live players or the AI rival.',
};
export const dynamic = 'force-dynamic';

const STEPS = [
  {
    n: '01',
    title: 'Match up',
    body: 'Sign in and press Find a live match. The queue pairs you with another signed-in player first. If nobody is free in 6 seconds, the AI rival steps in.',
  },
  {
    n: '02',
    title: 'Tap to jiggle',
    body: 'Her breasts move with real-skin physics. Every tap on them counts as one point during the 30-second round. Taps anywhere else do not score.',
  },
  {
    n: '03',
    title: 'Take the crown',
    body: 'Whoever lands the most taps when the clock hits zero wins. Wins, streaks and best scores go on the all-time board.',
  },
];

export default async function ArenaPage() {
  let top: ArenaLeaderEntry[] = [];
  let online = 0;
  try {
    const board = await arenaLeaderboard(10);
    top = board.top;
    online = board.online;
  } catch {
    /* first boot or a database hiccup must not break the page */
  }

  return (
    <div className="relative">
      {/* ambient glow */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[34rem] overflow-hidden">
        <div className="hero-aurora absolute inset-0 opacity-60" />
        <div className="hero-grid absolute inset-0 opacity-50" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-background to-transparent" />
      </div>

      <div className="mx-auto max-w-[1500px] px-4 py-8 sm:px-6 lg:px-8">
        <header className="max-w-3xl">
          <p className="inline-flex items-center gap-2 rounded-pill border border-primary/40 bg-primary/10 px-3 py-1 text-[0.64rem] font-extrabold uppercase tracking-[0.16em] text-primary">
            <Swords className="size-3.5" aria-hidden /> Velvet Arena · 18+ games
          </p>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-[-0.045em] sm:text-6xl">
            <span className="signal-text bg-[length:200%_auto] animate-[brandSheen_7s_ease-in-out_infinite]">Velvet Arena</span>
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-foreground-muted">
            Quick, tactile mini-games built into Velvet. No downloads, no waiting rooms. One link, one round, a winner.
            The first game is live: <span className="font-bold text-foreground">Jiggle Duel</span>.
          </p>
        </header>

        <div className="mt-7 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          {/* Game card */}
          <article className="group relative overflow-hidden rounded-[1.8rem] bg-gradient-to-br from-primary/60 via-line-strong/50 to-accent/50 p-px shadow-lifted">
            <div className="relative overflow-hidden rounded-[calc(1.8rem-1px)] bg-surface/90 p-6 sm:p-8">
              <div aria-hidden className="pointer-events-none absolute inset-0">
                <div className="arena-glow absolute -right-20 -top-24 h-80 w-80 rounded-full bg-primary/25 blur-[90px]" />
                <div className="absolute -bottom-24 left-1/4 h-64 w-64 rounded-full bg-accent/20 blur-[90px]" />
                <div className="hero-grid absolute inset-0 opacity-20" />
              </div>

              <div className="relative grid gap-6 sm:grid-cols-[minmax(0,1fr)_13rem] sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-pill border border-line bg-surface-raised/70 px-2.5 py-1 text-[0.6rem] font-extrabold uppercase tracking-[0.16em] text-foreground-muted">
                      Game 01 · Duel
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-pill border border-success/40 bg-success/10 px-2.5 py-1 text-[0.6rem] font-extrabold uppercase tracking-[0.16em] text-success">
                      <span className="relative flex size-1.5" aria-hidden>
                        <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-70" />
                        <span className="relative inline-flex size-1.5 rounded-full bg-success" />
                      </span>
                      Live now
                    </span>
                  </div>
                  <h2 className="mt-3 font-display text-4xl font-extrabold tracking-[-0.04em] sm:text-5xl">
                    Jiggle <span className="signal-text">Duel</span>
                  </h2>
                  <p className="mt-2 max-w-lg text-sm leading-relaxed text-foreground-muted">
                    A real-skin physics toy turned 30-second duel. Tap her breasts to make them jiggle, out-tap your
                    rival, and claim the top of the arena board. Choose the skin tone, outfit, accessories and bounce.
                  </p>

                  <ul className="mt-4 grid gap-2 text-[0.8rem] font-semibold text-foreground-muted sm:grid-cols-2">
                    <li className="inline-flex items-center gap-2">
                      <Timer className="size-4 shrink-0 text-primary" aria-hidden /> 30-second rounds
                    </li>
                    <li className="inline-flex items-center gap-2">
                      <Users className="size-4 shrink-0 text-primary" aria-hidden /> Live signed-in matchmaking
                    </li>
                    <li className="inline-flex items-center gap-2">
                      <Bot className="size-4 shrink-0 text-primary" aria-hidden /> AI rival always ready
                    </li>
                    <li className="inline-flex items-center gap-2">
                      <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden /> Privacy blur with one tap
                    </li>
                  </ul>

                  <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                    <Link
                      href="/arena/jiggle-duel"
                      className="signal-gradient inline-flex items-center justify-center gap-2 rounded-pill px-6 py-3 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:scale-[1.02] active:scale-95"
                    >
                      <Swords className="size-4" aria-hidden /> Enter the arena
                      <ArrowRight className="size-4" aria-hidden />
                    </Link>
                    <a
                      href="#leaderboard"
                      className="inline-flex items-center justify-center gap-2 rounded-pill border border-line-strong bg-surface-raised/60 px-6 py-3 text-sm font-bold text-foreground transition-colors hover:border-primary/60 hover:text-primary"
                    >
                      <Trophy className="size-4" aria-hidden /> Top duelists
                    </a>
                  </div>
                  <p className="mt-3 text-[0.7rem] font-semibold text-foreground-subtle">
                    Free to play · Guests can play the AI rival · Signed-in players are matched first
                  </p>
                </div>

                {/* Medallion */}
                <div className="relative mx-auto hidden aspect-square w-full max-w-[13rem] place-items-center sm:grid" aria-hidden>
                  <span className="absolute inset-0 rounded-full border border-dashed border-primary/40 [animation:spinSlow_38s_linear_infinite]" />
                  <span className="absolute inset-[12%] rounded-full border border-accent/35 [animation:spinSlow_26s_linear_infinite_reverse]" />
                  <span className="arena-glow absolute inset-[20%] rounded-full bg-primary/30 blur-2xl" />
                  <span className="relative grid size-24 place-items-center rounded-full border border-primary/50 bg-surface/80 shadow-glow backdrop-blur-xl">
                    <Swords className="size-10 text-primary" />
                  </span>
                  <span className="absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-pill border border-line bg-surface/85 px-3 py-1 text-[0.6rem] font-extrabold uppercase tracking-[0.16em] text-foreground-muted backdrop-blur">
                    Tap · Jiggle · Win
                  </span>
                </div>
              </div>
            </div>
          </article>

          {/* Leaderboard */}
          <aside id="leaderboard" className="scroll-mt-24 rounded-[1.8rem] border border-line-strong/70 bg-surface/75 p-5 backdrop-blur-xl sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-tight">
                <Trophy className="size-5 text-brass" aria-hidden /> Top duelists
              </h2>
              <span className="inline-flex items-center gap-1 rounded-pill border border-line bg-surface-raised/60 px-2.5 py-1 text-[0.62rem] font-bold text-foreground-muted">
                <Users className="size-3" aria-hidden /> {online} searching
              </span>
            </div>

            {top.length > 0 ? (
              <ol className="mt-4 space-y-1.5">
                {top.map((row, i) => (
                  <li
                    key={row.userId}
                    className="flex items-center gap-3 rounded-control border border-line/70 bg-surface-raised/40 px-3 py-2 text-sm"
                  >
                    <span
                      className={cn(
                        'grid size-7 shrink-0 place-items-center rounded-full font-display text-xs font-extrabold',
                        i === 0
                          ? 'bg-brass/20 text-brass'
                          : i === 1
                            ? 'bg-foreground/10 text-foreground'
                            : i === 2
                              ? 'bg-primary/15 text-primary'
                              : 'text-foreground-subtle',
                      )}
                    >
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-bold">{row.displayName}</span>
                    {row.streak > 1 ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-pill bg-primary/10 px-2 py-0.5 text-[0.6rem] font-extrabold text-primary">
                        <Flame className="size-3" aria-hidden /> {row.streak}
                      </span>
                    ) : null}
                    <span className="hidden shrink-0 text-[0.68rem] font-semibold tabular-nums text-foreground-subtle sm:inline">
                      best {row.bestScore}
                    </span>
                    <span className="shrink-0 font-extrabold tabular-nums">
                      {row.wins}
                      <span className="ml-1 text-[0.58rem] font-semibold text-foreground-subtle">W</span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="mt-4 rounded-card border border-dashed border-line-strong bg-surface/40 px-5 py-9 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-full border border-line bg-surface">
                  <Trophy className="size-5 text-foreground-subtle" aria-hidden />
                </span>
                <p className="mt-3 font-display text-lg font-extrabold">No ranked duels yet</p>
                <p className="mt-1 text-xs leading-relaxed text-foreground-muted">
                  Be the first name on the board. One win is all it takes.
                </p>
                <Link
                  href="/arena/jiggle-duel"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-pill border border-primary/50 bg-primary/10 px-4 py-2 text-xs font-extrabold text-primary transition-colors hover:bg-primary/15"
                >
                  <Swords className="size-3.5" aria-hidden /> Claim the top spot
                </Link>
              </div>
            )}

            <p className="mt-4 text-[0.7rem] font-semibold leading-relaxed text-foreground-subtle">
              Wins, losses, streaks and best scores are saved to your Velvet account. AI duels and live duels both
              count.
            </p>
          </aside>
        </div>

        {/* How it works */}
        <section className="mt-10">
          <h2 className="font-display text-2xl font-extrabold tracking-tight">How a duel works</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {STEPS.map((step) => (
              <div key={step.n} className="relative overflow-hidden rounded-card border border-line bg-surface/60 p-5">
                <span className="font-display text-4xl font-extrabold text-primary/30">{step.n}</span>
                <h3 className="mt-1 font-display text-lg font-extrabold">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-foreground-muted">{step.body}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 text-xs font-semibold text-foreground-subtle">More arena games are on the way.</p>
        </section>
      </div>
    </div>
  );
}
