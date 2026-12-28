'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight, Eye, EyeOff, Flame, Loader2, Lock, Mail, ShieldCheck, Sparkles } from 'lucide-react';

import { AuthScene } from '@/components/layout/HostPeek';

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/';
  return raw;
}

function LoginForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const next = safeNext(sp.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setError(j?.error || 'Sign in failed. Try again.'); return; }
      window.dispatchEvent(new Event('velvet:wallet'));
      router.push(next);
      router.refresh();
    } catch { setError('Could not reach the server. Try again.'); } finally { setBusy(false); }
  };

  return (
    <AuthScene host="kitty" line="Welcome back. I kept your seat warm.">
      <div className="auth-card">
        <div className="flex items-center gap-3.5">
          <span className="signal-gradient grid size-12 shrink-0 place-items-center rounded-2xl shadow-glow"><Flame className="size-5 text-primary-foreground" aria-hidden /></span>
          <div>
            <p className="text-[0.6rem] font-extrabold uppercase tracking-[0.2em] text-foreground-subtle">Velvet membership</p>
            <h1 className="font-display text-[2rem] font-extrabold leading-[1] tracking-[-0.04em]">Welcome back</h1>
          </div>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-foreground-muted">Sign in to like posts, keep your list in sync, climb the Arena and spend your Velvet Kisses.</p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-primary/30 bg-primary/10 px-2.5 py-1 text-[0.64rem] font-bold text-foreground-muted"><ShieldCheck className="size-3.5 text-primary" aria-hidden /> Private session</span>
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-line px-2.5 py-1 text-[0.64rem] font-bold text-foreground-subtle"><Sparkles className="size-3.5 text-brass" aria-hidden /> Public profile at /@you</span>
        </div>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block">
            <span className="field-label">Email address</span>
            <span className="relative block">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-foreground-subtle" aria-hidden />
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="field-input !pl-10" placeholder="you@example.com" autoComplete="email" inputMode="email" spellCheck={false} />
            </span>
          </label>
          <label className="block">
            <span className="field-label">Password</span>
            <span className="relative block">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-foreground-subtle" aria-hidden />
              <input type={showPassword ? 'text' : 'password'} required value={password} onChange={(e) => setPassword(e.target.value)} className="field-input !pl-10 !pr-11" placeholder="••••••••" autoComplete="current-password" />
              <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-control text-foreground-subtle transition-colors hover:text-foreground">
                {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </span>
          </label>

          {error ? (
            <p role="alert" className="flex items-start gap-2 rounded-control border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> <span>{error}</span>
            </p>
          ) : null}

          <button disabled={busy} className="signal-gradient group inline-flex w-full items-center justify-center gap-2 rounded-pill py-3 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-60">
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Flame className="size-4" aria-hidden />}
            {busy ? 'Signing in…' : 'Sign in'}
            {!busy ? <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden /> : null}
          </button>
        </form>

        <div className="mt-6 flex items-center gap-3 text-[0.62rem] font-extrabold uppercase tracking-[0.14em] text-foreground-subtle">
          <span className="h-px flex-1 bg-line" aria-hidden /> New to Velvet? <span className="h-px flex-1 bg-line" aria-hidden />
        </div>
        <Link href={`/signup?next=${encodeURIComponent(next)}`} className="mt-4 flex w-full items-center justify-center gap-2 rounded-pill border border-line-strong bg-surface-raised/50 py-3 text-sm font-bold text-foreground transition-colors hover:border-primary/60 hover:text-primary">
          <Sparkles className="size-4 text-primary" aria-hidden /> Create a free account
        </Link>
      </div>
    </AuthScene>
  );
}

export default function LoginPage() { return <Suspense fallback={null}><LoginForm /></Suspense>; }
