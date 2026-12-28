'use client';

import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';

import type { TorsoLook } from './TorsoStage';

const TorsoStage = dynamic(() => import('./TorsoStage').then((m) => m.TorsoStage), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center">
      <Loader2 className="size-7 animate-spin text-primary" aria-hidden />
    </div>
  ),
});

const SHOWCASE_LOOK: TorsoLook = {
  material: 'glow',
  nipple: 'pink',
  accessory: 'none',
  clothing: 'none',
  stiffness: 50,
  bounce: 50,
  ripple: 50,
  size: 100,
};

/** Non-interactive 3D torso used as the Jiggle Duel illustration on the Arena card. */
export function ArenaShowcase() {
  return <TorsoStage showcase look={SHOWCASE_LOOK} className="pointer-events-none absolute inset-0" />;
}
