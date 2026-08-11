import { RoleGate } from '@/components/layout/RoleGate';
import type { CustomerOption } from '@/components/sales/CustomerLookup';
import { SalesDocForm } from '@/components/sales/SalesDocForm';
import type { SalesDocFormValues } from '@/components/sales/SalesDocForm';
import { PageHeader } from '@/components/ui/page-header';
import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES } from '@/lib/roles';
import { redirect } from 'next/navigation';

export const metadata = { title: 'New Proforma Invoice' };

async function fetchOptions(orgId: string): Promise<{
  organizations: CustomerOption[];
  contactOptionsByOrg: Record<string, Array<{ id: string; name: string }>>;
}> {
  try {
    const [{ listOrganizations }, { listContacts }] = await Promise.all([
      import('@/server/queries/organizations'),
      import('@/server/queries/contacts'),
    ]);
    const orgs = await listOrganizations({ orgId, role: 'customer' });

    // Build contactOptionsByOrg — fetch contacts for all customer orgs in parallel
    const contactLists = await Promise.all(orgs.map((o) => listContacts(o.id, orgId)));
    const contactOptionsByOrg: Record<string, Array<{ id: string; name: string }>> = {};
    for (let i = 0; i < orgs.length; i++) {
      const org = orgs[i];
      const contacts = contactLists[i];
      if (org && contacts) {
        contactOptionsByOrg[org.id] = contacts
          .filter((c) => c.isActive)
          .map((c) => ({ id: c.id, name: c.name }));
      }
    }

    return {
      organizations: orgs.map((o) => ({
        id: o.id,
        legalName: o.legalName,
        tradeName: o.tradeName,
        gstin: o.gstin,
        placeOfSupplyStateCode: o.placeOfSupplyStateCode,
        primaryEmail: null,
      })),
      contactOptionsByOrg,
    };
  } catch {
    return { organizations: [], contactOptionsByOrg: {} };
  }
}

export default async function NewProformaPage() {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  const { organizations, contactOptionsByOrg } = await fetchOptions(orgId);

  async function handleSave(values: SalesDocFormValues) {
    'use server';
    const { createSalesDoc } = await import('@/server/actions/sales-docs');
    return createSalesDoc({ ...values, type: 'proforma' }, { orgId });
  }

  return (
    <RoleGate
      allowed={MANAGER_ROLES}
      fallback={
        <p className="text-sm text-destructive" role="alert">
          You do not have permission to create proforma invoices.
        </p>
      }
    >
      <div className="space-y-6">
        <PageHeader
          eyebrow="Proforma Invoices"
          title="New Proforma Invoice"
          description="Create a proforma invoice for a customer."
        />
        <SalesDocForm
          docType="proforma"
          organizationOptions={organizations}
          contactOptionsByOrg={contactOptionsByOrg}
          onSave={handleSave}
          cancelPath="/sales/proformas"
        />
      </div>
    </RoleGate>
  );
}
