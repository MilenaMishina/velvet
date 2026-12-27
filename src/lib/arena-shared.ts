/**
 * Jiggle Duel — shared rules and types used by both the server and the browser.
 *
 * A duel is 30 seconds. Each valid tap on the breasts scores one point.
 * Signed-in players are paired with each other first; if nobody is free,
 * the server puts them in a match against an AI rival.
 */

export const ARENA_DURATION_MS = 30_000;
export const ARENA_INTRO_MS = 3_200;
export const ARENA_SEARCH_MS = 6_000;
export const ARENA_GUEST_SEARCH_MS = 4_200;
export const ARENA_MAX_TPS = 13;
export const ARENA_QUEUE_STALE_MS = 12_000;
export const ARENA_RECENT_MATCH_MS = 75_000;

export type ArenaMode = 'bot' | 'pvp';
export type ArenaSide = 1 | 2;

export interface ArenaMatchView {
  id: string;
  mode: ArenaMode;
  status: 'live' | 'finished';
  side: ArenaSide;
  token: string;
  you: { name: string; score: number };
  opp: { name: string; score: number; isBot: boolean };
  botRate?: number;
  botSeed?: number;
  startsAt: number;
  endsAt: number;
  serverNow: number;
  durationMs: number;
  winner: 0 | 1 | 2 | null;
}

export interface ArenaLeaderEntry {
  userId: string;
  displayName: string;
  wins: number;
  losses: number;
  draws: number;
  matches: number;
  bestScore: number;
  streak: number;
}

export interface ArenaLeaderboardData {
  top: ArenaLeaderEntry[];
  me: ArenaLeaderEntry | null;
  online: number;
}

export const ARENA_BOTS = [
  { name: 'Nova', title: 'Precision AI' },
  { name: 'Mira', title: 'Rhythm AI' },
  { name: 'Kiki', title: 'Turbo AI' },
  { name: 'Zara', title: 'Steady AI' },
] as const;

/** Small deterministic hash: same (seed, slot) always gives the same number. */
export function hashSeed(seed: number, i: number): number {
  let x = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

/**
 * The AI rival's score at a point in the round. It taps in 250 ms slots with
 * small human-like gaps and short flurries — identical on server and client.
 */
export function botScoreAt(rate: number, seed: number, elapsedMs: number): number {
  const t = Math.max(0, Math.min(ARENA_DURATION_MS, elapsedMs));
  const slots = Math.floor(t / 250);
  const perSlot = Math.max(0, rate) * 0.25;
  const whole = Math.floor(perSlot);
  const frac = perSlot - whole;
  let total = 0;
  for (let i = 0; i < slots; i++) {
    const h = hashSeed(seed, i);
    total += whole + (((h & 0xffff) / 65536) < frac ? 1 : 0);
    if ((h >>> 16) % 29 === 0) total += 1;
  }
  return total;
}

/** Highest believable score for a given elapsed time (anti-cheat clamp). */
export function arenaScoreCap(elapsedMs: number): number {
  const t = Math.max(0, Math.min(ARENA_DURATION_MS, elapsedMs));
  return Math.floor((ARENA_MAX_TPS * t) / 1000) + 3;
}
