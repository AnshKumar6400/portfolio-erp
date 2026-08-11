import { PageHeader } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { INTERNAL_ROLES } from '@/lib/roles';
import { redirect } from 'next/navigation';
import { NotificationsForm } from './_NotificationsForm';

export const metadata = { title: 'Notifications — Settings' };
export const dynamic = 'force-dynamic';

export default async function NotificationsSettingsPage() {
  await requireRole(INTERNAL_ROLES).catch(() => redirect('/dashboard'));

  return (
    <div className="space-y-6 pb-20 sm:pb-0">
      <a
        href="#notifications-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:ring-2 focus:ring-primary"
      >
        Jump to settings content
      </a>

      <PageHeader
        eyebrow="Settings"
        title="Notifications"
        description="Manage push notifications for approvals and alerts on this device."
      />

      <div id="notifications-content">
        <NotificationsForm />
      </div>
    </div>
  );
}
