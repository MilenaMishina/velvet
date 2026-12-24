'use client';

import { useEffect, useState } from 'react';
import { Moon, Flame } from 'lucide-react';
import { cn } from '@/lib/utils';

export function ThemeSwitcher({ className }: { className?: string }) {
  const [theme, setTheme] = useState<'ink' | 'ember'>('ink');
  useEffect(() => {
    try { const t = localStorage.getItem('velvet.theme'); if (t === 'ember') setTheme('ember'); } catch { /* ignore */ }
  }, []);
  const toggle = () => {
    const next = theme === 'ink' ? 'ember' : 'ink';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('velvet.theme', next); } catch { /* ignore */ }
  };
  return (
    <button type="button" onClick={toggle} title={theme === 'ink' ? 'Switch to Ember theme' : 'Switch to Ink theme'} aria-label="Toggle theme" className={cn('grid size-9 place-items-center rounded-full text-foreground-muted transition-colors hover:bg-surface-raised hover:text-foreground', className)}>
      {theme === 'ink' ? <Flame className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
    </button>
  );
}
