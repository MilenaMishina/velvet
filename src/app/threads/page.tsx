import type { Metadata } from 'next';

import { ThreadsBoard } from '@/components/threads/ThreadsBoard';
import { getCurrentUser } from '@/lib/auth';
import { getSettings } from '@/lib/db';
import { listThreads } from '@/lib/queries';

export const metadata: Metadata = {
  title: 'Threads',
  description: 'Velvet Threads — member-written conversations, finds and questions after dark.',
};
export const dynamic = 'force-dynamic';

export default async function ThreadsPage() {
  const [threads, user, settings] = await Promise.all([
    listThreads(true).catch(() => []),
    getCurrentUser(),
    getSettings().catch(() => ({} as Record<string, string>)),
  ]);
  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
      <ThreadsBoard
        threads={threads}
        user={user ? { id: user.id, displayName: user.displayName, role: user.role } : null}
        heading={settings.threads_heading || 'Threads'}
        subheading={settings.threads_subheading || 'Talk about what you are watching, share a find, ask the room. Signed-in members can start threads and reply.'}
      />
    </div>
  );
}
