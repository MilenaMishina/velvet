'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight, AtSign, Check, Eye, EyeOff, Flame, Loader2, Lock, Mail, Sparkles, UserRound, X } from 'lucide-react';

import { KissIcon } from '@/components/KissIcon';
import { AuthScene } from '@/components/layout/HostPeek';
import { cn } from '@/lib/utils';

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/';
  return raw;
}

function suggestHandle(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 18);
}

function passwordScore(pw: string): { score: number; label: string; color: string } {
  let s = 0;
  if (pw.length >= 8) s += 1;
  if (pw.length >= 12) s += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s += 1;
  if (/\d/.test(pw)) s += 1;
  if (/[^A-Za-z0-9]/.test(pw)) s += 1;
  const score = Math.min(4, s);
  const label = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'][score] || 'Weak';
  const color = ['#ef4444', '#ef4444', '#f59e0b', '#38bdf8', '#34d399'][score] || '#ef4444';
  return { score, label, color };
}

function SignupForm({ welcomeKisses }: { welcomeKisses: number }) {
  const router = useRouter();
  const sp = useSearchParams();
  const next = safeNext(sp.get('next'));
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [handleTouched, setHandleTouched] = useState(false);
  const [uname, setUname] = useState<{ checking: boolean; ok: boolean; reason: string }>({ checking: false, ok: true, reason: '' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef(0);

  // Suggested handle follows the display name until the member types their own.
  useEffect(() => {
    if (handleTouched) return;
    setUsername(suggestHandle(name));
  }, [name, handleTouched]);

  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    const clean = username.trim().toLowerCase();
    if (!clean) { setUname({ checking: false, ok: true, reason: '' }); return; }
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) { setUname({ checking: false, ok: false, reason: '3–20 lowercase letters, numbers or underscores.' }); return; }
    setUname({ checking: true, ok: true, reason: '' });
    timer.current = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/profile/username?u=${encodeURIComponent(clean)}`, { cache: 'no-store' });
        const j = await res.json().catch(() => null);
        const d = j?.data;
        if (d?.available) setUname({ checking: false, ok: true, reason: 'Available — your profile will live at /@' + clean });
        else setUname({ checking: false, ok: false, reason: d?.reason || 'That username is already taken.' });
      } catch {
        setUname({ checking: false, ok: true, reason: '' });
      }
    }, 380);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [username]);

  const pw = passwordScore(password);
  const pwColor = pw.color;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = username.trim().toLowerCase();
    if (clean && !uname.ok) { setError(uname.reason || 'Pick another username.'); return; }
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ displayName: name, username: clean || undefined, email, password }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setError(j?.error || 'Could not create the account.'); return; }
      window.dispatchEvent(new Event('velvet:wallet'));
      if (next === '/' && clean) router.push(`/@${clean}`);
      else router.push(next);
      router.refresh();
    } catch { setError('Could not reach the server. Try again.'); } finally { setBusy(false); }
  };

  return (
    <AuthScene host="girl1" line="New here? Let’s make it official.">
      <div className="auth-card">
        <div className="flex items-center gap-3.5">
          <span className="signal-gradient grid size-12 shrink-0 place-items-center rounded-2xl shadow-glow"><Flame className="size-5 text-primary-foreground" aria-hidden /></span>
          <div>
            <p className="text-[0.6rem] font-extrabold uppercase tracking-[0.2em] text-foreground-subtle">Velvet membership</p>
            <h1 className="font-display text-[2rem] font-extrabold leading-[1] tracking-[-0.04em]">Join Velvet</h1>
          </div>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-foreground-muted">Twenty seconds to a free account, a public profile and your own @username. Like posts, join Threads, duel in the Arena and unlock sets with Kisses.</p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {welcomeKisses > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-pill border border-primary/30 bg-primary/10 px-2.5 py-1 text-[0.64rem] font-bold text-foreground-muted">
              <KissIcon className="size-3.5" /> {welcomeKisses} Kisses welcome bonus
            </span>
          ) : null}
          <span className="rounded-pill border border-line px-2.5 py-1 text-[0.64rem] font-bold text-foreground-subtle">Public profile</span>
          <span className="rounded-pill border border-line px-2.5 py-1 text-[0.64rem] font-bold text-foreground-subtle">Badges &amp; levels</span>
        </div>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="field-label">Display name</span>
              <span className="relative block">
                <UserRound className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-foreground-subtle" aria-hidden />
                <input value={name} onChange={(e) => setName(e.target.value)} className="field-input !pl-10" placeholder="Your name" autoComplete="nickname" maxLength={40} />
              </span>
            </label>
            <label className="block">
              <span className="field-label">Username</span>
              <span className="relative block">
                <AtSign className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-subtle" aria-hidden />
                <input
                  value={username}
                  onChange={(e) => { setHandleTouched(true); setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20)); }}
                  className={cn('field-input !pl-9 !pr-9', username && !uname.checking && (uname.ok ? '!border-success/60' : '!border-danger/60'))}
                  placeholder="yourhandle"
                  autoComplete="username"
                  spellCheck={false}
                  maxLength={20}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
                  {uname.checking ? <Loader2 className="size-4 animate-spin text-foreground-subtle" aria-hidden />
                    : username && uname.ok && uname.reason ? <Check className="size-4 text-success" aria-hidden />
                      : username && !uname.ok ? <X className="size-4 text-danger" aria-hidden /> : null}
                </span>
              </span>
            </label>
          </div>
          <p className={cn('-mt-2 text-[0.66rem] font-semibold', !username ? 'text-foreground-subtle' : uname.checking ? 'text-foreground-subtle' : uname.ok ? 'text-success' : 'text-danger')}>
            {!username ? 'Pick a handle — people can find you at /@yourhandle.' : uname.checking ? 'Checking availability…' : uname.reason || '3–20 letters, numbers or underscores.'}
          </p>

          <label className="block">
            <span className="field-label">Email address</span>
            <span className="relative block">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-foreground-subtle" aria-hidden />
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="field-input !pl-10" placeholder="you@example.com" autoComplete="email" inputMode="email" spellCheck={false} />
            </span>
          </label>

          <label className="block">
            <span className="field-label">Password <span className="font-semibold normal-case tracking-normal text-foreground-subtle">· 8+ characters</span></span>
            <span className="relative block">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-foreground-subtle" aria-hidden />
              <input type={showPassword ? 'text' : 'password'} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="field-input !pl-10 !pr-11" placeholder="••••••••" autoComplete="new-password" />
              <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-control text-foreground-subtle transition-colors hover:text-foreground">
                {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </span>
            {password.length > 0 ? (
              <span className="mt-2 flex items-center gap-2">
                <span className="flex flex-1 gap-1" aria-hidden>
                  {[1, 2, 3, 4].map((i) => (
                    <span key={i} className="h-1 flex-1 rounded-full transition-colors" style={{ background: i <= pw.score ? pwColor : 'hsl(var(--line))' }} />
                  ))}
                </span>
                <span className="w-16 text-right text-[0.64rem] font-extrabold" style={{ color: pwColor }}>{pw.label}</span>
              </span>
            ) : null}
          </label>

          {error ? (
            <p role="alert" className="flex items-start gap-2 rounded-control border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> <span>{error}</span>
            </p>
          ) : null}

          <button disabled={busy || (Boolean(username) && !uname.ok) || uname.checking} className="signal-gradient group inline-flex w-full items-center justify-center gap-2 rounded-pill py-3 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-60">
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
            {busy ? 'Creating your profile…' : 'Create my profile'}
            {!busy ? <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden /> : null}
          </button>
          <p className="text-center text-[0.66rem] leading-relaxed text-foreground-subtle">
            Adults only (18+). By joining you agree to the house rules — no minors, no leaks, no harassment.
          </p>
        </form>

        <p className="mt-5 text-center text-sm text-foreground-muted">Already a member? <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-primary hover:underline">Sign in</Link></p>
      </div>
    </AuthScene>
  );
}

export function SignupClient({ welcomeKisses }: { welcomeKisses: number }) {
  return <Suspense fallback={null}><SignupForm welcomeKisses={welcomeKisses} /></Suspense>;
}
