import { RoleGate } from '@/components/layout/RoleGate';
import type { CustomerOption } from '@/components/sales/CustomerLookup';
import { PrintButton } from '@/components/sales/PrintButton';
import { SalesDocForm } from '@/components/sales/SalesDocForm';
import type { SalesDocFormValues } from '@/components/sales/SalesDocForm';
import { StatusBadge } from '@/components/sales/StatusBadge';
import type { SalesDocStatus } from '@/components/sales/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import {
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES } from '@/lib/roles';
import { amountInWordsIndian, formatDate, formatINR } from '@/lib/utils';
import { ArrowLeft, BadgeCheck, CheckCircle2, Clock, Info, Receipt, Wallet } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

async function fetchPaidAmount(id: string, orgId: string): Promise<number> {
  try {
    const { getPaidAmount } = await import('@/server/queries/sales-docs');
    return getPaidAmount(id, orgId);
  } catch {
    return 0;
  }
}

export const metadata = { title: 'Tax Invoice' };

interface PageProps {
  params: Promise<{ id: string }>;
}

interface DocLine {
  id: string;
  itemId?: string | null;
  description: string;
  hsnSac: string;
  qty: string | number;
  unitRate: string | number;
  taxableValue: string | number;
  gstRate: string | number;
  cgstAmount: string | number;
  sgstAmount: string | number;
  igstAmount: string | number;
  lineTotal: string | number;
}

async function fetchDoc(id: string, orgId: string) {
  try {
    const { getSalesDoc } = await import('@/server/queries/sales-docs');
    return getSalesDoc(id, orgId);
  } catch {
    return null;
  }
}

async function fetchLines(docId: string): Promise<DocLine[]> {
  try {
    const { getSalesDocLines } = await import('@/server/queries/sales-docs');
    return (await getSalesDocLines(docId)) as DocLine[];
  } catch {
    return [];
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

export default async function InvoiceDetailPage({ params }: PageProps) {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  const { id } = await params;

  const [doc, lines, { organizations, contactOptionsByOrg }] = await Promise.all([
    fetchDoc(id, orgId),
    fetchLines(id),
    fetchOptions(orgId),
  ]);

  if (!doc) notFound();

  const isDraft = doc.status === 'draft';
  const isSubmitted = doc.status === 'submitted';
  const customerSnap = doc.customerSnapshot as { legalName?: string } | null;
  const isIntraState = Number(doc.igst) === 0;
  const grandTotal = Number(doc.total);
  const amountWords = amountInWordsIndian(grandTotal);

  // Payment summary (show only when partially paid)
  const paidAmount = await fetchPaidAmount(id, orgId);
  const due = Math.max(0, Math.round((grandTotal - paidAmount) * 100) / 100);
  const isPartiallyPaid = paidAmount > 0 && due > 0;
  const isFullyPaid = paidAmount > 0 && due <= 0;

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
    notes: doc.notes ?? '',
    lines: lines.map((l) => ({
      itemId: l.itemId ?? '',
      itemName: '',
      description: l.description,
      hsnSac: l.hsnSac,
      qty: Number(l.qty),
      unitRate: Number(l.unitRate),
      gstRate: Number(l.gstRate),
    })),
  };

  async function handleSubmitInvoice() {
    'use server';
    const { transitionStatus } = await import('@/server/actions/sales-docs');
    const result = await transitionStatus(id, 'submitted', { orgId });
    if (result.ok) redirect(`/sales/invoices/${id}`);
  }

  async function handleCancelInvoice() {
    'use server';
    const { cancelTaxInvoice } = await import('@/server/actions/sales-docs');
    const result = await cancelTaxInvoice(id, { orgId });
    if (result.ok) redirect(`/sales/invoices/${id}`);
  }

  async function noopSave(_values: SalesDocFormValues) {
    'use server';
    return {
      ok: false as const,
      error: 'Tax invoices cannot be edited after creation.',
    };
  }

  return (
    <RoleGate
      allowed={MANAGER_ROLES}
      fallback={
        <p className="text-sm text-destructive" role="alert">
          You do not have permission to view tax invoices.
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
          <Link href="/sales/invoices">
            <ArrowLeft className="size-4" />
            Back to invoices
          </Link>
        </Button>

        {/* Summary header card */}
        <Card>
          <CardContent className="flex flex-col gap-4 p-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Tax Invoice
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
              {/* Print / Save PDF */}
              <PrintButton docId={id} />

              {/* Submit — draft only */}
              {isDraft && (
                <RoleGate allowed={MANAGER_ROLES}>
                  <form
                    action={async () => {
                      'use server';
                      await handleSubmitInvoice();
                    }}
                  >
                    <Button type="submit" size="sm" className="min-h-[44px]">
                      Submit Invoice
                    </Button>
                  </form>
                </RoleGate>
              )}

              {/* Cancel — submitted only; ceo/accountant only */}
              {isSubmitted && (
                <RoleGate allowed={MANAGER_ROLES}>
                  <form
                    action={async () => {
                      'use server';
                      await handleCancelInvoice();
                    }}
                  >
                    <Button type="submit" variant="destructive" size="sm" className="min-h-[44px]">
                      Cancel Invoice
                    </Button>
                  </form>
                </RoleGate>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Total · Paid · Due strip (shown when payment exists) */}
        {(isPartiallyPaid || isFullyPaid) && (
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Total" value={formatINR(grandTotal)} icon={<Receipt />} />
            <StatCard label="Paid" value={formatINR(paidAmount)} icon={<Wallet />} />
            <StatCard
              label={isFullyPaid ? 'Status' : 'Amount due'}
              value={isFullyPaid ? 'Paid in full' : formatINR(due)}
              icon={<BadgeCheck />}
              hint={isFullyPaid ? undefined : 'Outstanding balance'}
            />
          </div>
        )}

        {/* IRN status banner */}
        {doc.irn ? (
          <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success/10 p-4 text-sm text-foreground">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <span>
                <strong className="font-semibold">IRN:</strong>{' '}
                <span className="select-all font-mono text-xs">{doc.irn}</span>
              </span>
              {doc.ackNumber && (
                <span>
                  <strong className="font-semibold">Ack No:</strong> {doc.ackNumber}
                </span>
              )}
              {doc.ackDate && (
                <span>
                  <strong className="font-semibold">Ack Date:</strong> {formatDate(doc.ackDate)}
                </span>
              )}
            </div>
          </div>
        ) : doc.irnPending ? (
          <div className="flex items-start gap-3 rounded-xl border border-info/30 bg-info/10 p-4 text-sm text-foreground">
            <Clock className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
            <p>
              <strong className="font-semibold">IRN pending:</strong> Generation in progress —
              retrying automatically. Refresh in a few seconds.
              {doc.irnLastError && (
                <span className="ml-2 text-xs text-muted-foreground">({doc.irnLastError})</span>
              )}
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>
              <strong className="font-semibold text-foreground">E-Invoice IRN</strong> will be
              generated automatically when this invoice is submitted.
            </p>
          </div>
        )}

        {/* GST breakup table — full per-line detail */}
        {lines.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">GST Breakup</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 px-0 pb-0 sm:px-6 sm:pb-6">
              <TableCard className="rounded-none border-x-0 border-b-0 shadow-none sm:rounded-xl sm:border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Description</TableHead>
                      <TableHead>HSN/SAC</TableHead>
                      <TableHead className="text-right">Taxable Value</TableHead>
                      {isIntraState ? (
                        <>
                          <TableHead className="text-right">CGST Rate</TableHead>
                          <TableHead className="text-right">CGST Amt</TableHead>
                          <TableHead className="text-right">SGST Rate</TableHead>
                          <TableHead className="text-right">SGST Amt</TableHead>
                        </>
                      ) : (
                        <>
                          <TableHead className="text-right">IGST Rate</TableHead>
                          <TableHead className="text-right">IGST Amt</TableHead>
                        </>
                      )}
                      <TableHead className="text-right">Line Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((line) => {
                      const gstRate = Number(line.gstRate);
                      const halfRate = gstRate / 2;
                      return (
                        <TableRow key={line.id}>
                          <TableCell className="text-foreground">{line.description}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {line.hsnSac}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatINR(line.taxableValue)}
                          </TableCell>
                          {isIntraState ? (
                            <>
                              <TableCell className="text-right tabular-nums">{halfRate}%</TableCell>
                              <TableCell className="text-right tabular-nums">
                                {formatINR(line.cgstAmount)}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">{halfRate}%</TableCell>
                              <TableCell className="text-right tabular-nums">
                                {formatINR(line.sgstAmount)}
                              </TableCell>
                            </>
                          ) : (
                            <>
                              <TableCell className="text-right tabular-nums">{gstRate}%</TableCell>
                              <TableCell className="text-right tabular-nums">
                                {formatINR(line.igstAmount)}
                              </TableCell>
                            </>
                          )}
                          <TableCell className="text-right font-medium tabular-nums text-foreground">
                            {formatINR(line.lineTotal)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                    {/* Totals row */}
                    <TableRow className="bg-muted/40 font-semibold hover:bg-muted/40">
                      <TableCell className="text-foreground" colSpan={2}>
                        Total
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatINR(doc.subtotal)}
                      </TableCell>
                      {isIntraState ? (
                        <>
                          <TableCell />
                          <TableCell className="text-right tabular-nums">
                            {formatINR(doc.cgst)}
                          </TableCell>
                          <TableCell />
                          <TableCell className="text-right tabular-nums">
                            {formatINR(doc.sgst)}
                          </TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell />
                          <TableCell className="text-right tabular-nums">
                            {formatINR(doc.igst)}
                          </TableCell>
                        </>
                      )}
                      <TableCell className="text-right tabular-nums text-foreground">
                        {formatINR(doc.total)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TableCard>

              {/* Amount in words */}
              <p className="px-4 text-sm text-muted-foreground sm:px-0">
                <span className="font-medium text-foreground">Amount in words:</span> {amountWords}
              </p>
            </CardContent>
          </Card>
        )}

        {/* Read-only form — header fields */}
        <SalesDocForm
          docType="tax_invoice"
          defaultValues={defaultValues}
          organizationOptions={organizations}
          contactOptionsByOrg={contactOptionsByOrg}
          onSave={noopSave}
          readOnly
        />
      </div>
    </RoleGate>
  );
}
