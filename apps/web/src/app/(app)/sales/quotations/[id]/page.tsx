import { RoleGate } from '@/components/layout/RoleGate';
import { ConvertButton } from '@/components/sales/ConvertButton';
import type { CustomerOption } from '@/components/sales/CustomerLookup';
import { PrintButton } from '@/components/sales/PrintButton';
import { SalesDocForm } from '@/components/sales/SalesDocForm';
import type { SalesDocFormValues } from '@/components/sales/SalesDocForm';
import { SendToCustomerButton } from '@/components/sales/SendToCustomerButton';
import { StatusBadge } from '@/components/sales/StatusBadge';
import type { SalesDocStatus } from '@/components/sales/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES } from '@/lib/roles';
import { formatDate } from '@/lib/utils';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

export const metadata = { title: 'Quotation' };

interface PageProps {
  params: Promise<{ id: string }>;
}

async function fetchDoc(id: string, orgId: string) {
  try {
    const { getSalesDocWithLines } = await import('@/server/queries/sales-docs');
    return getSalesDocWithLines(id, orgId);
  } catch {
    return null;
  }
}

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

export default async function QuotationDetailPage({ params }: PageProps) {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  const { id } = await params;

  const [doc, { organizations, contactOptionsByOrg }] = await Promise.all([
    fetchDoc(id, orgId),
    fetchOptions(orgId),
  ]);

  if (!doc) notFound();

  const isAccepted = doc.status === 'accepted';
  const customerSnap = doc.customerSnapshot as { legalName?: string } | null;

  function toISODateString(d: Date | string | null | undefined): string {
    if (!d) return '';
    if (d instanceof Date) return d.toISOString().slice(0, 10);
    return String(d).slice(0, 10);
  }

  const defaultValues: Partial<SalesDocFormValues> = {
    organizationId: doc.organizationId,
    organizationName: customerSnap?.legalName ?? '',
    contactId: doc.contactId,
    docDate: toISODateString(doc.docDate),
    validUntil: doc.validUntil ? toISODateString(doc.validUntil) : undefined,
    notes: doc.notes ?? '',
    lines: doc.lines.map((l) => ({
      itemId: l.itemId ?? '',
      itemName: '',
      description: l.description,
      hsnSac: l.hsnSac,
      qty: Number(l.qty),
      unitRate: Number(l.unitRate),
      gstRate: Number(l.gstRate),
    })),
  };

  async function handleSave(values: SalesDocFormValues) {
    'use server';
    const { updateSalesDoc } = await import('@/server/actions/sales-docs');
    return updateSalesDoc(id, { ...values, type: 'quotation' }, { orgId });
  }

  async function handleSendToCustomer() {
    'use server';
    const { transitionStatus } = await import('@/server/actions/sales-docs');
    const result = await transitionStatus(id, 'sent', { orgId });
    return { ok: result.ok, error: result.ok ? undefined : (result as { error?: string }).error };
  }

  async function handleConvertToProforma(docId: string) {
    'use server';
    const { convertToProforma } = await import('@/server/actions/sales-docs');
    return convertToProforma(docId, { orgId });
  }

  return (
    <RoleGate
      allowed={MANAGER_ROLES}
      fallback={
        <p className="text-sm text-destructive" role="alert">
          You do not have permission to view quotations.
        </p>
      }
    >
      <div className="space-y-6">
        {/* Back link */}
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="-ml-2 h-8 text-muted-foreground hover:text-foreground"
        >
          <Link href="/sales/quotations">
            <ArrowLeft className="size-4" />
            Back to quotations
          </Link>
        </Button>

        {/* Summary header card */}
        <Card>
          <CardContent className="flex flex-col gap-4 p-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Quotation
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="font-mono text-2xl font-bold tracking-tight text-foreground">
                  {doc.docNumber}
                </h1>
                <StatusBadge status={doc.status as SalesDocStatus} />
              </div>
              <p className="text-sm text-muted-foreground">
                {customerSnap?.legalName ?? '—'} &middot; {formatDate(doc.docDate)}
              </p>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-start gap-2">
              <PrintButton docId={id} />

              {/* Send to Customer — available in draft or sent state */}
              {(doc.status === 'draft' || doc.status === 'sent') && (
                <SendToCustomerButton
                  action={handleSendToCustomer}
                  label={doc.status === 'sent' ? 'Re-send to Customer' : 'Send to Customer'}
                />
              )}

              {/* Convert to Proforma — only when accepted */}
              {isAccepted && (
                <RoleGate allowed={MANAGER_ROLES}>
                  <ConvertButton
                    docId={id}
                    label="Convert to Proforma"
                    confirmMessage="Convert this accepted quotation into a Proforma Invoice?"
                    successPathPrefix="/sales/proformas"
                    action={handleConvertToProforma}
                  />
                </RoleGate>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Form — editable only for drafts */}
        {/* Quotations are always editable — status changes are tracked via audit log */}
        <SalesDocForm
          docType="quotation"
          defaultValues={defaultValues}
          organizationOptions={organizations}
          contactOptionsByOrg={contactOptionsByOrg}
          onSave={handleSave}
          readOnly={false}
          cancelPath="/sales/quotations"
        />
      </div>
    </RoleGate>
  );
}
