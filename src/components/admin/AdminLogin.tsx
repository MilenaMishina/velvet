'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Eye, EyeOff, KeyRound, Loader2, ShieldCheck } from 'lucide-react';

import { AuthScene } from '@/components/layout/HostPeek';

export function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      if (!res.ok) { const j = await res.json().catch(() => ({})); setError(j?.error || 'Invalid password'); return; }
      router.refresh();
    } catch { setError('Could not reach the server.'); } finally { setBusy(false); }
  };

  return (
    <AuthScene host="girl_5" line="Operators only, sweetheart.">
      <div className="auth-card panel relative w-full max-w-[25rem] rounded-card p-6 shadow-lifted sm:p-8">
        <div aria-hidden className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent" />
        <div className="flex items-center gap-3">
          <span className="signal-gradient grid size-11 shrink-0 place-items-center rounded-control shadow-glow"><ShieldCheck className="size-5 text-primary-foreground" aria-hidden /></span>
          <div>
            <p className="text-[0.62rem] font-extrabold uppercase tracking-[0.18em] text-foreground-subtle">Operator console</p>
            <h1 className="font-display text-[2rem] font-extrabold leading-[1] tracking-[-0.04em]">Velvet Admin</h1>
          </div>
        </div>
        <p className="mt-3 text-sm text-foreground-muted">Enter the admin password to manage posts, users, Kisses, the live feed and settings.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block">
            <span className="text-xs font-bold text-foreground-muted">Admin password</span>
            <span className="relative mt-1.5 flex items-center rounded-control border border-line bg-surface-sunken focus-within:border-primary/70 focus-within:ring-2 focus-within:ring-primary/20">
              <KeyRound className="ml-3.5 size-4 shrink-0 text-foreground-subtle" aria-hidden />
              <input type={showPassword ? 'text' : 'password'} autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-transparent px-3 py-2.5 pr-10 text-sm outline-none" placeholder="••••••••" autoComplete="current-password" />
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
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ShieldCheck className="size-4" aria-hidden />}
            {busy ? 'Signing in…' : 'Enter console'}
          </button>
        </form>
      </div>
    </AuthScene>
  );
}
