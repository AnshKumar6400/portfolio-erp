import { OrganizationForm } from '@/components/masters/OrganizationForm';
import { Card, CardContent, PageHeader } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES } from '@/lib/roles';
import type { OrganizationInput } from '@/server/schemas/organization';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'New organization' };

export default async function NewOrganizationPage() {
  // Must match createOrganization's allowed roles (ceo/accountant/sales) —
  // otherwise engineer/pm/ca reach a create form whose submit is rejected.
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  async function handleSave(values: OrganizationInput) {
    'use server';
    const { createOrganization } = await import('@/server/actions/organizations');
    return createOrganization(values);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        href="/organizations"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to organizations
      </Link>

      <PageHeader
        eyebrow="Masters"
        title="New organization"
        description="Place of supply is auto-derived from the GSTIN state code (or billing state when GSTIN is absent)."
      />

      <Card>
        <CardContent className="pt-6">
          <OrganizationForm onSave={handleSave} />
        </CardContent>
      </Card>
    </div>
  );
}
