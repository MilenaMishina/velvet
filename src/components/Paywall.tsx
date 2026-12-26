'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, LockKeyhole, Sparkles } from 'lucide-react';

import { KissIcon } from '@/components/KissIcon';
import { cn } from '@/lib/utils';

interface PaywallProps {
  postId: string;
  price: number;
  balance: number;
  signedIn: boolean;
  thumbnailUrl: string | null;
  title: string;
  kind: string;
}

/**
 * Locked-post paywall. Shows a blurred teaser of the cover and the Kisses price.
 * A successful unlock charges once on the server, then the page refreshes into
 * the real player / gallery.
 */
export function Paywall({ postId, price, balance, signedIn, thumbnailUrl, title, kind }: PaywallProps) {
  const router = useRouter();
  const [currentBalance, setCurrentBalance] = useState(balance);
  const [busy, setBusy] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enough = currentBalance >= price;
  const next = `/watch/${postId}`;

  const unlock = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (typeof j?.balance === 'number') setCurrentBalance(j.balance);
        setError(j?.error || 'Could not unlock this post. Try again.');
        return;
      }
      if (typeof j?.data?.balance === 'number') setCurrentBalance(j.data.balance);
      setUnlocking(true);
      window.dispatchEvent(new Event('velvet:wallet'));
      router.refresh();
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-card border border-primary/25 bg-black shadow-lifted">
        <div className="relative aspect-video w-full overflow-hidden sm:aspect-[16/10]">
          {thumbnailUrl ? (
            <img src={thumbnailUrl} alt="" aria-hidden className="absolute inset-0 size-full scale-110 object-cover opacity-55 blur-2xl" />
          ) : (
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,hsl(345_94%_48%/0.45),hsl(270_80%_14%/0.9)_65%,#05030a)]" />
          )}
          <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/25 via-black/55 to-black/85" />

          <div className="relative z-10 flex h-full flex-col items-center justify-center px-5 py-8 text-center sm:px-10">
            <span className="relative grid size-20 place-items-center rounded-full border border-primary/45 bg-black/45 shadow-glow backdrop-blur-md sm:size-24">
              <KissIcon className="size-11 sm:size-14" />
              <span aria-hidden className="absolute -inset-2 rounded-full border border-primary/20" />
            </span>

            <p className="mt-5 inline-flex items-center gap-1.5 rounded-pill border border-white/15 bg-black/50 px-3 py-1 text-[0.64rem] font-extrabold uppercase tracking-[0.16em] text-white/85 backdrop-blur-sm">
              <LockKeyhole className="size-3" aria-hidden /> Locked {kind === 'gallery' ? 'set' : 'video'}
            </p>
            <h2 className="mt-3 max-w-lg font-display text-2xl font-extrabold leading-[1.05] tracking-[-0.03em] text-white sm:text-[2rem]">
              Unlock “{title.length > 70 ? `${title.slice(0, 70)}…` : title}”
            </h2>
            <p className="mt-2 max-w-md text-sm text-white/75">
              Spend <span className="font-extrabold text-white">{price} {price === 1 ? 'Kiss' : 'Kisses'}</span> once — it stays unlocked on your account for good.
            </p>

            <div className="mt-6 flex w-full max-w-sm flex-col items-stretch gap-2.5">
              {!signedIn ? (
                <>
                  <Link href={`/login?next=${encodeURIComponent(next)}`} className="signal-gradient inline-flex items-center justify-center gap-2 rounded-pill px-6 py-3 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
                    Sign in to unlock
                  </Link>
                  <Link href={`/signup?next=${encodeURIComponent(next)}`} className="inline-flex items-center justify-center rounded-pill border border-white/20 bg-white/5 px-6 py-2.5 text-xs font-bold text-white/85 backdrop-blur-sm transition-colors hover:border-primary/60 hover:text-white">
                    Create a free account — new members get Velvet Kisses
                  </Link>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void unlock()}
                    disabled={busy || !enough || unlocking}
                    className={cn(
                      'signal-gradient inline-flex items-center justify-center gap-2 rounded-pill px-6 py-3 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform',
                      busy || unlocking || !enough ? 'opacity-70' : 'hover:-translate-y-0.5',
                    )}
                  >
                    {busy || unlocking ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <KissIcon className="size-4" />}
                    {busy ? 'Unlocking…' : unlocking ? 'Opening…' : `Unlock for ${price} ${price === 1 ? 'Kiss' : 'Kisses'}`}
                  </button>
                  <p className="text-xs font-semibold text-white/70">
                    Your balance: <span className="inline-flex translate-y-[2px] items-center gap-1 text-white"><KissIcon className="size-3.5" />{currentBalance} Kisses</span>
                    {!enough ? <span className="block text-warning">You need {price - currentBalance} more Kisses.</span> : null}
                  </p>
                  {!enough ? (
                    <Link href="/wallet" className="inline-flex items-center justify-center gap-1.5 rounded-pill border border-white/20 bg-white/5 px-5 py-2 text-xs font-bold text-white/90 transition-colors hover:border-primary/60">
                      <Sparkles className="size-3.5" aria-hidden /> Open your wallet
                    </Link>
                  ) : null}
                </>
              )}
              {error ? <p className="rounded-control border border-danger/40 bg-danger/15 px-3 py-2 text-xs font-semibold text-white">{error}</p> : null}
            </div>
          </div>
        </div>
      </div>
      <p className="px-1 text-xs text-foreground-subtle">
        Velvet Kisses are the in-app currency. Unlocks are permanent for your account.{' '}
        <Link href="/wallet" className="font-semibold text-primary hover:underline">How Kisses work</Link>
      </p>
    </div>
  );
}
