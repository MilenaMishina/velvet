'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, Eye, EyeOff, Flame, Loader2 } from 'lucide-react';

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
      <div className="auth-card panel relative w-full max-w-[27.5rem] rounded-card p-6 shadow-lifted sm:p-8">
        <div aria-hidden className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent" />
        <div className="flex items-center gap-3">
          <span className="signal-gradient grid size-11 shrink-0 place-items-center rounded-control shadow-glow"><Flame className="size-5 text-primary-foreground" aria-hidden /></span>
          <div>
            <p className="text-[0.62rem] font-extrabold uppercase tracking-[0.18em] text-foreground-subtle">Velvet membership</p>
            <h1 className="font-display text-[2rem] font-extrabold leading-[1] tracking-[-0.04em]">Welcome back</h1>
          </div>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-foreground-muted">Sign in to like posts, keep your list in sync and spend your Velvet Kisses.</p>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block">
            <span className="text-xs font-bold text-foreground-muted">Email</span>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5 w-full rounded-control border border-line bg-surface-sunken px-3.5 py-2.5 text-sm outline-none transition-colors placeholder:text-foreground-subtle focus:border-primary/70 focus:ring-2 focus:ring-primary/20" placeholder="you@example.com" autoComplete="email" inputMode="email" spellCheck={false} />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-foreground-muted">Password</span>
            <span className="relative mt-1.5 block">
              <input type={showPassword ? 'text' : 'password'} required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-control border border-line bg-surface-sunken px-3.5 py-2.5 pr-11 text-sm outline-none transition-colors placeholder:text-foreground-subtle focus:border-primary/70 focus:ring-2 focus:ring-primary/20" placeholder="••••••••" autoComplete="current-password" />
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

          <button disabled={busy} className="signal-gradient inline-flex w-full items-center justify-center gap-2 rounded-control py-3 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-60">
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Flame className="size-4" aria-hidden />}
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="mt-5 text-center text-sm text-foreground-muted">New here? <Link href={`/signup?next=${encodeURIComponent(next)}`} className="font-semibold text-primary hover:underline">Create an account</Link></p>
      </div>
    </AuthScene>
  );
}

export default function LoginPage() { return <Suspense fallback={null}><LoginForm /></Suspense>; }
