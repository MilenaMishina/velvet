import type { Metadata } from 'next';

import { Maintenance } from '@/components/Maintenance';
import { getSettings } from '@/lib/db';

export const metadata: Metadata = { title: 'Maintenance', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Operator preview of the maintenance screen (works even while maintenance mode is off). */
export default async function MaintenancePreviewPage() {
  let message = 'We are polishing the Velvet experience. Back shortly.';
  try {
    const settings = await getSettings();
    message = settings.maintenance_message || message;
  } catch { /* keep default message */ }
  return (
    <div className="pb-16">
      <Maintenance message={message} />
    </div>
  );
}
