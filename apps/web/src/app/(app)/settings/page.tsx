import { PageHeader } from '@/components/ui';
import { Card } from '@/components/ui/card';
import type { AppRole } from '@/lib/auth';
import { auth } from '@/lib/auth';
import { ADMIN_ROLES, INTERNAL_ROLES } from '@/lib/roles';
import {
  Banknote,
  Bell,
  Building2,
  Contact,
  FileText,
  Hash,
  KeyRound,
  Lock,
  type LucideIcon,
  Palette,
  Percent,
  Receipt,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
} from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

interface SettingsSection {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
  /** Roles allowed to open the page. Omit = everyone signed in. */
  roles?: readonly AppRole[];
}

const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    href: '/settings/company',
    icon: Building2,
    title: 'Company',
    description: 'Legal entity, registered address and incorporation details.',
    roles: ['ceo'],
  },
  {
    href: '/settings/gst',
    icon: Percent,
    title: 'GST',
    description: 'GSTIN, LUT ARN, e-invoice applicability and filing details.',
    roles: ['ceo'],
  },
  {
    href: '/settings/tax',
    icon: Receipt,
    title: 'Tax rates',
    description: 'GST slabs and TDS sections applied across documents.',
  },
  {
    href: '/settings/banking',
    icon: Banknote,
    title: 'Banking',
    description: 'Primary bank account shown on invoices and remittances.',
    roles: ['ceo'],
  },
  {
    href: '/settings/contact',
    icon: Contact,
    title: 'Contact',
    description: 'Phone, email and website printed on documents.',
    roles: ['ceo'],
  },
  {
    href: '/settings/numbering',
    icon: Hash,
    title: 'Document numbering',
    description: 'Prefixes and running series for each document type.',
    roles: ADMIN_ROLES,
  },
  {
    href: '/settings/defaults',
    icon: SlidersHorizontal,
    title: 'Defaults',
    description: 'Default HSN/SAC, GST rate, payment terms and validity.',
    roles: ['ceo'],
  },
  {
    href: '/settings/branding',
    icon: Palette,
    title: 'Branding',
    description: 'Logo, colours and wordmark for documents and the app.',
    roles: ['ceo'],
  },
  {
    href: '/settings/letterhead',
    icon: FileText,
    title: 'Letterhead',
    description: 'Letterhead template used on printed PDFs.',
    roles: ['ceo'],
  },
  {
    href: '/settings/opening-balances',
    icon: Scale,
    title: 'Opening balances',
    description: 'Trial-balance opening figures for the fiscal year.',
    roles: ['ceo'],
  },
  {
    href: '/settings/users',
    icon: UserCog,
    title: 'Users & roles',
    description: 'Add team members and assign roles.',
    roles: ['ceo'],
  },
  {
    href: '/settings/notifications',
    icon: Bell,
    title: 'Notifications',
    description: 'Manage push notifications on this device.',
    roles: INTERNAL_ROLES,
  },
  {
    href: '/settings/api-keys',
    icon: KeyRound,
    title: 'API keys & environment',
    description: 'Status of server environment variables and secrets.',
    roles: ['ceo'],
  },
  {
    href: '/settings/2fa',
    icon: ShieldCheck,
    title: '2FA / Security',
    description: 'Enable authenticator app two-factor authentication for your account.',
  },
];

export default async function SettingsHomePage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const role = (session.user.role ?? 'engineer') as AppRole;
  const visible = SETTINGS_SECTIONS.filter((s) => !s.roles || s.roles.includes(role));

  return (
    <div className="space-y-6">
      {/* Skip-link for accessibility */}
      <a
        href="#settings-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:ring-2 focus:ring-primary"
      >
        Jump to settings content
      </a>

      <PageHeader
        eyebrow="Settings"
        title="Settings"
        description="Company configuration. Some sections require the CEO role."
      />

      {visible.length === 0 ? (
        <Card className="flex items-center gap-3 p-6 text-sm text-muted-foreground">
          <Lock className="size-4 shrink-0" aria-hidden="true" />
          Your role doesn’t have access to any settings. Contact your CEO or administrator.
        </Card>
      ) : (
        <div id="settings-content" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((s) => {
            const Icon = s.icon;
            return (
              <Link
                key={s.href}
                href={s.href}
                className="group rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Card className="h-full p-6 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-border group-hover:shadow-pop">
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground [&_svg]:size-5">
                      <Icon aria-hidden="true" />
                    </span>
                    {s.roles?.length === 1 && s.roles[0] === 'ceo' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <Lock className="size-3" aria-hidden="true" />
                        CEO
                      </span>
                    )}
                  </div>
                  <h2 className="mt-4 text-base font-semibold tracking-tight text-foreground">
                    {s.title}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
