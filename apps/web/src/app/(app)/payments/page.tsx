import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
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
import { ADMIN_ROLES } from '@/lib/roles';
import { formatDate, formatINR } from '@/lib/utils';
import {
  type PayableDueRow,
  type PaymentRow,
  listPayablesDue,
  listPayments,
} from '@/server/queries/payments';
import {
  type CustomerReceiptRow,
  type ReceivableDueRow,
  listCustomerReceipts,
  listReceivablesDue,
} from '@/server/queries/sales-docs';
import { ArrowDownLeft, ArrowUpRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Payments' };

const PAYMENT_MODE_LABELS: Record<string, string> = {
  bank_transfer: 'Bank transfer',
  cheque: 'Cheque',
  upi: 'UPI',
  cash: 'Cash',
};

const STATUS_LABELS: Record<string, string> = {
  submitted: 'Submitted',
  partially_paid: 'Partially paid',
  overdue: 'Overdue',
  sent: 'Sent',
  accepted: 'Accepted',
  advance_received: 'Advance received',
};

function labelStatus(status: string): string {
  return STATUS_LABELS[status] ?? status.replace(/_/g, ' ');
}

export default async function PaymentsPage() {
  const session = await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  const [receivablesDue, receipts, payablesDue, payments] = await Promise.all([
    listReceivablesDue(orgId).catch(() => [] as ReceivableDueRow[]),
    listCustomerReceipts(orgId).catch(() => [] as CustomerReceiptRow[]),
    listPayablesDue(orgId).catch(() => [] as PayableDueRow[]),
    listPayments(orgId).catch(() => [] as PaymentRow[]),
  ]);

  const totalReceivable = receivablesDue.reduce((s, r) => s + r.due, 0);
  const totalReceived = receipts.reduce((s, r) => s + Number(r.amount || 0), 0);
  const totalPayable = payablesDue.reduce((s, r) => s + r.due, 0);
  const totalPaid = payments.reduce((s, p) => s + Number(p.netAmount || 0), 0);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Cash flow"
        title="Payments"
        description="What you've received and what's still due."
        actions={
          <Button asChild>
            <Link href="/payments/new">
              <Plus className="size-4" />
              Record vendor payment
            </Link>
          </Button>
        }
      />

      {/* Headline numbers */}
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          label="Due from customers"
          value={formatINR(totalReceivable)}
          icon={<ArrowDownLeft />}
          hint={
            receivablesDue.length === 0
              ? 'Nothing outstanding'
              : `${receivablesDue.length} document${receivablesDue.length === 1 ? '' : 's'} awaiting payment`
          }
        />
        <StatCard
          label="Due to vendors"
          value={formatINR(totalPayable)}
          icon={<ArrowUpRight />}
          hint={
            payablesDue.length === 0
              ? 'Nothing outstanding'
              : `${payablesDue.length} bill${payablesDue.length === 1 ? '' : 's'} awaiting payment`
          }
        />
      </div>

      {/* ── Receivables — money in ───────────────────────────────────────── */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <ArrowDownLeft className="size-5 text-primary" />
          <h2 className="text-lg font-semibold text-foreground">Receivables &mdash; money in</h2>
        </div>

        {/* Outstanding from customers */}
        <Card>
          <CardHeader>
            <CardTitle>Outstanding</CardTitle>
            <p className="text-sm text-muted-foreground">Invoices and proformas awaiting payment</p>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Document</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {receivablesDue.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={6}
                      className="py-10 text-center text-sm text-muted-foreground"
                    >
                      Nothing due from customers.
                    </TableCell>
                  </TableRow>
                ) : (
                  receivablesDue.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-xs">{r.docNumber}</TableCell>
                      <TableCell className="font-medium text-foreground">
                        {r.customerName}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDate(r.docDate)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatINR(r.total)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {formatINR(r.paid)}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatINR(r.due)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Payments received */}
        <Card>
          <CardHeader>
            <CardTitle>Received</CardTitle>
            <p className="text-sm text-muted-foreground">
              {formatINR(totalReceived)} collected across {receipts.length} payment
              {receipts.length === 1 ? '' : 's'}
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Document</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {receipts.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={5}
                      className="py-10 text-center text-sm text-muted-foreground"
                    >
                      No customer payments recorded yet. Record them on a proforma.
                    </TableCell>
                  </TableRow>
                ) : (
                  receipts.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="text-muted-foreground">
                        {formatDate(r.paymentDate)}
                      </TableCell>
                      <TableCell className="font-medium text-foreground">
                        {r.customerName ?? '—'}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{r.docNumber ?? '—'}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {r.paymentMethod ?? '—'}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {formatINR(r.amount)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>

      {/* ── Payables — money out ─────────────────────────────────────────── */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <ArrowUpRight className="size-5 text-rose-500" />
          <h2 className="text-lg font-semibold text-foreground">Payables &mdash; money out</h2>
        </div>

        {/* Outstanding bills */}
        <Card>
          <CardHeader>
            <CardTitle>Outstanding</CardTitle>
            <p className="text-sm text-muted-foreground">Vendor bills awaiting payment</p>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Bill no.</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Due date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payablesDue.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={7}
                      className="py-10 text-center text-sm text-muted-foreground"
                    >
                      Nothing due to vendors.
                    </TableCell>
                  </TableRow>
                ) : (
                  payablesDue.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="font-mono text-xs">{b.billNumber}</TableCell>
                      <TableCell className="font-medium text-foreground">
                        {b.supplierName ?? '—'}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDate(b.dueDate)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {labelStatus(b.status)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatINR(b.total)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {formatINR(b.paid)}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                        {formatINR(b.due)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Payments made */}
        <Card>
          <CardHeader>
            <CardTitle>Paid</CardTitle>
            <p className="text-sm text-muted-foreground">
              {formatINR(totalPaid)} paid across {payments.length} payment
              {payments.length === 1 ? '' : 's'}
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Bill no.</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead className="text-right">TDS</TableHead>
                  <TableHead className="text-right">Net paid</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={6}
                      className="py-10 text-center text-sm text-muted-foreground"
                    >
                      No vendor payments recorded yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  payments.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="text-muted-foreground">
                        {formatDate(p.paymentDate)}
                      </TableCell>
                      <TableCell className="font-medium text-foreground">
                        {p.supplierName ?? '—'}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{p.billNumber ?? '—'}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {PAYMENT_MODE_LABELS[p.paymentMode] ?? p.paymentMode}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {formatINR(p.tdsAmount)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {formatINR(p.netAmount)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
