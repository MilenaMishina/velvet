'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Heart, LayoutGrid, LogIn, LogOut, MessagesSquare, Radio, Search, ShieldCheck, Shuffle, Swords, TrendingUp } from 'lucide-react';

import { KissIcon } from '@/components/KissIcon';
import { ThemeSwitcher } from '@/components/layout/ThemeSwitcher';
import { BrandLogo } from '@/components/layout/BrandLogo';
import { cn } from '@/lib/utils';

interface Me { id: string; email: string; displayName: string; role: string; username?: string | null; avatarUrl?: string | null }

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((x) => x[0]?.toUpperCase() || '').join('') || 'V';
}

const NAV = [
  { label: 'Sites', href: '/', icon: LayoutGrid },
  { label: 'Trending', href: '/trending', icon: TrendingUp },
  { label: 'Threads', href: '/threads', icon: MessagesSquare },
  { label: 'Live', href: '/live', icon: Radio },
  { label: 'Arena', href: '/arena', icon: Swords },
] as const;

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [q, setQ] = useState('');
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [kisses, setKisses] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        setMe(j?.data?.user ?? null);
        setKisses(Number(j?.data?.kisses ?? 0) || 0);
        setReady(true);
      })
      .catch(() => { if (alive) setReady(true); });
    void load();
    const onWallet = () => { void load(); };
    window.addEventListener('velvet:wallet', onWallet);
    return () => { alive = false; window.removeEventListener('velvet:wallet', onWallet); };
  }, [pathname]);

  // Press "/" anywhere (outside a field) to jump into search. Esc leaves the field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && document.activeElement === searchRef.current) { searchRef.current?.blur(); return; }
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable) return;
      e.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(href + '/'));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    if (term) router.push(`/search?q=${encodeURIComponent(term)}`);
  };

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setMe(null);
    setKisses(0);
    router.refresh();
  };

  // The operator console has its own distinct header — the visitor navbar stays out of /admin.
  if (pathname.startsWith('/admin')) return null;

  return (
    <header className="nav-surface fixed inset-x-0 top-0 z-50 h-16 border-b border-line">
      <div className="signal-gradient absolute inset-x-0 bottom-[-1px] h-px opacity-70" aria-hidden />
      <div className="mx-auto flex h-full max-w-[1720px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <BrandLogo />

        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group/nav relative inline-flex items-center gap-1.5 rounded-pill px-3 py-2 text-[0.78rem] font-semibold transition-all duration-300',
                  active
                    ? 'bg-surface-raised text-foreground shadow-[inset_0_0_0_1px_hsl(var(--primary)/0.3),0_10px_26px_-16px_hsl(var(--primary)/0.65)]'
                    : 'text-foreground-muted hover:bg-surface-raised/60 hover:text-foreground',
                )}
              >
                <Icon className={cn('size-3.5 transition-colors duration-300', active ? 'text-primary' : 'text-foreground-subtle group-hover/nav:text-foreground-muted')} aria-hidden />
                {item.label}
                {active ? <span aria-hidden className="signal-gradient absolute inset-x-3.5 -bottom-px h-[2px] rounded-pill" /> : null}
              </Link>
            );
          })}
        </nav>

        <form onSubmit={submit} className="mx-auto flex min-w-0 max-w-md flex-1 justify-center" role="search">
          <label className="panel flex h-10 w-full items-center gap-2 rounded-pill px-4 transition-all duration-300 focus-within:border-primary/60 focus-within:shadow-[0_0_0_3px_hsl(var(--primary)/0.12),0_0_34px_-12px_hsl(var(--primary)/0.65)]">
            <Search className="size-4 shrink-0 text-foreground-subtle" aria-hidden />
            <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles, models, tags…" aria-label="Search" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-foreground-subtle" />
            <kbd className="hidden shrink-0 rounded border border-line px-1.5 py-0.5 text-[0.6rem] font-bold text-foreground-subtle md:inline">/</kbd>
          </label>
        </form>

        <Link href="/random" prefetch={false} aria-label="Random post" title="Take me to a random post from any house" className="hidden size-9 shrink-0 place-items-center rounded-full text-foreground-muted transition-all duration-300 hover:rotate-12 hover:scale-110 hover:bg-surface-raised hover:text-primary sm:grid">
          <Shuffle className="size-4" aria-hidden />
        </Link>
        <ThemeSwitcher className="hidden sm:grid" />

        {ready && me ? (
          <div className="flex shrink-0 items-center gap-1">
            <Link
              href="/wallet"
              title="Velvet Kisses wallet"
              aria-label={`Kisses wallet, ${kisses} Kisses`}
              className="inline-flex items-center gap-1.5 rounded-pill border border-primary/35 bg-primary/10 px-2.5 py-1.5 text-xs font-extrabold text-foreground transition-colors hover:border-primary/75 hover:bg-primary/15"
            >
              <KissIcon className="size-4" />
              <span className="tabular-nums">{kisses}</span>
            </Link>
            <Link href="/likes" title="Liked" className="hidden size-9 place-items-center rounded-full text-foreground-muted transition-colors hover:bg-surface-raised hover:text-primary sm:grid" aria-label="Liked posts">
              <Heart className="size-4" aria-hidden />
            </Link>
            {me.role === 'admin' ? (
              <Link href="/admin" title="Operator console" aria-label="Operator console" className="hidden size-9 place-items-center rounded-full text-foreground-muted transition-colors hover:bg-surface-raised hover:text-primary sm:grid">
                <ShieldCheck className="size-4" aria-hidden />
              </Link>
            ) : null}
            <Link
              href={me.username ? `/@${me.username}` : '/wallet'}
              title={`${me.displayName}${me.username ? ` · @${me.username}` : ''}`}
              aria-label="Your public profile"
              className="group inline-flex items-center gap-2 rounded-pill border border-line py-1 pl-1 pr-2.5 transition-colors hover:border-primary/60 sm:pr-3"
            >
              <span className="nav-avatar">
                {me.avatarUrl ? <img src={me.avatarUrl} alt="" /> : initials(me.displayName)}
              </span>
              <span className="hidden max-w-[7.5rem] truncate text-xs font-bold text-foreground-muted transition-colors group-hover:text-foreground xl:inline">{me.displayName}</span>
            </Link>
            <button type="button" onClick={logout} title="Sign out" aria-label="Sign out" className="grid size-9 place-items-center rounded-full text-foreground-muted transition-colors hover:bg-surface-raised hover:text-foreground">
              <LogOut className="size-4" aria-hidden />
            </button>
          </div>
        ) : ready ? (
          <Link href="/login" className="inline-flex shrink-0 items-center gap-1.5 rounded-pill border border-line px-3.5 py-2 text-xs font-bold transition-colors hover:border-primary/60 hover:text-primary">
            <LogIn className="size-3.5" aria-hidden />
            <span className="hidden sm:inline">Sign in</span>
          </Link>
        ) : (
          <div className="h-9 w-20 shrink-0" aria-hidden />
        )}
      </div>
    </header>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  if (pathname.startsWith('/admin')) return null;
  const items = [
    { label: 'Sites', href: '/', icon: LayoutGrid },
    { label: 'Trending', href: '/trending', icon: TrendingUp },
    { label: 'Threads', href: '/threads', icon: MessagesSquare },
    { label: 'Live', href: '/live', icon: Radio },
    { label: 'Arena', href: '/arena', icon: Swords },
  ];
  return (
    <nav aria-label="Mobile" className="nav-surface fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t border-line md:hidden">
      {items.map((it) => {
        const Icon = it.icon;
        const active = it.href === '/' ? pathname === '/' : pathname.startsWith(it.href);
        return (
          <Link key={it.href} href={it.href} aria-current={active ? 'page' : undefined} className={cn('relative flex flex-col items-center gap-0.5 py-2.5 text-[0.62rem] font-bold transition-colors', active ? 'text-primary' : 'text-foreground-subtle')}>
            {active ? <span aria-hidden className="signal-gradient absolute inset-x-5 top-0 h-[2px] rounded-pill" /> : null}
            <Icon className="size-4" aria-hidden />
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
