import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyIdButton } from '@/components/ui/copy-id-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StatCard } from '@/components/ui/stat-card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { requireRole } from '@/lib/auth';
import { PROCUREMENT_ROLES } from '@/lib/roles';
import { formatDate, formatINR } from '@/lib/utils';
import { markBillPaid } from '@/server/actions/vendor-bills';
import { getBillReceiptComparison } from '@/server/queries/inventory';
import { getVendorBillById } from '@/server/queries/vendor-bills';
import { ChevronLeft, CircleDollarSign, ExternalLink, Receipt, Wallet } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ReceiveInventoryModal } from './_ReceiveInventoryModal';

export const metadata = { title: 'Vendor bill' };

interface PageProps {
  params: Promise<{ id: string }>;
}

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

function statusBadge(status: string) {
  const map: Record<string, { variant: BadgeVariant; label: string }> = {
    draft: { variant: 'secondary', label: 'Draft' },
    submitted: { variant: 'info', label: 'Submitted' },
    paid: { variant: 'success', label: 'Paid' },
    partially_paid: { variant: 'warning', label: 'Partially paid' },
    overdue: { variant: 'destructive', label: 'Overdue' },
    cancelled: { variant: 'secondary', label: 'Cancelled' },
  };
  // biome-ignore lint/style/noNonNullAssertion: map always contains 'draft' key
  const entry = map[status] ?? map.draft!;
  return <Badge variant={entry.variant}>{entry.label}</Badge>;
}

function gstr2bBadge(matched: boolean) {
  return matched ? (
    <Badge variant="success">Matched</Badge>
  ) : (
    <Badge variant="secondary">Pending</Badge>
  );
}

export default async function VendorBillDetailPage({ params }: PageProps) {
  const session = await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/vendor-bills'));

  const { id } = await params;
  const bill = await getVendorBillById(id);

  if (!bill) notFound();

  const canMarkPaid = bill.status !== 'paid' && bill.status !== 'cancelled';
  const outstanding = Math.max(0, bill.total - bill.paidAmount);

  // Side-by-side bill-vs-inventory data for the "Update inventory" modal.
  const orgId = (session.user as { orgId?: string }).orgId;
  const receiptComparison =
    orgId && bill.lines.length > 0
      ? await getBillReceiptComparison(id, orgId).catch(() => null)
      : null;

  async function handleMarkPaid(formData: FormData) {
    'use server';
    const raw = formData.get('paidAmount');
    const amount = Number(raw);
    if (!Number.isFinite(amount) || amount <= 0) {
      return;
    }
    await markBillPaid(id, amount);
  }

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link href="/vendor-bills">
          <ChevronLeft className="size-4" />
          Back to vendor bills
        </Link>
      </Button>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-bold tracking-tight text-foreground">
              {bill.billNumber}
            </h1>
            {statusBadge(bill.status)}
            {gstr2bBadge(bill.gstr2bMatched)}
          </div>
          <p className="text-sm text-muted-foreground">
            {bill.supplierName} &middot; Bill date {formatDate(bill.billDate)} &middot; Due{' '}
            {formatDate(bill.dueDate)}
          </p>
          <div className="flex items-center gap-2">
            <span className="select-all font-mono text-xs text-muted-foreground">{bill.id}</span>
            <CopyIdButton id={bill.id} label="Copy bill ID" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {receiptComparison && (
            <ReceiveInventoryModal billId={bill.id} comparison={receiptComparison} />
          )}
          {bill.status !== 'paid' && bill.status !== 'cancelled' && (
            <Button asChild variant="outline" size="sm">
              <Link href="/payments/new">
                <ExternalLink className="size-4" />
                Record payment
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total" value={formatINR(bill.total)} icon={<Receipt />} />
        <StatCard label="Paid" value={formatINR(bill.paidAmount)} icon={<Wallet />} />
        <StatCard label="Outstanding" value={formatINR(outstanding)} icon={<CircleDollarSign />} />
      </div>

      {/* GSTR-2B card */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>GSTR-2B reconciliation</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center gap-3 text-sm">
          {gstr2bBadge(bill.gstr2bMatched)}
          <span className="text-muted-foreground">
            {bill.gstr2bMatched
              ? 'This bill is matched against a GSTR-2B entry — ITC is eligible.'
              : 'Awaiting GSTR-2B match. ITC will be confirmed once the next 2B is imported.'}
          </span>
        </CardContent>
      </Card>

      {/* Line items */}
      <Card>
        <CardHeader>
          <CardTitle>Line items</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {bill.lines.length === 0 ? (
            <p className="px-6 py-6 text-sm text-muted-foreground">No line items recorded.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Description</TableHead>
                  <TableHead>HSN/SAC</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Unit rate</TableHead>
                  <TableHead className="text-right">Taxable</TableHead>
                  <TableHead className="text-right">GST %</TableHead>
                  <TableHead className="text-right">Line total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bill.lines.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="font-medium text-foreground">{l.description}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {l.hsnSac}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{l.qty}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatINR(l.unitRate)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatINR(l.taxableValue)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{l.gstRate}%</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatINR(l.lineTotal)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {bill.lines.length > 0 && (
            <div className="border-t border-border bg-muted/30 px-6 py-4">
              <dl className="ml-auto max-w-xs space-y-1.5 text-sm">
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="tabular-nums">{formatINR(bill.subtotal)}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">CGST</dt>
                  <dd className="tabular-nums">{formatINR(bill.cgst)}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">SGST</dt>
                  <dd className="tabular-nums">{formatINR(bill.sgst)}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">IGST</dt>
                  <dd className="tabular-nums">{formatINR(bill.igst)}</dd>
                </div>
                {bill.tdsAmount > 0 && (
                  <div className="flex items-center justify-between">
                    <dt className="text-muted-foreground">TDS</dt>
                    <dd className="tabular-nums">−{formatINR(bill.tdsAmount)}</dd>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-border pt-2 text-base font-semibold text-foreground">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatINR(bill.total)}</dd>
                </div>
              </dl>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Notes */}
      {bill.notes ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">{bill.notes}</p>
          </CardContent>
        </Card>
      ) : null}

      {/* Mark Paid */}
      {canMarkPaid ? (
        <Card>
          <CardHeader>
            <CardTitle>Record payment</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={handleMarkPaid} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="paidAmount">Amount paid (INR)</Label>
                <Input
                  id="paidAmount"
                  name="paidAmount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  max={outstanding > 0 ? outstanding : undefined}
                  defaultValue={outstanding > 0 ? outstanding.toFixed(2) : ''}
                  required
                  className="sm:w-48"
                />
                <p className="text-xs text-muted-foreground">
                  Outstanding balance: {formatINR(outstanding)}
                </p>
              </div>
              <Button type="submit">Mark paid</Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
