'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound, ShieldCheck } from 'lucide-react';

import { AuthScene } from '@/components/layout/HostPeek';

export function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState('');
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
      <div className="panel relative w-full max-w-[25rem] rounded-card p-7 shadow-lifted sm:p-8">
        <span className="signal-gradient grid size-11 place-items-center rounded-control shadow-glow"><ShieldCheck className="size-5 text-primary-foreground" aria-hidden /></span>
        <h1 className="mt-4 font-display text-[2.1rem] font-extrabold leading-[1] tracking-[-0.04em]">Velvet Admin</h1>
        <p className="mt-1.5 text-sm text-foreground-muted">Operator console — enter the admin password to continue.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block">
            <span className="text-xs font-bold text-foreground-muted">Admin password</span>
            <div className="mt-1.5 flex items-center gap-2 rounded-control border border-line bg-surface-sunken px-3.5 focus-within:border-primary/70">
              <KeyRound className="size-4 text-foreground-subtle" aria-hidden />
              <input type="password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-transparent py-2.5 text-sm outline-none" placeholder="••••••••" />
            </div>
          </label>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <button disabled={busy} className="signal-gradient w-full rounded-control py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow disabled:opacity-60">{busy ? 'Signing in…' : 'Enter console'}</button>
        </form>
      </div>
    </AuthScene>
  );
}
