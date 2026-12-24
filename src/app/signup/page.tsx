'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Flame } from 'lucide-react';

function SignupForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const next = sp.get('next') || '/';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ displayName: name, email, password }) });
      const j = await res.json();
      if (!res.ok) { setError(j?.error || 'Could not create the account.'); return; }
      router.push(next.startsWith('/') ? next : '/');
      router.refresh();
    } catch { setError('Could not reach the server. Try again.'); } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-14">
      <div className="panel rounded-card p-7">
        <span className="signal-gradient grid size-11 place-items-center rounded-control shadow-glow"><Flame className="size-5 text-primary-foreground" aria-hidden /></span>
        <h1 className="mt-4 font-display text-3xl font-extrabold tracking-[-0.03em]">Join Velvet</h1>
        <p className="mt-1 text-sm text-foreground-muted">Free account — like posts, follow what’s trending.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Display name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5 w-full rounded-control border border-line bg-surface-sunken px-3.5 py-2.5 text-sm outline-none focus:border-primary/70" placeholder="Your name" autoComplete="nickname" />
          </label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Email</span>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5 w-full rounded-control border border-line bg-surface-sunken px-3.5 py-2.5 text-sm outline-none focus:border-primary/70" placeholder="you@example.com" autoComplete="email" />
          </label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Password (8+ characters)</span>
            <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5 w-full rounded-control border border-line bg-surface-sunken px-3.5 py-2.5 text-sm outline-none focus:border-primary/70" placeholder="••••••••" autoComplete="new-password" />
          </label>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <button disabled={busy} className="signal-gradient w-full rounded-control py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow disabled:opacity-60">{busy ? 'Creating account…' : 'Create account'}</button>
        </form>
        <p className="mt-5 text-center text-sm text-foreground-muted">Already a member? <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-primary hover:underline">Sign in</Link></p>
      </div>
    </div>
  );
}

export default function SignupPage() { return <Suspense fallback={null}><SignupForm /></Suspense>; }
