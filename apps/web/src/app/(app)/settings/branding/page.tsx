import { PageHeader } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { getCompanyConfig } from '@/lib/company-config';
import { ADMIN_ROLES } from '@/lib/roles';
import { redirect } from 'next/navigation';
import { BrandingForm } from './_BrandingForm';

export const metadata = { title: 'Branding — Settings' };
export const dynamic = 'force-dynamic';

export default async function BrandingSettingsPage() {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const cfg = await getCompanyConfig();
  const isLocked = process.env.SETTINGS_LOCKED === 'true';

  return (
    <div className="space-y-6 pb-20 sm:pb-0">
      <a
        href="#branding-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:ring-2 focus:ring-primary"
      >
        Jump to settings content
      </a>

      <PageHeader
        eyebrow="Settings"
        title="Branding"
        description="Colours, fonts, and logo used across the UI and generated PDFs."
      />

      <div id="branding-content">
        <BrandingForm cfg={cfg.branding} isLocked={isLocked} />
      </div>
    </div>
  );
}
