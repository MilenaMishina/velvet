import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

import { JiggleDuelArena } from '@/components/arena/JiggleDuelArena';
import { safeMode } from '@/lib/safe-mode';

export const metadata: Metadata = {
  title: 'Jiggle Duel',
  description:
    'Jiggle Duel — a 30-second real-skin physics duel. Tap her breasts to score, beat a live player or the AI rival, and climb the Velvet Arena board.',
};
export const dynamic = 'force-dynamic';

export default async function JiggleDuelPage() {
  // Safe mode for videos: the 3D model, the game and its explicit art are hidden.
  const safe = await safeMode();
  if (safe.videos) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <div className="relative overflow-hidden rounded-card border border-line bg-surface/70 text-center">
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-black">
            <img src="/api/placeholder?seed=arena-sample" alt="" className="absolute inset-0 size-full object-cover opacity-70" />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20" />
            <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-pill border border-white/20 bg-black/60 px-3 py-1 text-[0.62rem] font-extrabold uppercase tracking-[0.12em] text-white backdrop-blur-md">
              Sample · Safe mode
            </span>
          </div>
          <div className="px-6 py-8">
            <p className="kicker justify-center"><ShieldCheck className="size-3.5 text-success" aria-hidden /> Safe mode</p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-[-0.03em]">Jiggle Duel is hidden</h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-foreground-muted">
              Safe mode for videos is on. The 3D model and the game are hidden so the site can be built without explicit content. Turn the switch off in Admin → Settings to bring them back.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link href="/arena" className="signal-gradient inline-flex items-center gap-2 rounded-pill px-6 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
                <ArrowLeft className="size-4" aria-hidden /> Back to Arena
              </Link>
              <Link href="/" className="inline-flex items-center gap-2 rounded-pill border border-line px-6 py-2.5 text-sm font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground">
                Browse samples
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }
  return <JiggleDuelArena />;
}
