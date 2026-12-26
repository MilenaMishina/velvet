import type { Metadata } from 'next';

import { SignupClient } from './SignupForm';
import { getSettings } from '@/lib/db';

export const metadata: Metadata = { title: 'Join Velvet', description: 'Create a free Velvet account — like posts and unlock locked sets with Velvet Kisses.' };
export const dynamic = 'force-dynamic';

export default async function SignupPage() {
  let welcomeKisses = 25;
  try {
    const settings = await getSettings();
    const n = Number(settings.welcome_kisses);
    if (Number.isFinite(n) && n >= 0) welcomeKisses = Math.round(n);
  } catch { /* keep the default */ }
  return <SignupClient welcomeKisses={welcomeKisses} />;
}
