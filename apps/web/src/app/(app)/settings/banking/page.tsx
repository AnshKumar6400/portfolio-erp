import { PageHeader } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { getCompanyConfig } from '@/lib/company-config';
import { ADMIN_ROLES } from '@/lib/roles';
import { redirect } from 'next/navigation';
import { BankingForm } from './_BankingForm';

export const metadata = { title: 'Banking — Settings' };
export const dynamic = 'force-dynamic';

export default async function BankingSettingsPage() {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const cfg = await getCompanyConfig();
  const isLocked = process.env.SETTINGS_LOCKED === 'true';

  return (
    <div className="space-y-6 pb-20 sm:pb-0">
      <a
        href="#banking-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:ring-2 focus:ring-primary"
      >
        Jump to settings content
      </a>

      <PageHeader
        eyebrow="Settings"
        title="Banking"
        description="Primary settlement account. Shown on every tax invoice."
      />

      <div id="banking-content">
        <BankingForm cfg={cfg.banking.primary} isLocked={isLocked} />
      </div>
    </div>
  );
}
