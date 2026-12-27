import type { Metadata } from 'next';

import { JiggleDuelArena } from '@/components/arena/JiggleDuelArena';

export const metadata: Metadata = {
  title: 'Jiggle Duel',
  description:
    'Jiggle Duel — a 30-second real-skin physics duel. Tap her breasts to score, beat a live player or the AI rival, and climb the Velvet Arena board.',
};

export default function JiggleDuelPage() {
  return <JiggleDuelArena />;
}
