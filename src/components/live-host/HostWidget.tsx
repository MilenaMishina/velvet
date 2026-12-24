'use client';

/**
 * CompanionChat — Velvet's floating AI companion, now powered by the live 3D host.
 *
 * Closed state: a circular live stage (3D model) that breathes, blinks and looks at you.
 * Open state: a chat panel whose stage IS the 3D model — she listens (nod/tilt), thinks,
 * and speaks every reply with lip-sync + hand gestures (browser voice when unmuted,
 * synthetic syllable mouth when muted). Click points on her body for canned reactions.
 *
 * The text brain is unchanged: POST /api/chat → chatWithFallback (admin-configured providers).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Heart, Loader2, Send, Sparkles, Volume2, VolumeX, X } from 'lucide-react';

import { LiveHost } from './LiveHost';
import { getActiveHost, getFullHost, setDockPrimary } from './registry';
import { cn } from '@/lib/utils';

type Role = 'user' | 'assistant';
interface Msg { role: Role; content: string; provider?: string }

interface CompanionChatProps {
  enabled: boolean;
  name: string;
  persona: string;
  greeting: string;
}

/** Local fallback when no AI provider is configured: short, in-character, points at real pages. */
function localReply(text: string): string {
  const t = text.toLowerCase();
  if (/trending|hot|popular|best/.test(t)) return 'Trending today is right on the homepage — ranked by what people actually watch. 🔥';
  if (/new|fresh|drop|latest/.test(t)) return 'Fresh uploads are at the bottom of the homepage — newest posts across every house. ✨';
  if (/desihub|desi ?hub/.test(t)) return 'DesiHub is the first house card on the homepage — tap it for only DesiHub posts. 😉';
  if (/desibabe|desi ?babe/.test(t)) return 'DesiBabe has its own house page too — tap the DesiBabe card on the homepage. 💋';
  if (/gallery|photo/.test(t)) return 'The Gallery is in the top nav — hand-picked photo sets, all yours to browse. 📸';
  if (/search|find|look/.test(t)) return 'Use the search bar up top — type a title, model or tag and I’ll point you to it. 🔍';
  if (/hey|hi\b|hello|morning|evening/.test(t)) return 'Hey you 😘 Ask me what to watch tonight — or just play with the 3D me.';
  return 'I’m running in local mode right now (no AI brain wired yet) — try “trending”, “new drops”, or tap a house card. 💕';
}

const MOOD_BY_TEXT = (text: string): 'greeting' | 'flirt' | 'shy' | 'happy' | 'surprised' | 'goodbye' => {
  const t = text.toLowerCase();
  if (/bye|goodnight|see you|ttyl/.test(t)) return 'goodbye';
  if (/hey|hi\b|hello|welcome|morning|evening/.test(t) && t.length < 80) return 'greeting';
  if (/blush|shy|embarrass|kiss|love|miss you|beautiful|gorgeous|sexy|hot\b|cute/.test(t)) return 'flirt';
  if (/wow|whoa|really\?|no way|what\?|omg/.test(t)) return 'surprised';
  if (/haha|lol|😘|😏|💋|😉|fun|dance|party/.test(t)) return 'happy';
  return 'happy';
};

export function CompanionChat({ enabled, name, persona, greeting }: CompanionChatProps) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [react, setReact] = useState<{ text: string; key: number } | null>(null);
  const [muted, setMuted] = useState(false);
  const [deferredHost, setDeferredHost] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const reactTimer = useRef<number | null>(null);
  const dockStageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // Non-home pages: stream the small 3D host into the floating launcher only once the
    // page is idle, so the widget never competes with the page's own first paint.
    let t: number | null = null;
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) t = w.requestIdleCallback(() => setDeferredHost(true), { timeout: 2500 });
    else t = window.setTimeout(() => setDeferredHost(true), 1400);
    return () => { if (t != null) { w.cancelIdleCallback?.(t); window.clearTimeout(t); } };
  }, []);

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
    const t = setTimeout(() => inputRef.current?.focus(), 160);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); };
  }, [open]);

  // When the panel opens, pause the hero stage (if any) so only the panel's host renders
  // and hand the conversation to the panel's dock host.
  useEffect(() => {
    setDockPrimary(open);
    const hero = getFullHost();
    if (hero) hero.setPaused(open);
    return () => { setDockPrimary(false); if (hero) hero.setPaused(false); };
  }, [open]);

  // Keep the hero paused if the panel unmounts while open (e.g. route change).
  useEffect(() => () => setDockPrimary(false), []);

  const showReact = useCallback((text: string) => {
    setReact({ text, key: Date.now() });
    if (reactTimer.current) window.clearTimeout(reactTimer.current);
    reactTimer.current = window.setTimeout(() => setReact(null), 3800);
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
    // The model listens while the request is in flight.
    const host = getActiveHost();
    host?.react('listening');
    try {
      const res = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next.filter((m) => m.content).slice(-16).map(({ role, content: c }) => ({ role, content: c })) }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        // No AI provider configured yet → she still answers in character from a local floor
        // so the 3D host never feels dead; the admin error stays visible as a small note.
        const msg = String(j?.error || '');
        if (/no ai provider/i.test(msg)) {
          const reply = localReply(content);
          setMsgs((prev) => [...prev, { role: 'assistant', content: reply, provider: 'local host' }]);
          host?.react(MOOD_BY_TEXT(reply));
          void host?.say(reply, { muted });
          return;
        }
        setError(msg || 'The assistant is unavailable right now.'); host?.react('shy'); return;
      }
      const reply = String(j?.data?.reply || '…');
      setMsgs((prev) => [...prev, { role: 'assistant', content: reply, provider: j?.data?.provider }]);
      // She performs the reply: face + gestures + lipsync.
      host?.react(MOOD_BY_TEXT(reply));
      void host?.say(reply, { muted });
    } catch {
      setError('Could not reach the assistant. Check your connection.');
      host?.react('shy');
    } finally {
      setBusy(false);
    }
  }, [busy, input, msgs, muted]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      getActiveHost()?.setVoiceEnabled(!next);
      return next;
    });
  }, []);

  const onDockReaction = useCallback((_zone: string, text: string) => {
    showReact(text);
  }, [showReact]);

  if (!enabled) return null;

  const suggestions = ['What should I watch tonight?', 'Show me trending', 'Any new DesiHub drops?'];

  return (
    <>
      {/* ── Floating launcher ─────────────────────────────────────────────── */}
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Chat with ${name}`}
          className="group fixed bottom-24 right-4 z-[70] flex items-end gap-2 md:bottom-6 md:right-6"
        >
          <span className="mb-3 hidden max-w-[190px] rounded-2xl rounded-br-sm border border-line bg-surface/90 px-3 py-2 text-left text-[0.72rem] font-semibold leading-snug text-foreground shadow-card backdrop-blur-md transition-all duration-300 group-hover:-translate-y-0.5 sm:block">
            <span className="mr-1">👋</span>{name} is live in 3D. Come play…
          </span>
          <span className="relative block size-[5rem] shrink-0 sm:size-[6rem]">
            {/* pulse rings */}
            <span aria-hidden className="chat-ring absolute inset-0 rounded-full border-2 border-primary/70" />
            <span aria-hidden className="chat-ring chat-ring-delay absolute inset-0 rounded-full border border-primary/50" />
            <span aria-hidden className="absolute -inset-1.5 rounded-full bg-[radial-gradient(circle,hsl(345_94%_58%/0.6),transparent_68%)] blur-md" />
            {/* live 3D bubble */}
            <span className="absolute inset-0 overflow-hidden rounded-full border-2 border-primary/80 shadow-glow" style={{ background: 'radial-gradient(circle at 50% 28%, #5a1436 0%, #2a0a20 55%, #12050d 100%)' }}>
              {deferredHost ? (
                <span className="pointer-events-none block size-full">
                  <LiveHost variant="dock" dense className="[&_.live-host-canvas]:cursor-pointer" onReaction={onDockReaction} />
                </span>
              ) : (
                <span className="flex size-full items-center justify-center">
                  <Loader2 className="size-5 animate-spin text-primary/80" aria-hidden />
                </span>
              )}
              <span aria-hidden className="chat-wave absolute bottom-0.5 right-0.5 grid size-6 place-items-center rounded-full bg-primary text-[0.8rem] shadow-glow">👋</span>
            </span>
            <span aria-hidden className="absolute -right-0.5 -top-0.5 grid size-5 place-items-center rounded-full bg-success text-[0.55rem] font-black text-black ring-2 ring-background">ON</span>
          </span>
        </button>
      ) : null}

      {/* ── Chat panel ────────────────────────────────────────────────────── */}
      {open ? (
        <div role="dialog" aria-modal="true" aria-label={`${name} — Velvet companion`} className="fixed inset-x-0 bottom-0 z-[75] flex max-h-[92vh] flex-col overflow-hidden rounded-t-3xl border border-line bg-surface/95 shadow-lifted backdrop-blur-xl sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[min(27rem,calc(100vw-2rem))] sm:rounded-3xl animate-fade-up">
          {/* Header */}
          <div className="relative z-10 flex items-center gap-3 border-b border-line px-4 py-3">
            <div aria-hidden className="pointer-events-none absolute inset-0 opacity-60" style={{ background: 'radial-gradient(120% 160% at 0% 0%, #ff3d7f33, transparent 60%)' }} />
            <span className="relative grid size-9 place-items-center rounded-full border border-primary/60 bg-primary/15">
              <span className="relative flex size-2.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-70" />
                <span className="relative inline-flex size-2.5 rounded-full bg-primary" />
              </span>
            </span>
            <div className="relative min-w-0 flex-1">
              <p className="font-display text-base font-extrabold leading-none">{name}</p>
              <p className="mt-0.5 text-[0.68rem] font-semibold text-success">● live 3D host · AI companion</p>
            </div>
            <button type="button" onClick={toggleMute} aria-label={muted ? 'Unmute her voice' : 'Mute her voice'} title={muted ? 'Unmute voice' : 'Mute voice'} className="relative grid size-8 place-items-center rounded-full text-foreground-muted transition-colors hover:bg-surface-raised hover:text-primary">
              {muted ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
            </button>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" className="relative grid size-8 place-items-center rounded-full text-foreground-muted transition-colors hover:bg-surface-raised hover:text-foreground">
              <X className="size-4" aria-hidden />
            </button>
          </div>

          {/* Live 3D stage (clipped to the panel header) */}
          <div ref={dockStageRef} className="relative h-[13.5rem] w-full shrink-0 overflow-hidden border-b border-line bg-[radial-gradient(90%_120%_at_50%_0%,#3a0f2a_0%,#1b0916_55%,#0d0509_100%)] sm:h-[15rem]">
            <LiveHost variant="dock" dense onReaction={onDockReaction} />
            {/* reaction bubble */}
            <div className={cn('pointer-events-none absolute left-3 top-3 z-20 max-w-[60%] rounded-2xl rounded-bl-sm border border-line bg-surface-raised/95 px-3 py-1.5 text-[0.74rem] font-semibold leading-snug shadow-card transition-all duration-300', react ? 'translate-y-0 opacity-100' : '-translate-y-1 opacity-0')} key={react?.key ?? 'none'}>
              {react?.text ?? ''}
            </div>
            <span className="pointer-events-none absolute bottom-2 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-pill border border-line bg-black/45 px-2.5 py-1 text-[0.6rem] font-bold text-white/75 backdrop-blur-sm">
              click her · hold &amp; drag to bend her · {name} follows your cursor
            </span>
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-surface/90 to-transparent" />
          </div>

          {/* Messages */}
          <div ref={listRef} className="no-scrollbar flex-1 space-y-3 overflow-y-auto px-4 py-3">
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
                  <Loader2 className="size-3.5 animate-spin" aria-hidden /> {name} is thinking…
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
            <Sparkles className="size-2.5" aria-hidden /> Live 3D host + your configured AI providers <Heart className="size-2.5 text-primary" aria-hidden />
          </div>
        </div>
      ) : null}
    </>
  );
}
