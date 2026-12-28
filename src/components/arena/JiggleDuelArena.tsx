'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Bot,
  Eye,
  EyeOff,
  Flame,
  Heart,
  Loader2,
  Maximize,
  Minimize,
  RotateCcw,
  Shirt,
  Sparkles,
  Swords,
  Timer,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import {
  ARENA_GUEST_SEARCH_MS,
  ARENA_SEARCH_MS,
  botScoreAt,
  type ArenaLeaderboardData,
  type ArenaMatchView,
} from '@/lib/arena-shared';
import type {
  TorsoAccessoryKey,
  TorsoClothingKey,
  TorsoHit,
  TorsoLook,
  TorsoMaterialKey,
  TorsoNippleKey,
} from './TorsoStage';

const TorsoStage = dynamic(() => import('./TorsoStage').then((m) => m.TorsoStage), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center">
      <Loader2 className="size-7 animate-spin text-primary" aria-hidden />
      <span className="sr-only">Loading stage</span>
    </div>
  ),
});

interface TorsoSettings extends TorsoLook {
  sfx: boolean;
}

interface Me {
  id: string;
  displayName: string;
  email?: string;
  role?: string;
}

type Phase = 'lobby' | 'searching' | 'intro' | 'playing' | 'ending' | 'result';

interface Floater {
  id: number;
  x: number;
  y: number;
  kind: 'plus' | 'ring' | 'miss';
  tilt: number;
}

const LOOK_KEY = 'velvet:arena:look';
const DEFAULT_LOOK: TorsoSettings = {
  material: 'skin',
  nipple: 'pink',
  accessory: 'none',
  clothing: 'none',
  stiffness: 50,
  bounce: 50,
  ripple: 50,
  size: 100,
  sfx: true,
};

const MATERIALS: Array<{ id: TorsoMaterialKey; label: string; swatch: string }> = [
  { id: 'skin', label: 'Real skin', swatch: 'linear-gradient(135deg,#f2cbb2,#c98c6f)' },
  { id: 'glow', label: 'Dewy glow', swatch: 'linear-gradient(135deg,#ffe3cc,#e1a37f)' },
  { id: 'bronze', label: 'Bronze', swatch: 'linear-gradient(135deg,#e6ab79,#8f5a3a)' },
];

const NIPPLES: Array<{ id: TorsoNippleKey; label: string; swatch: string }> = [
  { id: 'pink', label: 'Pink', swatch: 'linear-gradient(135deg,#f4a0a0,#c25a58)' },
  { id: 'dark', label: 'Black', swatch: 'linear-gradient(135deg,#5d4441,#1d1312)' },
];

const ACCESSORIES: Array<{ id: TorsoAccessoryKey; label: string; icon: typeof Ban }> = [
  { id: 'none', label: 'None', icon: Ban },
  { id: 'hearts', label: 'Hearts', icon: Heart },
  { id: 'tape', label: 'Tape', icon: X },
];

const CLOTHING: Array<{ id: TorsoClothingKey; label: string; icon: typeof Ban }> = [
  { id: 'none', label: 'None', icon: Ban },
  { id: 'lace', label: 'Lace bra', icon: Sparkles },
  { id: 'sports', label: 'Sports top', icon: Shirt },
];

const SLIDERS: Array<{ key: 'stiffness' | 'bounce' | 'ripple' | 'size'; label: string; min: number; max: number; unit: string }> = [
  { key: 'stiffness', label: 'Stiffness', min: 0, max: 100, unit: '%' },
  { key: 'bounce', label: 'Bounce', min: 0, max: 100, unit: '%' },
  { key: 'ripple', label: 'Ripple', min: 0, max: 100, unit: '%' },
  { key: 'size', label: 'Size', min: 100, max: 200, unit: '%' },
];

function sanitizeLook(raw: unknown): Partial<TorsoSettings> {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const out: Partial<TorsoSettings> = {};
  if (r.material === 'skin' || r.material === 'glow' || r.material === 'bronze') out.material = r.material;
  if (r.nipple === 'pink' || r.nipple === 'dark') out.nipple = r.nipple;
  if (r.accessory === 'none' || r.accessory === 'hearts' || r.accessory === 'tape') out.accessory = r.accessory;
  if (r.clothing === 'none' || r.clothing === 'lace' || r.clothing === 'sports') out.clothing = r.clothing;
  const num = (v: unknown, lo: number, hi: number, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fb;
  };
  out.stiffness = num(r.stiffness, 0, 100, 50);
  out.bounce = num(r.bounce, 0, 100, 50);
  out.ripple = num(r.ripple, 0, 100, 50);
  out.size = num(r.size, 100, 200, 100);
  if (typeof r.sfx === 'boolean') out.sfx = r.sfx;
  return out;
}

/* -------------------------------------------------------------------------- */
/* Small presentational pieces                                                */
/* -------------------------------------------------------------------------- */

function PlayerAvatar({ name, avatarUrl, accent, className }: { name: string; avatarUrl?: string | null; accent?: boolean; className?: string }) {
  const initial = name.trim().charAt(0).toUpperCase() || 'V';
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-full font-display font-extrabold text-white',
        accent ? 'bg-gradient-to-br from-primary to-accent' : 'bg-gradient-to-br from-foreground-subtle to-surface-raised',
        className,
      )}
    >
      {avatarUrl ? <img src={avatarUrl} alt="" className="size-full object-cover" loading="lazy" /> : initial}
    </span>
  );
}

function ScorePill({ tag, name, score, accent, avatarUrl, username }: { tag: string; name: string; score: number; accent?: boolean; avatarUrl?: string | null; username?: string | null }) {
  const nameNode = <span className="block min-w-0 truncate text-[0.72rem] font-bold text-foreground-muted sm:text-xs">{name}</span>;
  return (
    <div
      className={cn(
        'pointer-events-auto flex min-w-0 flex-1 items-center gap-2 rounded-2xl border px-2 py-1.5 backdrop-blur-xl sm:max-w-[15rem] sm:gap-2.5 sm:px-3.5 sm:py-2.5',
        accent ? 'border-primary/60 bg-primary/10' : 'border-line-strong/60 bg-surface/80',
      )}
    >
      <PlayerAvatar name={name} avatarUrl={avatarUrl} accent={accent} className="size-8 text-sm sm:size-10 sm:text-base" />
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-[0.55rem] font-extrabold uppercase tracking-[0.18em]', accent ? 'text-primary' : 'text-foreground-subtle')}>{tag}</p>
        <div className="mt-0.5 flex items-end justify-between gap-2">
          {username ? (
            <Link href={`/@${username}`} title={`View ${name}'s profile`} className="min-w-0 hover:text-primary">{nameNode}</Link>
          ) : (
            nameNode
          )}
          <p className="font-display text-2xl font-extrabold leading-none tabular-nums sm:text-3xl">{score}</p>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-control border border-line bg-surface-raised/50 px-2 py-2">
      <p className="text-[0.55rem] font-extrabold uppercase tracking-[0.14em] text-foreground-subtle">{label}</p>
      <p className="mt-0.5 font-display text-lg font-extrabold leading-none tabular-nums">{value}</p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Arena                                                                      */
/* -------------------------------------------------------------------------- */

export function JiggleDuelArena() {
  const [look, setLook] = useState<TorsoSettings>(DEFAULT_LOOK);
  const [hydrated, setHydrated] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [user, setUser] = useState<Me | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [board, setBoard] = useState<ArenaLeaderboardData | null>(null);

  const [phase, setPhaseState] = useState<Phase>('lobby');
  const [match, setMatch] = useState<ArenaMatchView | null>(null);
  const [localScore, setLocalScore] = useState(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [searchInfo, setSearchInfo] = useState({ waitedMs: 0, online: 0 });
  const [error, setError] = useState<string | null>(null);
  const [goFlash, setGoFlash] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const arenaBoxRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const phaseRef = useRef<Phase>('lobby');
  const matchRef = useRef<ArenaMatchView | null>(null);
  const localScoreRef = useRef(0);
  const offsetRef = useRef(0);
  const finishedRef = useRef(false);
  const countRef = useRef(4);
  const floaterId = useRef(0);
  const audioRef = useRef<AudioContext | null>(null);
  const lookRef = useRef(look);
  lookRef.current = look;

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (arenaBoxRef.current) await arenaBoxRef.current.requestFullscreen();
    } catch { /* browser refused */ }
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const setPhaseSafe = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  /* ---------- Sound (synthesised, no files) ---------- */
  const tone = useCallback(
    (freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.06, slideTo?: number, delay = 0) => {
      if (!lookRef.current.sfx) return;
      try {
        if (!audioRef.current) {
          const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!AC) return;
          audioRef.current = new AC();
        }
        const ctx = audioRef.current;
        if (ctx.state === 'suspended') void ctx.resume();
        const t0 = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t0);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.03);
      } catch {
        /* audio is optional */
      }
    },
    [],
  );

  /* ---------- Stored look + auth + leaderboard ---------- */
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LOOK_KEY);
      if (raw) setLook({ ...DEFAULT_LOOK, ...sanitizeLook(JSON.parse(raw)) });
    } catch { /* ignore */ }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(LOOK_KEY, JSON.stringify(look));
    } catch { /* ignore */ }
  }, [look, hydrated]);

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        setUser(j?.data?.user ?? null);
        setAuthReady(true);
      })
      .catch(() => {
        if (alive) setAuthReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const loadBoard = useCallback(async () => {
    try {
      const r = await fetch('/api/arena/leaderboard', { cache: 'no-store' });
      const j = await r.json();
      if (r.ok && j?.data) setBoard(j.data as ArenaLeaderboardData);
    } catch { /* board is cosmetic */ }
  }, []);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  /* ---------- Match state helpers ---------- */
  const applyView = useCallback((view: ArenaMatchView) => {
    offsetRef.current = view.serverNow - Date.now();
    matchRef.current = view;
    setMatch(view);
  }, []);

  const addFloater = useCallback((f: Omit<Floater, 'id'>) => {
    const id = ++floaterId.current;
    setFloaters((prev) => [...prev.slice(-18), { ...f, id }]);
    window.setTimeout(() => {
      setFloaters((prev) => prev.filter((x) => x.id !== id));
    }, 780);
  }, []);

  const beginMatch = useCallback(
    (view: ArenaMatchView) => {
      finishedRef.current = false;
      countRef.current = 4;
      localScoreRef.current = 0;
      setLocalScore(0);
      setFloaters([]);
      setError(null);
      setGoFlash(false);
      setNowMs(Date.now());
      applyView(view);
      setPhaseSafe('intro');
      tone(520, 0.07, 'triangle', 0.045);
    },
    [applyView, setPhaseSafe, tone],
  );

  const finishMatch = useCallback(
    (view: ArenaMatchView | null) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      if (!view) {
        setError('That match expired. Start a new duel.');
        matchRef.current = null;
        setMatch(null);
        setPhaseSafe('lobby');
        return;
      }
      applyView(view);
      const won = view.winner === view.side;
      const draw = view.winner === 0;
      if (draw) {
        tone(440, 0.14, 'triangle', 0.055);
        tone(554, 0.24, 'triangle', 0.055, undefined, 0.1);
      } else if (won) {
        tone(523, 0.14, 'triangle', 0.06);
        tone(659, 0.14, 'triangle', 0.06, undefined, 0.11);
        tone(784, 0.18, 'triangle', 0.06, undefined, 0.22);
        tone(1046, 0.32, 'triangle', 0.065, undefined, 0.34);
      } else {
        tone(392, 0.16, 'sine', 0.055);
        tone(311, 0.18, 'sine', 0.055, undefined, 0.12);
        tone(233, 0.28, 'sine', 0.055, undefined, 0.24);
      }
      setPhaseSafe('result');
      void loadBoard();
    },
    [applyView, loadBoard, setPhaseSafe, tone],
  );

  const startBot = useCallback(async () => {
    setError(null);
    tone(600, 0.05, 'triangle', 0.035);
    try {
      const r = await fetch('/api/arena/bot', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.data?.match) throw new Error(j?.error || 'Could not start the AI match.');
      beginMatch(j.data.match as ArenaMatchView);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the AI match. Try again.');
      setPhaseSafe('lobby');
    }
  }, [beginMatch, setPhaseSafe, tone]);

  const findOpponent = useCallback(async () => {
    if (!authReady) return;
    setError(null);
    tone(620, 0.05, 'triangle', 0.035);
    setSearchInfo({ waitedMs: 0, online: board?.online ?? 0 });
    setPhaseSafe('searching');
    if (!user) return; // Guest: the search effect below falls back to the AI rival.
    try {
      const r = await fetch('/api/arena/queue', { method: 'POST' });
      const j = await r.json().catch(() => null);
      if (!r.ok) {
        setError(j?.error || 'Could not start matchmaking.');
        setPhaseSafe('lobby');
        return;
      }
      const d = j?.data;
      if (d?.state === 'matched' && d.match) beginMatch(d.match as ArenaMatchView);
      else if (d?.state === 'searching') setSearchInfo({ waitedMs: d.waitedMs ?? 0, online: d.online ?? 0 });
    } catch {
      setError('Network hiccup — try again.');
      setPhaseSafe('lobby');
    }
  }, [authReady, user, board?.online, beginMatch, setPhaseSafe, tone]);

  const cancelSearch = useCallback(() => {
    setSearchInfo({ waitedMs: 0, online: board?.online ?? 0 });
    setPhaseSafe('lobby');
    if (user) void fetch('/api/arena/queue', { method: 'DELETE' }).catch(() => {});
  }, [board?.online, setPhaseSafe, user]);

  const backToLobby = useCallback(() => {
    if (matchRef.current && matchRef.current.status === 'live' && user) {
      void fetch('/api/arena/queue', { method: 'DELETE' }).catch(() => {});
    }
    finishedRef.current = false;
    matchRef.current = null;
    localScoreRef.current = 0;
    setMatch(null);
    setLocalScore(0);
    setFloaters([]);
    setError(null);
    setGoFlash(false);
    setPhaseSafe('lobby');
  }, [setPhaseSafe, user]);

  const playAgain = useCallback(() => {
    const m = matchRef.current;
    if (m?.mode === 'bot') void startBot();
    else void findOpponent();
  }, [findOpponent, startBot]);

  /* ---------- Guest search: scan for ARENA_GUEST_SEARCH_MS, then the AI rival ---------- */
  useEffect(() => {
    if (phase !== 'searching' || !authReady || user) return;
    let alive = true;
    const started = Date.now();
    const id = window.setInterval(() => {
      if (!alive) return;
      const waited = Date.now() - started;
      setSearchInfo((s) => ({ ...s, waitedMs: waited }));
      if (waited >= ARENA_GUEST_SEARCH_MS) {
        window.clearInterval(id);
        void startBot();
      }
    }, 110);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [phase, authReady, user, startBot]);

  /* ---------- Signed-in queue polling (live players first) ---------- */
  useEffect(() => {
    if (phase !== 'searching' || !user) return;
    let alive = true;
    let timer = 0;
    const poll = async () => {
      if (!alive) return;
      let next = 850;
      try {
        const r = await fetch('/api/arena/queue', { cache: 'no-store' });
        const j = await r.json().catch(() => null);
        if (!alive) return;
        if (r.ok && j?.data) {
          const d = j.data;
          if (d.state === 'matched' && d.match) {
            beginMatch(d.match as ArenaMatchView);
            return;
          }
          if (d.state === 'searching') {
            setSearchInfo({ waitedMs: d.waitedMs ?? 0, online: d.online ?? 0 });
          } else if (d.state === 'idle') {
            // The queue entry was cleared (for example by a reconnect). Join again.
            const post = await fetch('/api/arena/queue', { method: 'POST' });
            const pj = await post.json().catch(() => null);
            if (alive && post.ok && pj?.data?.state === 'matched' && pj.data.match) {
              beginMatch(pj.data.match as ArenaMatchView);
              return;
            }
          }
        } else if (r.status === 401) {
          setError('Your session ended. Sign in again to match live players.');
          setPhaseSafe('lobby');
          return;
        }
      } catch {
        next = 1300;
      }
      if (alive) timer = window.setTimeout(poll, next);
    };
    timer = window.setTimeout(poll, 780);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [phase, user, beginMatch, setPhaseSafe]);

  /* ---------- Round clock: intro → playing → ending ---------- */
  const active = phase === 'intro' || phase === 'playing' || phase === 'ending';
  useEffect(() => {
    if (!match || !active) return;
    let alive = true;
    const tick = () => {
      if (!alive) return;
      setNowMs(Date.now());
      const m = matchRef.current;
      if (!m) return;
      const now = Date.now() + offsetRef.current;
      const ph = phaseRef.current;
      if (ph === 'intro') {
        const left = m.startsAt - now;
        const count = Math.max(0, Math.min(3, Math.ceil(left / 1000)));
        if (count >= 1 && count !== countRef.current) {
          countRef.current = count;
          tone(640, 0.085, 'triangle', 0.05);
        }
        if (left <= 0) {
          countRef.current = 0;
          setPhaseSafe('playing');
          setGoFlash(true);
          tone(980, 0.22, 'triangle', 0.07);
          window.setTimeout(() => setGoFlash(false), 700);
        }
      } else if (ph === 'playing' && now >= m.endsAt) {
        setPhaseSafe('ending');
        tone(520, 0.18, 'sine', 0.055, 260);
      }
    };
    tick();
    const id = window.setInterval(tick, 55);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [match?.id, active, setPhaseSafe, tone]);

  /* ---------- Score submit + opponent sync ---------- */
  const ending = phase === 'ending';
  useEffect(() => {
    const m = matchRef.current;
    if (!m || !['intro', 'playing', 'ending'].includes(phaseRef.current)) return;
    const matchId = m.id;
    const token = m.token;
    let alive = true;
    let timer = 0;
    const send = async () => {
      if (!alive || finishedRef.current) return;
      const current = matchRef.current;
      if (!current || current.id !== matchId) return;
      try {
        const r = await fetch(`/api/arena/match/${matchId}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token, score: localScoreRef.current }),
        });
        const j = await r.json().catch(() => null);
        if (!alive) return;
        if (r.ok && j?.data) {
          const view = j.data as ArenaMatchView;
          if (view.status === 'finished') {
            finishMatch(view);
            return;
          }
          applyView(view);
        } else if (r.status === 404) {
          finishMatch(null);
          return;
        }
      } catch {
        /* retry on the next tick */
      }
      if (alive) timer = window.setTimeout(send, phaseRef.current === 'ending' ? 300 : 650);
    };
    timer = window.setTimeout(send, 260);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [match?.id, ending, applyView, finishMatch]);

  /* ---------- Tap handlers ---------- */
  const handleHit = useCallback(
    (hit: TorsoHit) => {
      tone(150 + Math.random() * 35, 0.12, 'sine', 0.06, 62);
      tone(520 + Math.random() * 90, 0.045, 'triangle', 0.02, 330);
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const x = hit.x - rect.left;
      const y = hit.y - rect.top;
      addFloater({ x, y, kind: 'ring', tilt: 0 });
      const m = matchRef.current;
      const nowSynced = Date.now() + offsetRef.current;
      const inWindow = phaseRef.current === 'playing' && !!m && nowSynced >= m.startsAt && nowSynced <= m.endsAt + 350;
      if (!inWindow) return;
      localScoreRef.current += 1;
      setLocalScore(localScoreRef.current);
      addFloater({
        x: x + (Math.random() * 36 - 18),
        y: y - 10,
        kind: 'plus',
        tilt: Math.random() * 24 - 12,
      });
      try {
        navigator.vibrate?.(6);
      } catch { /* ignore */ }
    },
    [addFloater, tone],
  );

  const handleMiss = useCallback(
    (point: { x: number; y: number }) => {
      if (phaseRef.current !== 'playing') return;
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      addFloater({ x: point.x - rect.left, y: point.y - rect.top, kind: 'miss', tilt: 0 });
    },
    [addFloater],
  );

  /* ---------- Derived values for render ---------- */
  const offset = offsetRef.current;
  const clockNow = nowMs + offset;
  const startsIn = match ? Math.max(0, match.startsAt - clockNow) : 0;
  const remaining = match ? Math.max(0, match.endsAt - clockNow) : 0;
  const elapsed = match ? Math.min(match.durationMs, Math.max(0, clockNow - match.startsAt)) : 0;
  const countdown = Math.max(1, Math.min(3, Math.ceil(startsIn / 1000)));
  const timerText = phase === 'intro' ? String(countdown) : (Math.ceil(remaining / 100) / 10).toFixed(1);
  const oppLive = match
    ? match.status === 'live' && match.mode === 'bot' && typeof match.botRate === 'number' && typeof match.botSeed === 'number'
      ? botScoreAt(match.botRate, match.botSeed, elapsed)
      : match.opp.score
    : 0;
  const myShown = match && match.status === 'finished' ? match.you.score : localScore;
  const oppShown = match && match.status === 'finished' ? match.opp.score : Math.round(oppLive);
  const verdict = match
    ? match.winner === 0
      ? 'draw'
      : match.winner === match.side
        ? 'win'
        : 'lose'
    : 'draw';
  const locked = phase === 'intro' || phase === 'playing' || phase === 'ending';
  const matLabel = MATERIALS.find((m) => m.id === look.material)?.label ?? 'Real skin';

  return (
    <div className="relative">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[30rem] overflow-hidden">
        <div className="hero-aurora absolute inset-0 opacity-60" />
        <div className="hero-grid absolute inset-0 opacity-40" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-background to-transparent" />
      </div>

      <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/arena"
              className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3 py-1.5 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/50 hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" aria-hidden /> Arena
            </Link>
            <h1 className="inline-flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">
              <Swords className="size-6 text-primary" aria-hidden />
              Jiggle <span className="signal-text">Duel</span>
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3 py-1.5 text-[0.68rem] font-bold text-foreground-muted sm:inline-flex">
              <Timer className="size-3.5 text-primary" aria-hidden /> 30-second rounds
            </span>
            <button
              type="button"
              onClick={() => setHidden((h) => !h)}
              className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3 py-1.5 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/50 hover:text-foreground"
              aria-pressed={hidden}
            >
              {hidden ? <Eye className="size-3.5" aria-hidden /> : <EyeOff className="size-3.5" aria-hidden />}
              {hidden ? 'Show' : 'Hide'}
            </button>
            <button
              type="button"
              onClick={() => setLook((l) => ({ ...l, sfx: !l.sfx }))}
              aria-label={look.sfx ? 'Mute sound' : 'Turn sound on'}
              title={look.sfx ? 'Mute sound' : 'Turn sound on'}
              className="grid size-9 place-items-center rounded-full border border-line bg-surface/70 text-foreground-muted transition-colors hover:border-primary/50 hover:text-foreground"
            >
              {look.sfx ? <Volume2 className="size-4" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3 py-1.5 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/50 hover:text-foreground"
            >
              {isFullscreen ? <Minimize className="size-3.5" aria-hidden /> : <Maximize className="size-3.5" aria-hidden />}
              <span className="hidden sm:inline">{isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}</span>
            </button>
          </div>
        </header>

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
          {/* Stage column */}
          <section className="min-w-0">
            <div ref={arenaBoxRef} className={cn('relative overflow-hidden rounded-[1.8rem] border border-line-strong/70 bg-surface/40 shadow-lifted', isFullscreen && 'flex flex-col justify-center rounded-none border-0 bg-background')}>
              <div ref={stageRef} className={cn('relative w-full select-none', isFullscreen ? 'h-screen min-h-0' : 'h-[min(72vh,740px)] min-h-[500px] sm:min-h-[580px]')}>
                {/* ambient background */}
                <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
                  <div className="arena-glow absolute left-1/2 top-[46%] h-[27rem] w-[27rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/25 blur-[95px]" />
                  <div className="absolute left-[24%] top-[26%] h-56 w-56 rounded-full bg-accent/20 blur-[80px]" />
                  <div className="absolute right-[22%] top-[38%] h-48 w-48 rounded-full bg-brass/10 blur-[70px]" />
                  <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-surface/90 via-surface/40 to-transparent" />
                  <div className="hero-grid absolute inset-0 opacity-25" />
                </div>

                {/* 3D torso */}
                <div className={cn('absolute inset-0 transition-all duration-500', hidden && 'arena-privacy')}>
                  <TorsoStage look={look} onHit={handleHit} onMiss={handleMiss} />
                </div>

                {/* floating +1 / ring / miss markers */}
                <div aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
                  {floaters.map((f) =>
                    f.kind === 'ring' ? (
                      <span
                        key={f.id}
                        className="arena-ring pointer-events-none absolute block size-16 rounded-full border-2 border-primary/80"
                        style={{ left: f.x, top: f.y }}
                      />
                    ) : (
                      <span
                        key={f.id}
                        className={cn(
                          'arena-float pointer-events-none absolute font-display font-extrabold',
                          f.kind === 'plus'
                            ? 'text-xl text-primary drop-shadow-[0_2px_10px_rgba(255,60,130,0.6)] sm:text-2xl'
                            : 'text-xs text-foreground-subtle',
                        )}
                        style={{ left: f.x, top: f.y, ['--tilt' as string]: `${f.tilt}deg` }}
                      >
                        {f.kind === 'plus' ? '+1' : 'miss'}
                      </span>
                    ),
                  )}
                </div>

                {/* Duel HUD */}
                {match && active ? (
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-center gap-2 p-2.5 sm:gap-3 sm:p-4">
                    <ScorePill tag="You" name={match.you.name} score={myShown} accent avatarUrl={match.you.avatarUrl} username={match.you.username} />
                    <div
                      className={cn(
                        'shrink-0 rounded-2xl border px-3 py-2 text-center backdrop-blur-xl sm:px-4',
                        remaining <= 5.05 && phase !== 'intro'
                          ? 'border-danger/60 bg-danger/15'
                          : 'border-line-strong/70 bg-surface/80',
                      )}
                    >
                      <p className="text-[0.52rem] font-extrabold uppercase tracking-[0.2em] text-foreground-subtle">
                        {phase === 'intro' ? 'Get ready' : phase === 'ending' ? 'Time' : 'Clock'}
                      </p>
                      <p className="font-display text-2xl font-extrabold leading-none tabular-nums sm:text-3xl">
                        {timerText}
                        <span className="ml-0.5 text-[0.6rem] text-foreground-subtle">s</span>
                      </p>
                    </div>
                    <ScorePill
                      tag={match.opp.isBot ? 'AI rival' : 'Opponent'}
                      name={match.opp.name}
                      score={oppShown}
                      avatarUrl={match.opp.avatarUrl}
                      username={match.opp.username}
                    />
                  </div>
                ) : null}

                {/* Floating fullscreen toggle during a round */}
                {match && (phase === 'intro' || phase === 'playing' || phase === 'ending') ? (
                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                    title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                    className="absolute bottom-3 right-3 z-40 grid size-10 place-items-center rounded-full border border-line-strong/70 bg-background/70 text-foreground-muted backdrop-blur-md transition-colors hover:border-primary/60 hover:text-foreground"
                  >
                    {isFullscreen ? <Minimize className="size-4" aria-hidden /> : <Maximize className="size-4" aria-hidden />}
                  </button>
                ) : null}

                {/* Countdown 3-2-1 */}
                {phase === 'intro' && match ? (
                  <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                    <div key={countdown} className="arena-count-pop text-center">
                      <p className="signal-text font-display text-[7rem] font-extrabold leading-none drop-shadow-[0_10px_40px_rgba(255,45,120,0.45)] sm:text-[9.5rem]">
                        {countdown}
                      </p>
                      <p className="mt-1 text-[0.62rem] font-extrabold uppercase tracking-[0.3em] text-foreground-muted">
                        Tap her breasts to jiggle
                      </p>
                    </div>
                  </div>
                ) : null}

                {/* GO! flash */}
                {phase === 'playing' && goFlash ? (
                  <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                    <p className="arena-count-pop signal-text font-display text-7xl font-extrabold sm:text-8xl">GO!</p>
                  </div>
                ) : null}

                {/* Time! */}
                {phase === 'ending' ? (
                  <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                    <p className="arena-count-pop signal-text font-display text-6xl font-extrabold sm:text-7xl">Time!</p>
                  </div>
                ) : null}

                {/* First-tap hint */}
                {phase === 'playing' && localScore === 0 ? (
                  <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center px-4">
                    <p className="inline-flex items-center gap-1.5 rounded-pill border border-primary/40 bg-background/70 px-4 py-2 text-xs font-bold text-foreground backdrop-blur-md">
                      <Sparkles className="size-3.5 text-primary" aria-hidden /> Tap her breasts — every tap scores
                    </p>
                  </div>
                ) : null}

                {/* Lobby CTA */}
                {phase === 'lobby' ? (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center bg-gradient-to-t from-background via-background/75 to-transparent p-3 pt-20 sm:p-5 sm:pt-24">
                    <div className="pointer-events-auto w-full max-w-xl rounded-[1.5rem] border border-line-strong/70 bg-surface/85 p-4 text-center shadow-lifted backdrop-blur-xl sm:p-5">
                      <p className="text-[0.6rem] font-extrabold uppercase tracking-[0.22em] text-primary">
                        Velvet Arena · 30-second duel
                      </p>
                      <h2 className="mt-1.5 font-display text-3xl font-extrabold tracking-[-0.03em] sm:text-4xl">
                        Ready to <span className="signal-text">jiggle?</span>
                      </h2>
                      <p className="mx-auto mt-1.5 max-w-md text-[0.82rem] leading-relaxed text-foreground-muted">
                        Tap her breasts to make them jiggle. Every tap scores one point. Whoever lands the most taps in
                        30 seconds wins.
                      </p>
                      <div className="mt-3.5 flex flex-col gap-2 sm:flex-row sm:justify-center">
                        <button
                          type="button"
                          onClick={() => void findOpponent()}
                          disabled={!authReady}
                          className="signal-gradient inline-flex items-center justify-center gap-2 rounded-pill px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:scale-[1.02] active:scale-95 disabled:opacity-60"
                        >
                          <Swords className="size-4" aria-hidden /> Find a live match
                        </button>
                        <button
                          type="button"
                          onClick={() => void startBot()}
                          className="inline-flex items-center justify-center gap-2 rounded-pill border border-line-strong bg-surface-raised/70 px-5 py-2.5 text-sm font-bold text-foreground transition-colors hover:border-primary/60 hover:text-primary"
                        >
                          <Bot className="size-4" aria-hidden /> Play the AI rival
                        </button>
                      </div>
                      <p className="mt-2.5 text-[0.7rem] font-semibold text-foreground-subtle">
                        {!authReady ? (
                          'Checking your session…'
                        ) : user ? (
                          <>
                            Signed in as <span className="text-foreground-muted">{user.displayName}</span> · live players
                            first, AI rival after {Math.round(ARENA_SEARCH_MS / 1000)}s.
                          </>
                        ) : (
                          <>
                            <Link href="/login" className="text-primary underline-offset-2 hover:underline">
                              Sign in
                            </Link>{' '}
                            to duel live players. Guests play the AI rival.
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                ) : null}

                {/* Searching overlay */}
                {phase === 'searching' ? (
                  <div className="absolute inset-0 z-30 flex items-center justify-center bg-background/70 p-4 backdrop-blur-md">
                    <div className="w-full max-w-md rounded-[1.6rem] border border-line-strong/70 bg-surface/90 p-6 text-center shadow-lifted sm:p-7">
                      <div className="relative mx-auto grid size-24 place-items-center">
                        <span className="arena-ping absolute inset-0 rounded-full border border-primary/60" aria-hidden />
                        <span className="arena-ping arena-ping-delay absolute inset-0 rounded-full border border-primary/40" aria-hidden />
                        <span className="arena-ping arena-ping-delay-2 absolute inset-0 rounded-full border border-accent/40" aria-hidden />
                        <span className="grid size-16 place-items-center rounded-full border border-primary/50 bg-primary/10">
                          <Swords className="size-7 text-primary" aria-hidden />
                        </span>
                      </div>
                      <h3 className="mt-5 font-display text-2xl font-extrabold">
                        {user ? 'Finding a live player…' : 'Scanning the arena…'}
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-foreground-muted">
                        {user
                          ? `Signed-in players are paired first. If nobody is free in ${Math.round(ARENA_SEARCH_MS / 1000)} seconds, the AI rival steps in.`
                          : 'Live duels need a signed-in player. The AI rival is warming up for you.'}
                      </p>
                      <div className="mt-4 flex items-center justify-center gap-2 text-xs font-bold text-foreground-subtle">
                        <Timer className="size-3.5" aria-hidden /> {(searchInfo.waitedMs / 1000).toFixed(1)}s
                        <span aria-hidden>·</span>
                        <Users className="size-3.5" aria-hidden /> {searchInfo.online} waiting
                      </div>
                      <button
                        type="button"
                        onClick={cancelSearch}
                        className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-pill border border-line-strong bg-surface-raised/60 px-5 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/50 hover:text-foreground"
                      >
                        <X className="size-3.5" aria-hidden /> Cancel search
                      </button>
                    </div>
                  </div>
                ) : null}

                {/* Result overlay */}
                {phase === 'result' && match ? (
                  <div className="arena-result-in absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-background/80 p-3 backdrop-blur-md sm:p-5">
                    <div className="w-full max-w-lg rounded-[1.7rem] border border-line-strong bg-surface/95 p-5 text-center shadow-lifted sm:p-7">
                      <p className="inline-flex items-center gap-1.5 rounded-pill border border-primary/40 bg-primary/10 px-3 py-1 text-[0.6rem] font-extrabold uppercase tracking-[0.16em] text-primary">
                        {match.mode === 'bot' ? <Bot className="size-3.5" aria-hidden /> : <Swords className="size-3.5" aria-hidden />}
                        {match.mode === 'bot' ? 'AI duel' : 'Live duel'} · 30s
                      </p>
                      <h2
                        className={cn(
                          'mt-3 font-display text-4xl font-extrabold tracking-[-0.03em] sm:text-5xl',
                          verdict === 'win' && 'signal-text',
                        )}
                      >
                        {verdict === 'win' ? 'You win!' : verdict === 'draw' ? 'Dead even' : `${match.opp.name} wins`}
                      </h2>
                      <p className="mt-1.5 text-sm text-foreground-muted">
                        {verdict === 'win'
                          ? 'Fastest fingers in the arena.'
                          : verdict === 'draw'
                            ? 'Nobody blinked. Run it back?'
                            : 'Close one. Rematch and take the crown.'}
                      </p>

                      <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
                        <div
                          className={cn(
                            'rounded-2xl border p-3',
                            verdict === 'win' ? 'border-primary/60 bg-primary/10' : 'border-line bg-surface-raised/60',
                          )}
                        >
                          <p className="text-[0.56rem] font-extrabold uppercase tracking-[0.16em] text-foreground-subtle">You</p>
                          <div className="mt-1.5 flex items-center justify-center gap-2">
                            <PlayerAvatar name={match.you.name} avatarUrl={match.you.avatarUrl} accent className="size-8 text-xs" />
                            {match.you.username ? (
                              <Link href={`/@${match.you.username}`} className="min-w-0 truncate text-xs font-bold text-foreground-muted hover:text-primary">{match.you.name}</Link>
                            ) : (
                              <span className="min-w-0 truncate text-xs font-bold text-foreground-muted">{match.you.name}</span>
                            )}
                          </div>
                          <p className="mt-1 font-display text-4xl font-extrabold tabular-nums sm:text-5xl">{match.you.score}</p>
                        </div>
                        <span className="font-display text-sm font-extrabold text-foreground-subtle">VS</span>
                        <div
                          className={cn(
                            'rounded-2xl border p-3',
                            verdict === 'lose' ? 'border-primary/60 bg-primary/10' : 'border-line bg-surface-raised/60',
                          )}
                        >
                          <p className="text-[0.56rem] font-extrabold uppercase tracking-[0.16em] text-foreground-subtle">
                            {match.opp.isBot ? 'AI rival' : 'Opponent'}
                          </p>
                          <div className="mt-1.5 flex items-center justify-center gap-2">
                            <PlayerAvatar name={match.opp.name} avatarUrl={match.opp.avatarUrl} accent={verdict === 'lose'} className="size-8 text-xs" />
                            {match.opp.username ? (
                              <Link href={`/@${match.opp.username}`} className="min-w-0 truncate text-xs font-bold text-foreground-muted hover:text-primary">{match.opp.name}</Link>
                            ) : (
                              <span className="min-w-0 truncate text-xs font-bold text-foreground-muted">{match.opp.name}</span>
                            )}
                          </div>
                          <p className="mt-1 font-display text-4xl font-extrabold tabular-nums sm:text-5xl">{match.opp.score}</p>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-3 gap-2">
                        <Stat label="Taps / sec" value={(match.you.score / Math.max(1, match.durationMs / 1000)).toFixed(1)} />
                        {user ? (
                          <>
                            <Stat label="Your best" value={String(Math.max(board?.me?.bestScore ?? 0, match.you.score))} />
                            <Stat label="All-time wins" value={String(board?.me?.wins ?? 0)} />
                          </>
                        ) : (
                          <>
                            <Stat label="Mode" value="Guest" />
                            <Stat label="Ranked" value="Sign in" />
                          </>
                        )}
                      </div>

                      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                        <button
                          type="button"
                          onClick={playAgain}
                          className="signal-gradient inline-flex flex-1 items-center justify-center gap-2 rounded-pill px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:scale-[1.02] active:scale-95"
                        >
                          <RotateCcw className="size-4" aria-hidden /> Play again
                        </button>
                        <button
                          type="button"
                          onClick={backToLobby}
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded-pill border border-line-strong bg-surface-raised/60 px-5 py-2.5 text-sm font-bold text-foreground transition-colors hover:border-primary/60 hover:text-primary"
                        >
                          <ArrowLeft className="size-4" aria-hidden /> Back to lobby
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Error toast */}
                {error ? (
                  <div className="pointer-events-none absolute inset-x-0 top-20 z-40 flex justify-center px-4">
                    <button
                      type="button"
                      onClick={() => setError(null)}
                      role="alert"
                      className="pointer-events-auto rounded-pill border border-danger/50 bg-background/90 px-4 py-2 text-xs font-bold text-danger shadow-lifted backdrop-blur"
                    >
                      {error}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[0.7rem] font-semibold text-foreground-subtle">
              <p>{hidden ? 'Privacy blur is on — tap Show to reveal the stage.' : 'Tap her breasts to jiggle. Only taps during the 30-second round score.'}</p>
              <p className="hidden sm:block">Real-skin physics · signed-in players matched first · AI rival always ready</p>
            </div>
          </section>

          {/* Controls column */}
          <aside className="min-w-0 space-y-4">
            <div className="rounded-[1.6rem] border border-line-strong/70 bg-surface/75 p-4 backdrop-blur-xl sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[0.62rem] font-extrabold uppercase tracking-[0.2em] text-foreground-subtle">Look &amp; feel</p>
                {locked ? (
                  <span className="inline-flex items-center gap-1 rounded-pill border border-line px-2 py-0.5 text-[0.56rem] font-bold text-foreground-subtle">
                    <Loader2 className="size-3 animate-spin" aria-hidden /> locked in duel
                  </span>
                ) : null}
              </div>

              <div className="mt-4 space-y-5">
                {/* Material */}
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-[0.6rem] font-extrabold uppercase tracking-[0.16em] text-foreground-subtle">Material</p>
                    <span className="text-[0.66rem] font-extrabold text-primary">{matLabel}</span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {MATERIALS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        disabled={locked}
                        aria-pressed={look.material === m.id}
                        onClick={() => setLook((l) => ({ ...l, material: m.id }))}
                        className={cn(
                          'flex flex-col items-center gap-1.5 rounded-control border px-1.5 py-2.5 text-[0.6rem] font-bold transition-all',
                          look.material === m.id
                            ? 'border-primary/70 bg-primary/10 text-foreground shadow-glow'
                            : 'border-line bg-surface-raised/50 text-foreground-muted hover:border-line-strong hover:text-foreground',
                          locked && 'cursor-not-allowed opacity-50',
                        )}
                      >
                        <span className="size-6 rounded-full border border-white/20 shadow-inner" style={{ backgroundImage: m.swatch }} aria-hidden />
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Nipples */}
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-[0.6rem] font-extrabold uppercase tracking-[0.16em] text-foreground-subtle">Nipples</p>
                    <span className="text-[0.66rem] font-extrabold text-primary">
                      {NIPPLES.find((n) => n.id === look.nipple)?.label}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {NIPPLES.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        disabled={locked}
                        aria-pressed={look.nipple === n.id}
                        onClick={() => setLook((l) => ({ ...l, nipple: n.id }))}
                        className={cn(
                          'flex flex-col items-center gap-1.5 rounded-control border px-1.5 py-2.5 text-[0.6rem] font-bold transition-all',
                          look.nipple === n.id
                            ? 'border-primary/70 bg-primary/10 text-foreground shadow-glow'
                            : 'border-line bg-surface-raised/50 text-foreground-muted hover:border-line-strong hover:text-foreground',
                          locked && 'cursor-not-allowed opacity-50',
                        )}
                      >
                        <span className="size-6 rounded-full border border-white/20 shadow-inner" style={{ backgroundImage: n.swatch }} aria-hidden />
                        {n.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Accessories */}
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-[0.6rem] font-extrabold uppercase tracking-[0.16em] text-foreground-subtle">Accessories</p>
                    <span className="text-[0.66rem] font-extrabold text-primary">
                      {ACCESSORIES.find((a) => a.id === look.accessory)?.label}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {ACCESSORIES.map((a) => {
                      const Icon = a.icon;
                      return (
                        <button
                          key={a.id}
                          type="button"
                          disabled={locked}
                          aria-pressed={look.accessory === a.id}
                          onClick={() => setLook((l) => ({ ...l, accessory: a.id }))}
                          className={cn(
                            'flex flex-col items-center gap-1 rounded-control border px-1.5 py-2.5 text-[0.6rem] font-bold transition-all',
                            look.accessory === a.id
                              ? 'border-primary/70 bg-primary/10 text-foreground shadow-glow'
                              : 'border-line bg-surface-raised/50 text-foreground-muted hover:border-line-strong hover:text-foreground',
                            locked && 'cursor-not-allowed opacity-50',
                          )}
                        >
                          <Icon className="size-4" aria-hidden />
                          {a.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Clothing */}
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-[0.6rem] font-extrabold uppercase tracking-[0.16em] text-foreground-subtle">Clothing</p>
                    <span className="text-[0.66rem] font-extrabold text-primary">
                      {CLOTHING.find((c) => c.id === look.clothing)?.label}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {CLOTHING.map((c) => {
                      const Icon = c.icon;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={locked}
                          aria-pressed={look.clothing === c.id}
                          onClick={() => setLook((l) => ({ ...l, clothing: c.id }))}
                          className={cn(
                            'flex flex-col items-center gap-1 rounded-control border px-1.5 py-2.5 text-[0.6rem] font-bold transition-all',
                            look.clothing === c.id
                              ? 'border-primary/70 bg-primary/10 text-foreground shadow-glow'
                              : 'border-line bg-surface-raised/50 text-foreground-muted hover:border-line-strong hover:text-foreground',
                            locked && 'cursor-not-allowed opacity-50',
                          )}
                        >
                          <Icon className="size-4" aria-hidden />
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Physics */}
                <div>
                  <p className="text-[0.6rem] font-extrabold uppercase tracking-[0.16em] text-foreground-subtle">Physics</p>
                  <div className="mt-3 space-y-3.5">
                    {SLIDERS.map((s) => {
                      const value = look[s.key];
                      const fill = ((value - s.min) / (s.max - s.min)) * 100;
                      return (
                        <div key={s.key}>
                          <div className="flex items-center justify-between text-[0.7rem] font-bold">
                            <span className="text-foreground-muted">{s.label}</span>
                            <span className="tabular-nums text-foreground">
                              {value}
                              {s.unit}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={s.min}
                            max={s.max}
                            step={1}
                            value={value}
                            disabled={locked}
                            aria-label={s.label}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              setLook((l) => ({ ...l, [s.key]: Number.isFinite(next) ? next : l[s.key] }));
                            }}
                            className="arena-range mt-1.5 w-full"
                            style={{ ['--fill' as string]: `${fill}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Weekly leaderboard (hidden when the admin disables the public leaderboard) */}
            {board?.enabled === true ? (
              <div className="rounded-[1.6rem] border border-line-strong/70 bg-surface/75 p-4 backdrop-blur-xl sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-[0.62rem] font-extrabold uppercase tracking-[0.2em] text-foreground-subtle">
                    <Trophy className="size-3.5 text-brass" aria-hidden /> Weekly leaderboard
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-pill border border-line bg-surface-raised/60 px-2 py-0.5 text-[0.58rem] font-bold text-foreground-subtle">
                    <Users className="size-3" aria-hidden /> {board?.online ?? 0} searching
                  </span>
                </div>
                <p className="mt-1 text-[0.64rem] font-semibold text-foreground-subtle">
                  Total score across all Arena games · top 3 win Kisses every Monday. <Link href="/arena#weekly" className="text-primary underline-offset-2 hover:underline">See full board</Link>
                </p>
                <ol className="mt-3 space-y-1.5">
                  {(board?.weekly?.top ?? []).slice(0, 5).map((row) => (
                    <li
                      key={row.userId}
                      className={cn(
                        'flex items-center gap-2.5 rounded-control border border-line/70 bg-surface-raised/40 px-2.5 py-1.5 text-xs',
                        row.isMe ? 'border-primary/45 bg-primary/10' : '',
                      )}
                    >
                      <span
                        className={cn(
                          'grid size-6 shrink-0 place-items-center rounded-full font-display text-[0.66rem] font-extrabold',
                          row.rank === 1
                            ? 'bg-brass/20 text-brass'
                            : row.rank === 2
                              ? 'bg-foreground/10 text-foreground'
                              : row.rank === 3
                                ? 'bg-primary/15 text-primary'
                                : 'text-foreground-subtle',
                        )}
                      >
                        {row.rank}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-bold">{row.displayName}</span>
                      <span className="shrink-0 font-extrabold tabular-nums text-foreground">
                        {row.score}
                        <span className="ml-1 text-[0.56rem] font-semibold text-foreground-subtle">pts</span>
                      </span>
                    </li>
                  ))}
                  {(!board || (board.weekly?.top?.length ?? 0) === 0) ? (
                    <li className="rounded-control border border-dashed border-line px-3 py-4 text-center text-[0.72rem] text-foreground-subtle">
                      No scores this week yet. Play a duel to open the board.
                    </li>
                  ) : null}
                </ol>
                {user && board?.weekly?.me ? (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-control border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-xs">
                    <span className="min-w-0 truncate font-bold">You · #{board.weekly.me.rank} this week</span>
                    <span className="shrink-0 tabular-nums text-foreground-muted">{board.weekly.me.score} pts</span>
                  </div>
                ) : user ? (
                  <p className="mt-3 text-[0.66rem] font-semibold text-foreground-subtle">
                    Play a duel this week to enter the ranking.
                  </p>
                ) : (
                  <p className="mt-3 text-[0.66rem] font-semibold text-foreground-subtle">
                    <Link href="/login" className="text-primary underline-offset-2 hover:underline">
                      Sign in
                    </Link>{' '}
                    to rank your scores against other players.
                  </p>
                )}
              </div>
            ) : null}
          </aside>
        </div>
      </div>
    </div>
  );
}
