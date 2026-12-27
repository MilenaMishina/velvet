import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Bot, Flame, Heart, Lock, Play, ShieldCheck, Sparkles, Swords, Timer, Trophy, Users } from 'lucide-react';

import { ArenaCountdown } from '@/components/arena/ArenaCountdown';
import { KissIcon } from '@/components/KissIcon';
import { arenaLeaderboard } from '@/lib/arena';
import { getCurrentUser } from '@/lib/auth';
import { ARENA_LEADERBOARD_SETTING, ARENA_WEEKLY_REWARDS, type ArenaLeaderboardData } from '@/lib/arena-shared';
import { getSettings } from '@/lib/db';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Arena',
  description:
    'Velvet Arena — quick, tactile 18+ mini-games. Jiggle Duel is live now. Every game feeds one weekly leaderboard, with Kisses rewards for the top 3 every Monday.',
};
export const dynamic = 'force-dynamic';

const GAME_CARD_CLASS =
  'group relative flex min-h-[15.5rem] flex-col overflow-hidden rounded-[1.6rem] border p-5 transition-all duration-300';

function fmtWeek(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function fmtPayout(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export default async function ArenaPage() {
  let board: ArenaLeaderboardData | null = null;
  try {
    const user = await getCurrentUser().catch(() => null);
    board = await arenaLeaderboard(10, user?.id);
  } catch {
    /* first boot or a database hiccup must not break the page */
  }
  let leaderboardSettingOn = true;
  try {
    const settings = await getSettings();
    leaderboardSettingOn = settings[ARENA_LEADERBOARD_SETTING] !== '0';
  } catch { /* default on */ }

  const showBoard = Boolean(board?.enabled) && leaderboardSettingOn && Boolean(board?.weekly);
  const weekly = board?.weekly;
  const weeklyTop = weekly?.top ?? [];
  const podium = weeklyTop.length ? [weeklyTop[1], weeklyTop[0], weeklyTop[2]].filter(Boolean) : [];
  const rest = weeklyTop.slice(3);
  const allTime = board?.top ?? [];
  const online = board?.online ?? 0;
  const rewards = weekly?.rewards?.length ? weekly.rewards : [...ARENA_WEEKLY_REWARDS];

  return (
    <div className="relative">
      {/* ambient glow */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[34rem] overflow-hidden">
        <div className="hero-aurora absolute inset-0 opacity-60" />
        <div className="hero-grid absolute inset-0 opacity-50" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-background to-transparent" />
      </div>

      <div className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-8">
        <header className="max-w-3xl">
          <p className="inline-flex items-center gap-2 rounded-pill border border-primary/40 bg-primary/10 px-3 py-1 text-[0.64rem] font-extrabold uppercase tracking-[0.16em] text-primary">
            <Swords className="size-3.5" aria-hidden /> Velvet Arena · 18+ games
          </p>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-[-0.045em] sm:text-6xl">
            <span className="signal-text bg-[length:200%_auto] animate-[brandSheen_7s_ease-in-out_infinite]">Velvet Arena</span>
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-foreground-muted">
            Quick, tactile mini-games built into Velvet. Every game feeds one weekly leaderboard — finish in the top 3
            before Sunday closes and win Kisses.
          </p>
        </header>

        {/* ── Games (compact cards, ready for more titles) ─────────────────── */}
        <section aria-labelledby="games-heading" className="mt-8">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="games-heading" className="font-display text-2xl font-extrabold tracking-tight">Games</h2>
              <p className="mt-1 text-sm text-foreground-muted">One live now — more dropping soon. Every game feeds the same weekly score.</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3 py-1.5 text-[0.66rem] font-bold text-foreground-muted">
              <span className="relative flex size-1.5" aria-hidden>
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-70" />
                <span className="relative inline-flex size-1.5 rounded-full bg-success" />
              </span>
              1 game live
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* Jiggle Duel — one compact card among future games */}
            <Link
              href="/arena/jiggle-duel"
              aria-label="Play Jiggle Duel"
              className={cn(
                GAME_CARD_CLASS,
                'border-primary/35 bg-surface/80 shadow-lifted hover:-translate-y-0.5 hover:border-primary/70 hover:shadow-glow',
              )}
            >
              <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-44 rounded-full bg-primary/20 blur-3xl transition-opacity group-hover:opacity-100" />
              <div className="relative flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface-raised/70 px-2.5 py-1 text-[0.58rem] font-extrabold uppercase tracking-[0.16em] text-foreground-muted">
                  Game 01 · Duel
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-pill border border-success/40 bg-success/10 px-2.5 py-1 text-[0.58rem] font-extrabold uppercase tracking-[0.16em] text-success">
                  <span className="relative flex size-1.5" aria-hidden>
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-70" />
                    <span className="relative inline-flex size-1.5 rounded-full bg-success" />
                  </span>
                  Live
                </span>
              </div>

              <div className="relative mt-4 flex items-center gap-3">
                <span className="relative grid size-14 shrink-0 place-items-center rounded-2xl border border-primary/40 bg-gradient-to-br from-primary/25 to-accent/15 shadow-inner">
                  <Heart className="size-6 text-primary" aria-hidden />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-2xl font-extrabold leading-tight tracking-[-0.03em]">
                    Jiggle <span className="signal-text">Duel</span>
                  </h3>
                  <p className="mt-0.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-foreground-subtle">30-second tap battle</p>
                </div>
              </div>

              <p className="relative mt-3 text-[0.82rem] leading-relaxed text-foreground-muted">
                Out-tap live rivals or the AI in 30-second rounds. Choose the skin tone, outfit and bounce; every point
                climbs the weekly board.
              </p>

              <div className="relative mt-auto flex items-center justify-between gap-2 pt-4">
                <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.68rem] font-semibold text-foreground-subtle">
                  <span className="inline-flex items-center gap-1"><Timer className="size-3.5 text-primary" aria-hidden /> 30s</span>
                  <span className="inline-flex items-center gap-1"><Bot className="size-3.5 text-primary" aria-hidden /> AI + live PvP</span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-pill bg-primary px-3.5 py-1.5 text-[0.72rem] font-extrabold text-primary-foreground shadow-glow transition-transform group-hover:scale-[1.03]">
                  <Play className="size-3.5 fill-current" aria-hidden /> Play
                </span>
              </div>
            </Link>

            {/* Upcoming game slots */}
            {[2, 3, 4].map((n) => (
              <div
                key={n}
                aria-disabled="true"
                className={cn(GAME_CARD_CLASS, 'border-dashed border-line-strong/80 bg-surface/35')}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 rounded-pill border border-line/70 px-2.5 py-1 text-[0.58rem] font-extrabold uppercase tracking-[0.16em] text-foreground-subtle">
                    Game 0{n}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-pill border border-line/70 px-2.5 py-1 text-[0.58rem] font-extrabold uppercase tracking-[0.16em] text-foreground-subtle">
                    <Lock className="size-3" aria-hidden /> Soon
                  </span>
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <span className="grid size-14 shrink-0 place-items-center rounded-2xl border border-line/70 bg-surface/60">
                    <Sparkles className="size-5 text-foreground-subtle" aria-hidden />
                  </span>
                  <div>
                    <h3 className="font-display text-xl font-extrabold leading-tight text-foreground-muted">New game incoming</h3>
                    <p className="mt-0.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-foreground-subtle">Slot reserved</p>
                  </div>
                </div>
                <p className="mt-3 text-[0.82rem] leading-relaxed text-foreground-muted/80">
                  Another Arena title is being wired in. It will plug into the same weekly leaderboard and Kisses prizes automatically.
                </p>
                <p className="mt-auto pt-4 text-[0.68rem] font-semibold text-foreground-subtle">No download · plays in your browser</p>
              </div>
            ))}
          </div>
        </section>

        {/* ── Weekly leaderboard + rewards + all-time top duelists ─────────── */}
        {showBoard && weekly ? (
          <div className="mt-8 grid gap-6 lg:grid-cols-[1.55fr_1fr]">
            {/* Weekly board */}
            <section
              id="weekly"
              aria-labelledby="weekly-heading"
              className="relative overflow-hidden rounded-[1.8rem] border border-line-strong/70 bg-surface/75 p-5 backdrop-blur-xl sm:p-7"
            >
              <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-primary/10 blur-3xl" />
              <div className="relative flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[0.6rem] font-extrabold uppercase tracking-[0.18em] text-primary">This week · all games</p>
                  <h2 id="weekly-heading" className="mt-1 inline-flex items-center gap-2 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                    <Trophy className="size-6 text-brass" aria-hidden /> Weekly leaderboard
                  </h2>
                  <p className="mt-1 text-xs font-semibold text-foreground-subtle">
                    Week of {fmtWeek(weekly.weekStart)} · closes Sunday 23:59 UTC · total score from every Arena game counts.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface-raised/60 px-3 py-1.5 text-[0.66rem] font-bold text-foreground-muted">
                  <Users className="size-3.5" aria-hidden /> {online} in queue
                </span>
              </div>

              {weeklyTop.length > 0 ? (
                <>
                  {/* Podium: #2 left, #1 centre, #3 right */}
                  <div className="relative mt-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-center">
                    {podium.map((row) => {
                      if (!row) return null;
                      const reward = Number(rewards[row.rank - 1] ?? 0);
                      return (
                        <div
                          key={row.userId}
                          className={cn(
                            'relative flex-1 overflow-hidden rounded-[1.3rem] border p-4',
                            row.rank === 1
                              ? 'border-primary/55 bg-gradient-to-b from-primary/20 via-surface-raised/70 to-surface/60 shadow-glow sm:order-2 sm:max-w-[16rem] sm:pb-6'
                              : row.rank === 2
                                ? 'border-line-strong/80 bg-surface-raised/55 sm:order-1 sm:max-w-[13.5rem]'
                                : 'border-line-strong/70 bg-surface-raised/45 sm:order-3 sm:max-w-[13.5rem]',
                            row.isMe ? 'ring-1 ring-primary/60' : '',
                          )}
                        >
                          <div aria-hidden className={cn('pointer-events-none absolute -right-10 -top-10 size-28 rounded-full blur-2xl', row.rank === 1 ? 'bg-primary/30' : 'bg-accent/15')} />
                          <div className="relative flex items-center justify-between gap-2">
                            <span
                              className={cn(
                                'grid size-8 place-items-center rounded-full font-display text-sm font-extrabold',
                                row.rank === 1
                                  ? 'bg-brass/25 text-brass'
                                  : row.rank === 2
                                    ? 'bg-foreground/15 text-foreground'
                                    : 'bg-primary/15 text-primary',
                              )}
                            >
                              {row.rank}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-pill border border-line/70 bg-surface/60 px-2 py-0.5 text-[0.6rem] font-extrabold text-foreground-muted">
                              <KissIcon className="size-3.5" /> +{reward}
                            </span>
                          </div>
                          <p className="relative mt-3 truncate font-display text-lg font-extrabold tracking-tight" title={row.displayName}>
                            {row.displayName}
                            {row.isMe ? <span className="ml-1.5 rounded-pill bg-primary/20 px-1.5 py-0.5 text-[0.55rem] font-extrabold uppercase tracking-wider text-primary">You</span> : null}
                          </p>
                          <div className="relative mt-2 flex items-baseline gap-1.5">
                            <span className={cn('font-display font-extrabold tabular-nums leading-none', row.rank === 1 ? 'text-4xl' : 'text-3xl')}>{row.score}</span>
                            <span className="text-[0.62rem] font-extrabold uppercase tracking-[0.14em] text-foreground-subtle">pts</span>
                          </div>
                          <p className="relative mt-1.5 text-[0.68rem] font-semibold text-foreground-subtle">
                            {row.matches} {row.matches === 1 ? 'game' : 'games'} scored
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Ranks 4–10 */}
                  {rest.length > 0 ? (
                    <ol className="relative mt-4 space-y-1.5">
                      {rest.map((row) => (
                        <li
                          key={row.userId}
                          className={cn(
                            'flex items-center gap-3 rounded-control border border-line/70 bg-surface-raised/40 px-3 py-2 text-sm',
                            row.isMe ? 'border-primary/50 bg-primary/10' : '',
                          )}
                        >
                          <span className="grid size-7 shrink-0 place-items-center rounded-full font-display text-xs font-extrabold text-foreground-subtle">
                            {row.rank}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-bold">
                            {row.displayName}
                            {row.isMe ? <span className="ml-1.5 rounded-pill bg-primary/20 px-1.5 py-0.5 text-[0.55rem] font-extrabold uppercase tracking-wider text-primary">You</span> : null}
                          </span>
                          <span className="hidden shrink-0 text-[0.68rem] font-semibold text-foreground-subtle sm:inline">
                            {row.matches} {row.matches === 1 ? 'game' : 'games'}
                          </span>
                          <span className="shrink-0 font-extrabold tabular-nums">
                            {row.score}
                            <span className="ml-1 text-[0.58rem] font-semibold text-foreground-subtle">pts</span>
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : null}
                </>
              ) : (
                <div className="relative mt-6 rounded-card border border-dashed border-line-strong bg-surface/40 px-5 py-10 text-center">
                  <span className="mx-auto grid size-12 place-items-center rounded-full border border-line bg-surface">
                    <Trophy className="size-5 text-foreground-subtle" aria-hidden />
                  </span>
                  <p className="mt-3 font-display text-lg font-extrabold">This week’s board is wide open</p>
                  <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-foreground-muted">
                    Play any Arena game to put your name on it. The top 3 when the week closes split the Kisses prizes.
                  </p>
                  <Link
                    href="/arena/jiggle-duel"
                    className="signal-gradient mt-4 inline-flex items-center gap-1.5 rounded-pill px-5 py-2.5 text-xs font-extrabold text-primary-foreground shadow-glow transition-transform hover:scale-[1.02]"
                  >
                    <Swords className="size-3.5" aria-hidden /> Play Jiggle Duel
                  </Link>
                </div>
              )}

              {/* Personal weekly strip */}
              {weekly.me ? (
                <div className="relative mt-4 flex flex-wrap items-center justify-between gap-2 rounded-control border border-primary/35 bg-primary/10 px-4 py-2.5 text-xs font-bold">
                  <span className="inline-flex items-center gap-2">
                    <Sparkles className="size-3.5 text-primary" aria-hidden />
                    Your week: <span className="text-primary">#{weekly.me.rank}</span> with {weekly.me.score} pts across {weekly.me.matches} {weekly.me.matches === 1 ? 'game' : 'games'}
                  </span>
                  <span className="text-[0.68rem] font-semibold text-foreground-muted">
                    {weekly.me.rank <= 3 ? `On track for +${rewards[weekly.me.rank - 1] ?? 0} Kisses` : `Top 3 pays +${rewards[0] ?? 0} Kisses`}
                  </span>
                </div>
              ) : weeklyTop.length > 0 ? (
                <div className="relative mt-4 flex flex-wrap items-center justify-between gap-2 rounded-control border border-line/70 bg-surface-raised/40 px-4 py-2.5 text-xs font-semibold text-foreground-muted">
                  <span>Play a game this week to enter the ranking.</span>
                  <Link href="/arena/jiggle-duel" className="inline-flex items-center gap-1 font-extrabold text-primary hover:underline">
                    Enter the Arena <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
              ) : null}
            </section>

            {/* Right column: rewards + all-time top duelists */}
            <aside className="grid content-start gap-6">
              {/* Weekly rewards */}
              <section
                aria-labelledby="rewards-heading"
                className="relative overflow-hidden rounded-[1.8rem] border border-primary/30 bg-gradient-to-b from-primary/12 via-surface/80 to-surface/70 p-5 sm:p-6"
              >
                <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-primary/20 blur-3xl" />
                <p className="relative text-[0.6rem] font-extrabold uppercase tracking-[0.18em] text-primary">Sunday night payout</p>
                <h2 id="rewards-heading" className="relative mt-1 inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-tight">
                  <Sparkles className="size-5 text-primary" aria-hidden /> Weekly Kisses rewards
                </h2>
                <p className="relative mt-1.5 text-xs leading-relaxed text-foreground-muted">
                  The top 3 on the combined weekly board win Kisses every Monday at 00:00 UTC, straight to their Velvet wallet.
                </p>

                <ol className="relative mt-4 space-y-2">
                  {rewards.slice(0, 3).map((amount, i) => (
                    <li
                      key={i}
                      className={cn(
                        'flex items-center gap-3 rounded-control border px-3 py-2.5',
                        i === 0 ? 'border-primary/45 bg-primary/12' : 'border-line/75 bg-surface-raised/45',
                      )}
                    >
                      <span
                        className={cn(
                          'grid size-7 shrink-0 place-items-center rounded-full font-display text-xs font-extrabold',
                          i === 0 ? 'bg-brass/25 text-brass' : i === 1 ? 'bg-foreground/15 text-foreground' : 'bg-primary/15 text-primary',
                        )}
                      >
                        {i + 1}
                      </span>
                      <span className="flex-1 text-xs font-bold">
                        {i === 0 ? '1st place' : i === 1 ? '2nd place' : '3rd place'}
                        <span className="ml-1.5 text-[0.66rem] font-semibold text-foreground-subtle">of the week</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-display text-base font-extrabold tabular-nums">
                        <KissIcon className="size-4" /> +{amount}
                      </span>
                    </li>
                  ))}
                </ol>

                <div className="relative mt-4">
                  <div className="mb-2 flex items-center justify-between text-[0.62rem] font-extrabold uppercase tracking-[0.14em] text-foreground-subtle">
                    <span className="inline-flex items-center gap-1.5"><Timer className="size-3.5 text-primary" aria-hidden /> Week closes in</span>
                    <span>{fmtPayout(weekly.nextPayoutAt)} · 00:00 UTC</span>
                  </div>
                  <ArenaCountdown endsAt={weekly.weekEndsAt} />
                </div>

                {weekly.lastWeek && weekly.lastWeek.winners.length > 0 ? (
                  <div className="relative mt-4 rounded-control border border-line/70 bg-surface/50 p-3">
                    <p className="text-[0.6rem] font-extrabold uppercase tracking-[0.16em] text-foreground-subtle">
                      Last week’s winners · week of {fmtWeek(weekly.lastWeek.weekStart)}
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {weekly.lastWeek.winners.map((w) => (
                        <li key={w.userId} className="flex items-center gap-2 text-xs">
                          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-surface-raised text-[0.62rem] font-extrabold text-brass">{w.rank}</span>
                          <span className="min-w-0 flex-1 truncate font-bold">{w.displayName}</span>
                          <span className="text-[0.66rem] font-semibold tabular-nums text-foreground-subtle">{w.score} pts</span>
                          <span className="inline-flex items-center gap-1 rounded-pill bg-primary/12 px-2 py-0.5 text-[0.64rem] font-extrabold text-primary">
                            <KissIcon className="size-3" /> +{w.kisses}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <p className="relative mt-3 text-[0.66rem] font-semibold leading-relaxed text-foreground-subtle">
                  Scores from every Arena game add up. One entry per finished game; ties break on best single-game score.
                </p>
              </section>

              {/* All-time top duelists */}
              <section
                id="leaderboard"
                aria-labelledby="duelists-heading"
                className="scroll-mt-24 rounded-[1.8rem] border border-line-strong/70 bg-surface/75 p-5 backdrop-blur-xl sm:p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 id="duelists-heading" className="inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-tight">
                    <Trophy className="size-5 text-brass" aria-hidden /> Top duelists
                  </h2>
                  <span className="rounded-pill border border-line bg-surface-raised/60 px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-[0.12em] text-foreground-subtle">All time</span>
                </div>

                {allTime.length > 0 ? (
                  <ol className="mt-4 space-y-1.5">
                    {allTime.slice(0, 6).map((row, i) => (
                      <li key={row.userId} className="flex items-center gap-3 rounded-control border border-line/70 bg-surface-raised/40 px-3 py-2 text-sm">
                        <span
                          className={cn(
                            'grid size-7 shrink-0 place-items-center rounded-full font-display text-xs font-extrabold',
                            i === 0 ? 'bg-brass/20 text-brass' : i === 1 ? 'bg-foreground/10 text-foreground' : i === 2 ? 'bg-primary/15 text-primary' : 'text-foreground-subtle',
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
                        <span className="shrink-0 font-extrabold tabular-nums">
                          {row.wins}
                          <span className="ml-1 text-[0.58rem] font-semibold text-foreground-subtle">W</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className="mt-4 rounded-card border border-dashed border-line-strong bg-surface/40 px-4 py-6 text-center">
                    <p className="font-display text-base font-extrabold">No duels finished yet</p>
                    <p className="mt-1 text-xs leading-relaxed text-foreground-muted">Win one round to claim the first spot.</p>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    href="/arena/jiggle-duel"
                    className="signal-gradient inline-flex flex-1 items-center justify-center gap-2 rounded-pill px-5 py-2.5 text-xs font-extrabold text-primary-foreground shadow-glow transition-transform hover:scale-[1.02] active:scale-95"
                  >
                    <Swords className="size-3.5" aria-hidden /> Play Jiggle Duel <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
                <p className="mt-3 flex items-start gap-1.5 text-[0.68rem] font-semibold leading-relaxed text-foreground-subtle">
                  <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                  Wins, streaks and best scores are saved to your Velvet account. AI and live duels both count.
                </p>
              </section>
            </aside>
          </div>
        ) : null}
      </div>
    </div>
  );
}
