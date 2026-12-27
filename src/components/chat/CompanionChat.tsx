'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Heart, Loader2, MessageCircle, Send, Sparkles, X } from 'lucide-react';

import { cn } from '@/lib/utils';

type Role = 'user' | 'assistant';
interface Msg { role: Role; content: string; provider?: string }

interface CompanionChatProps {
  enabled: boolean;
  name: string;
  persona: string;
  greeting: string;
}

/** Character art for each persona — all live under /assets/girls. */
const PERSONAS: Record<string, { src: string; accent: string; lines: string[] }> = {
  belle: { src: '/assets/girls/belle.webp', accent: '#FF3D7F', lines: ['Mmm, careful where you point that 😏', 'Oh? You like the red latex, don’t you…', 'That tickles, you tease 💋'] },
  kitty: { src: '/assets/girls/kitty.webp', accent: '#FF7AD9', lines: ['Nya~ hands off the ears? …okay, maybe not.', 'Hehe, you found my soft spot 🐾', 'Playing with the headphones means you like my mix 😉'] },
  girl_1: { src: '/assets/girls/girl_1.webp', accent: '#C0A8FF', lines: ['Easy there, tiger 🐾', 'The wolf bites back, you know.', 'You’re brave for petting her…'] },
  girl_2: { src: '/assets/girls/girl_2.webp', accent: '#FFB07A', lines: ['Redheads are trouble — worth it though.', 'Mmm, are you blushing? 🔥', 'Keep those hands polite… or don’t.'] },
  girl_3: { src: '/assets/girls/girl_3.webp', accent: '#FF9F4D', lines: ['Careful — I run hot 🌶️', 'You’re staring at the wrong place… or the right one?', 'Orange is my warning colour 😉'] },
  girl_4: { src: '/assets/girls/girl_4.webp', accent: '#FF8FC8', lines: ['Bunny wants a carrot… or a compliment 🐰', 'Hehe, gentle!', 'Fluff is a privilege, not a right 💕'] },
  girl_5: { src: '/assets/girls/girl_5.webp', accent: '#FFD166', lines: ['Gold looks good on me, doesn’t it? ✨', 'Touch the halo of curls and I’ll purr.', 'You have expensive taste, I like that.'] },
};

type HotKey = 'head' | 'cheek' | 'chest' | 'waist' | 'legs';
const HOT_ZONES: Array<{ key: HotKey; label: string; style: React.CSSProperties }> = [
  { key: 'head', label: 'Tap her head', style: { left: '26%', top: '1%', width: '48%', height: '22%' } },
  { key: 'cheek', label: 'Pinch her cheek', style: { left: '30%', top: '16%', width: '36%', height: '14%' } },
  { key: 'chest', label: 'Poke her heart', style: { left: '24%', top: '32%', width: '52%', height: '24%' } },
  { key: 'waist', label: 'Tickle her waist', style: { left: '26%', top: '54%', width: '46%', height: '20%' } },
  { key: 'legs', label: 'Bump her legs', style: { left: '20%', top: '74%', width: '58%', height: '24%' } },
];
const HOT_LINES: Record<HotKey, string[]> = {
  head: ['Hey, no messing the hair! …okay, just this once. 😘', 'Head pats unlocked. You may continue. ✨', 'Mmm, that’s the spot. Don’t stop.'],
  cheek: ['Hehe, that’s a blush, not a target!', 'Pinch me again and I’m charging you in kisses. 💋', 'Soft, right? Now say something nice.'],
  chest: ['Whoa there — buy me a drink first. 🍸', 'My heart’s racing… that counts as a like, right?', 'Bold hands tonight. I respect it. ❤️'],
  waist: ['Tickle fight? You started it! 😆', 'Careful, I’m very wriggly there.', 'Waist is off-limits… mostly.'],
  legs: ['Bump me again and I’ll sit on you. 😏', 'Those legs go on forever, I know.', 'Careful, I’m steady on these heels… mostly.'],
};

/** Local fallback when no AI provider is configured: short, in-character, points at real pages. */
function localReply(text: string): string {
  const t = text.toLowerCase();
  if (/trending|hot|popular|best/.test(t)) return 'Trending today is right on the homepage — ranked by what people actually watch. 🔥';
  if (/new|fresh|drop|latest/.test(t)) return 'Fresh uploads are at the bottom of the homepage — newest posts across every house. ✨';
  if (/desihub|desi ?hub/.test(t)) return 'DesiHub is the first house card on the homepage — tap it for only DesiHub posts. 😉';
  if (/desibabe|desi ?babe/.test(t)) return 'DesiBabe has its own house page too — tap the DesiBabe card on the homepage. 💋';
  if (/gallery|photo|thread|community/.test(t)) return 'Threads is in the top nav — members start conversations and reply to each other there. Come say hi. 💬';
  if (/search|find|look/.test(t)) return 'Use the search bar up top — type a title, model or tag and I’ll point you to it. 🔍';
  if (/hey|hi\b|hello|morning|evening/.test(t)) return 'Hey you 😘 Ask me what to watch tonight — or just tap me for a reaction.';
  return 'I’m running in local mode right now (no AI brain wired yet) — try “trending”, “new drops”, or tap a house card. 💕';
}

export function CompanionChat({ enabled, name, persona, greeting }: CompanionChatProps) {
  const pathname = usePathname() || '/';
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [react, setReact] = useState<{ text: string; key: number } | null>(null);
  const [poked, setPoked] = useState<HotKey | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const art = PERSONAS[persona] || PERSONAS.belle!;

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener('velvet:open-chat', onOpen);
    return () => window.removeEventListener('velvet:open-chat', onOpen);
  }, []);

  useEffect(() => {
    if (open && msgs.length === 0) setMsgs([{ role: 'assistant', content: greeting }]);
  }, [open, msgs.length, greeting]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, busy, open]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 120);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); };
  }, [open]);

  const poke = useCallback((key: HotKey) => {
    const pool = HOT_LINES[key];
    const text = pool[Math.floor(Math.random() * pool.length)]!;
    setReact({ text, key: Date.now() });
    setPoked(key);
    setTimeout(() => setPoked(null), 700);
  }, []);

  const send = useCallback(async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || busy) return;
    setInput('');
    setError(null);
    setReact(null);
    const next: Msg[] = [...msgs, { role: 'user', content }];
    setMsgs(next);
    setBusy(true);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next.filter((m) => m.content).slice(-16).map(({ role, content: c }) => ({ role, content: c })) }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = String(j?.error || '');
        // No AI provider configured yet → answer in character from the local floor so she never feels dead.
        if (/no ai provider/i.test(msg)) {
          setMsgs((prev) => [...prev, { role: 'assistant', content: localReply(content), provider: 'local host' }]);
          return;
        }
        setError(msg || 'The assistant is unavailable right now.'); return;
      }
      setMsgs((prev) => [...prev, { role: 'assistant', content: String(j?.data?.reply || '…'), provider: j?.data?.provider }]);
    } catch {
      setError('Could not reach the assistant. Check your connection.');
    } finally {
      setBusy(false);
    }
  }, [busy, input, msgs]);

  if (!enabled || pathname.startsWith('/admin')) return null;

  const suggestions = ['What should I watch tonight?', 'Show me trending', 'Any new DesiHub drops?'];

  return (
    <>
      {/* ── Floating launcher: the animated girl ─────────────────────────── */}
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Chat with ${name}`}
          className="group fixed bottom-24 right-4 z-[70] flex items-end gap-2 md:bottom-6 md:right-6"
        >
          <span className="mb-3 hidden max-w-[180px] rounded-2xl rounded-br-sm border border-line bg-surface/90 px-3 py-2 text-left text-[0.72rem] font-semibold leading-snug text-foreground shadow-card backdrop-blur-md transition-all duration-300 group-hover:-translate-y-0.5 sm:block">
            <span className="mr-1">👋</span>{name} is online. Ask her anything…
          </span>
          <span className="relative block size-[4.6rem] shrink-0 sm:size-[5.4rem]">
            {/* pulse rings */}
            <span aria-hidden className="chat-ring absolute inset-0 rounded-full border-2 border-primary/70" />
            <span aria-hidden className="chat-ring chat-ring-delay absolute inset-0 rounded-full border border-primary/50" />
            {/* glow */}
            <span aria-hidden className="absolute -inset-1.5 rounded-full bg-[radial-gradient(circle,hsl(345_94%_58%/0.55),transparent_68%)] blur-md transition-opacity group-hover:opacity-100" />
            {/* portrait bubble */}
            <span className="absolute inset-0 overflow-hidden rounded-full border-2 border-primary/80 shadow-glow" style={{ background: 'radial-gradient(circle at 50% 30%, #ff3d7f 0%, #6d0d36 55%, #16060f 100%)' }}>
              <img src="/brand/belle-face.webp" alt="" className="size-full object-cover object-[50%_15%] transition-transform duration-500 group-hover:scale-110" draggable={false} />
              {/* waving hand */}
              <span aria-hidden className="chat-wave absolute bottom-0.5 right-0.5 grid size-6 place-items-center rounded-full bg-primary text-[0.8rem] shadow-glow">👋</span>
            </span>
            <span aria-hidden className="absolute -right-0.5 -top-0.5 grid size-5 place-items-center rounded-full bg-success text-[0.55rem] font-black text-black ring-2 ring-background">ON</span>
          </span>
        </button>
      ) : null}

      {/* ── Chat panel ───────────────────────────────────────────────────── */}
      {open ? (
        <div role="dialog" aria-modal="true" aria-label={`${name} — Velvet companion`} className="fixed inset-x-0 bottom-0 z-[75] flex max-h-[88vh] flex-col overflow-hidden rounded-t-3xl border border-line bg-surface/95 shadow-lifted backdrop-blur-xl sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[min(26.5rem,calc(100vw-2rem))] sm:rounded-3xl animate-fade-up">
          {/* Header */}
          <div className="relative flex items-center gap-3 border-b border-line px-4 py-3">
            <div aria-hidden className="pointer-events-none absolute inset-0 opacity-60" style={{ background: `radial-gradient(120% 160% at 0% 0%, ${art.accent}33, transparent 60%)` }} />
            <span className="relative block size-10 shrink-0 overflow-hidden rounded-full border border-primary/60" style={{ background: 'radial-gradient(circle at 50% 30%, #ff3d7f 0%, #6d0d36 55%, #16060f 100%)' }}>
              <img src="/brand/belle-face.webp" alt="" className="size-full object-cover object-[50%_15%]" />
            </span>
            <div className="relative min-w-0 flex-1">
              <p className="font-display text-base font-extrabold leading-none">{name}</p>
              <p className="mt-0.5 text-[0.68rem] font-semibold text-success">● online · Velvet companion</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" className="relative grid size-8 place-items-center rounded-full text-foreground-muted transition-colors hover:bg-surface-raised hover:text-foreground">
              <X className="size-4" aria-hidden />
            </button>
          </div>

          {/* Character stage with hot zones (art is clipped to the stage) */}
          <div className="relative mx-auto h-44 w-full max-w-[16rem] shrink-0 select-none overflow-hidden sm:h-48">
            <div aria-hidden className="absolute inset-x-6 bottom-0 h-24 rounded-full opacity-70 blur-2xl" style={{ background: `radial-gradient(circle, ${art.accent}55, transparent 70%)` }} />
            <img
              src={art.src}
              alt={name}
              draggable={false}
              className={cn('pointer-events-none absolute bottom-0 left-1/2 h-full w-auto max-w-none -translate-x-1/2 object-contain object-bottom drop-shadow-[0_10px_30px_rgba(0,0,0,0.6)] transition-transform origin-bottom', poked && 'chat-pop')}
            />
            {HOT_ZONES.map((z) => (
              <button
                key={z.key}
                type="button"
                aria-label={z.label}
                title={z.label}
                onClick={() => poke(z.key)}
                className="absolute cursor-pointer rounded-2xl outline-none transition-colors hover:bg-white/10 focus-visible:bg-white/10"
                style={z.style}
              />
            ))}
            {/* reaction bubble */}
            <div className={cn('pointer-events-none absolute right-1 top-1 max-w-[62%] rounded-2xl rounded-br-sm border border-line bg-surface-raised px-3 py-1.5 text-[0.72rem] font-semibold leading-snug shadow-card transition-all duration-300', react ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0')} key={react?.key ?? 'none'}>
              {react?.text ?? ''}
            </div>
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-surface/95 to-transparent" />
          </div>

          {/* Messages */}
          <div ref={listRef} className="no-scrollbar flex-1 space-y-3 overflow-y-auto px-4 pb-3">
            {msgs.map((m, i) => (
              <div key={i} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                <div className={cn('max-w-[85%] rounded-2xl px-3.5 py-2 text-[0.84rem] leading-relaxed', m.role === 'user' ? 'signal-gradient rounded-br-md text-primary-foreground' : 'rounded-bl-md border border-line bg-surface-raised text-foreground')}>
                  {m.content}
                  {m.role === 'assistant' && m.provider ? <span className="mt-1 block text-[0.58rem] font-bold uppercase tracking-[0.1em] text-foreground-subtle">via {m.provider}</span> : null}
                </div>
              </div>
            ))}
            {busy ? (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-line bg-surface-raised px-3.5 py-2 text-[0.8rem] text-foreground-muted">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden /> {name} is typing…
                </div>
              </div>
            ) : null}
            {error ? <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p> : null}
            {msgs.length <= 1 && !busy ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => void send(s)} className="rounded-pill border border-line bg-surface/70 px-3 py-1.5 text-[0.7rem] font-semibold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground">{s}</button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Composer */}
          <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex items-end gap-2 border-t border-line p-3">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
              rows={1}
              maxLength={1200}
              placeholder={`Message ${name}…`}
              className="max-h-28 min-h-[2.6rem] flex-1 resize-none rounded-2xl border border-line bg-surface-sunken px-3.5 py-2.5 text-sm outline-none focus:border-primary/70"
            />
            <button type="submit" disabled={busy || !input.trim()} aria-label="Send message" className="signal-gradient grid size-10 shrink-0 place-items-center rounded-full text-primary-foreground shadow-glow transition-transform hover:scale-105 disabled:opacity-50">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
            </button>
          </form>
          <div className="flex items-center justify-center gap-1.5 pb-2 text-[0.6rem] font-semibold text-foreground-subtle">
            <Sparkles className="size-2.5" aria-hidden /> Powered by your configured AI providers <Heart className="size-2.5 text-primary" aria-hidden />
          </div>
        </div>
      ) : null}
    </>
  );
}
