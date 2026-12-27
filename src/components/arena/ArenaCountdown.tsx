'use client';

import { useEffect, useState } from 'react';

function parts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    d: Math.floor(total / 86400),
    h: Math.floor((total % 86400) / 3600),
    m: Math.floor((total % 3600) / 60),
    s: total % 60,
  };
}

/** Live countdown to the Monday 00:00 UTC weekly payout. Renders 00s on the server, then ticks. */
export function ArenaCountdown({ endsAt }: { endsAt: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const iv = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, []);
  const left = Math.max(0, endsAt - (now ?? endsAt));
  const { d, h, m, s } = parts(left);
  const cells = [
    { label: 'days', value: d },
    { label: 'hrs', value: h },
    { label: 'min', value: m },
    { label: 'sec', value: s },
  ];
  return (
    <div className="grid grid-cols-4 gap-2" aria-label="Time left in this arena week">
      {cells.map((c) => (
        <div key={c.label} className="rounded-control border border-line/80 bg-surface-raised/60 px-2 py-2 text-center">
          <span className="block font-display text-xl font-extrabold tabular-nums leading-none">{String(c.value).padStart(2, '0')}</span>
          <span className="mt-1 block text-[0.56rem] font-extrabold uppercase tracking-[0.16em] text-foreground-subtle">{c.label}</span>
        </div>
      ))}
    </div>
  );
}
