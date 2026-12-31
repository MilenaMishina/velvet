'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Heart, Loader2, Send, Sparkles, X } from 'lucide-react';

import { cn } from '@/lib/utils';

type Role = 'user' | 'assistant';
interface Msg { role: Role; content: string; provider?: string }

interface CompanionChatProps {
  enabled: boolean;
  name: string;
  greeting: string;
}

/** Local fallback when no AI provider is configured: short, in-character, points at real pages. */
function localReply(text: string): string {
  const t = text.toLowerCase();
  if (/trending|hot|popular|best/.test(t)) return 'Trending today is right on the homepage — ranked by what people actually watch. 🔥';
  if (/new|fresh|drop|latest/.test(t)) return 'Fresh uploads are at the bottom of the homepage — newest posts across every house. ✨';
  if (/videocelebs|video ?celebs|celeb/.test(t)) return 'VideoCelebs is the first house card on the homepage — film and TV scenes, actress by actress. 🎬';
  if (/enf|cmnf/.test(t)) return 'ENF CMNF has its own house card on the homepage — tap it for only those clips. 😉';
  if (/gallery|photo|thread|community/.test(t)) return 'Threads is in the top nav — members start conversations and reply to each other there. Come say hi. 💬';
  if (/search|find|look/.test(t)) return 'Use the search bar up top — type a title, model or tag and I’ll point you to it. 🔍';
  if (/hey|hi\b|hello|morning|evening/.test(t)) return 'Hey you 😘 Ask me what to watch tonight — or just say hi.';
  return 'I’m running in local mode right now (no AI brain wired yet) — try “trending”, “new drops”, or tap a house card. 💕';
}

/**
 * Floating Velvet companion. The avatar is the Velvet brand face (the same
 * logo girl used in the navbar) — the old persona art has been removed.
 */
export function CompanionChat({ enabled, name, greeting }: CompanionChatProps) {
  const pathname = usePathname() || '/';
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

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

  const send = useCallback(async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || busy) return;
    setInput('');
    setError(null);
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

  const suggestions = ['What should I watch tonight?', 'Show me trending', 'Any new VideoCelebs clips?'];

  return (
    <>
      {/* ── Floating launcher: the Velvet brand face ─────────────────────── */}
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
            <div aria-hidden className="pointer-events-none absolute inset-0 opacity-60" style={{ background: 'radial-gradient(120% 160% at 0% 0%, #FF3D7F33, transparent 60%)' }} />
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
