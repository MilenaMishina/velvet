import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { ProfileView } from '@/components/profile/ProfileView';
import { getCurrentUser } from '@/lib/auth';
import { getEditableProfile, getPublicProfile } from '@/lib/profile';

export const dynamic = 'force-dynamic';

interface Props {
  params: { username: string };
}

function cleanHandle(raw: string): string {
  try { return decodeURIComponent(raw).replace(/^@+/, '').trim().toLowerCase(); } catch { return raw.replace(/^@+/, '').trim().toLowerCase(); }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const handle = cleanHandle(params.username);
  const profile = await getPublicProfile(handle).catch(() => null);
  if (!profile) return { title: 'Profile not found' };
  return {
    title: `${profile.displayName} (@${profile.username})`,
    description: profile.bio || `${profile.displayName} on Velvet — threads, badges and Jiggle Duel record.`,
    openGraph: { images: profile.avatarUrl ? [profile.avatarUrl] : [] },
  };
}

/** Public member profile, reachable at /@username and /username. */
export default async function ProfilePage({ params }: Props) {
  const handle = cleanHandle(params.username);
  if (!handle) notFound();
  const profile = await getPublicProfile(handle, { countView: true }).catch(() => null);
  if (!profile) notFound();
  const viewer = await getCurrentUser().catch(() => null);
  const own = viewer ? await getEditableProfile(viewer.id).catch(() => null) : null;
  const isOwn = Boolean(viewer && viewer.id === profile.id);

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6 lg:px-8">
      <ProfileView profile={profile} own={isOwn ? own : null} />
    </div>
  );
}
