import type { Metadata } from 'next';

import { ThreadsBoard } from '@/components/threads/ThreadsBoard';
import { getCurrentUser } from '@/lib/auth';
import { getSettings } from '@/lib/db';
import { getEditableProfile } from '@/lib/profile';
import { getForumStats, listThreads } from '@/lib/queries';

export const metadata: Metadata = {
  title: 'Threads',
  description: 'Velvet Threads — member-written conversations, finds and questions after dark.',
};
export const dynamic = 'force-dynamic';

const EMPTY_FORUM = { members: 0, threads: 0, replies: 0, newestMember: null, topPosters: [], latestPosts: [] };

export default async function ThreadsPage() {
  const [threads, forum, user, settings] = await Promise.all([
    listThreads(true).catch(() => []),
    getForumStats().catch(() => EMPTY_FORUM),
    getCurrentUser(),
    getSettings().catch(() => ({} as Record<string, string>)),
  ]);
  // Enrich the header avatar/username from the profile row (the session snapshot only holds basics).
  const profile = user ? await getEditableProfile(user.id).catch(() => null) : null;
  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
      <ThreadsBoard
        threads={threads}
        forum={forum}
        user={user ? { id: user.id, displayName: user.displayName, role: user.role, username: profile?.username || null, avatarUrl: profile?.avatarUrl || null } : null}
        heading={settings.threads_heading || 'Threads'}
        subheading={settings.threads_subheading || 'Talk about what you are watching, share a find, ask the room. Signed-in members can start threads and reply.'}
      />
    </div>
  );
}
