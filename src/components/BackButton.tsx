'use client';

import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

/** History-aware Back button: returns to the previous page (and its scroll position) when possible. */
export function BackButton({ fallbackHref = '/', label = 'Back', className }: { fallbackHref?: string; label?: string; className?: string }) {
  const router = useRouter();
  const go = () => {
    let inApp = false;
    try { inApp = sessionStorage.getItem('velvet:in-app-nav') === '1'; } catch { /* storage blocked */ }
    let sameOriginRef = false;
    try { sameOriginRef = Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin; } catch { /* ignore */ }
    if (window.history.length > 1 && (inApp || sameOriginRef)) {
      router.back();
      return;
    }
    router.push(fallbackHref);
  };
  return (
    <button
      type="button"
      onClick={go}
      className={className || 'inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3.5 py-2 text-xs font-bold text-foreground-muted backdrop-blur-sm transition-colors hover:border-primary/60 hover:text-foreground'}
    >
      <ArrowLeft className="size-3.5" aria-hidden /> {label}
    </button>
  );
}
