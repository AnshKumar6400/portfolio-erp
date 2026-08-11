import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CopyIdButton } from '@/components/ui/copy-id-button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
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
import { PROCUREMENT_ROLES } from '@/lib/roles';
import { formatDate, formatINR } from '@/lib/utils';
import {
  type VendorBillRow,
  getVendorBillStats,
  listVendorBills,
} from '@/server/queries/vendor-bills';
import { AlertTriangle, CalendarClock, FileText, Info, Plus, Wallet } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Vendor bills' };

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

async function loadData(): Promise<{
  stats: { outstanding: number; dueThisWeek: number; overdue: number };
  bills: VendorBillRow[];
  error: boolean;
}> {
  try {
    const [stats, bills] = await Promise.all([getVendorBillStats(), listVendorBills()]);
    return { stats, bills, error: false };
  } catch {
    return {
      stats: { outstanding: 0, dueThisWeek: 0, overdue: 0 },
      bills: [],
      error: true,
    };
  }
}

export default async function VendorBillsPage() {
  await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/dashboard'));

  const { stats, bills, error } = await loadData();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Accounts payable"
        title="Vendor bills"
        description="AP entry with GSTR-2B reconciliation."
        actions={
          <Button asChild>
            <Link href="/vendor-bills/new">
              <Plus className="size-4" />
              New vendor bill
            </Link>
          </Button>
        }
      />

      {error ? (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>Could not load vendor bills. Database may not be connected.</p>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Outstanding"
          value={formatINR(stats.outstanding)}
          icon={<Wallet />}
          hint="Total unpaid vendor bills"
        />
        <StatCard
          label="Due this week"
          value={formatINR(stats.dueThisWeek)}
          icon={<CalendarClock />}
          hint="Bills due within 7 days"
        />
        <StatCard
          label="Overdue"
          value={formatINR(stats.overdue)}
          icon={<AlertTriangle />}
          hint="Past due date, unpaid"
        />
      </div>

      <div className="flex items-start gap-3 rounded-lg border border-border/70 bg-muted/40 p-4 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" />
        <p>Bills are automatically matched against GSTR-2B ITC claims when both are available.</p>
      </div>

      {bills.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title="No vendor bills recorded yet"
          description="Bills will appear here grouped by vendor with GSTR-2B reconciliation status."
          action={
            <Button asChild>
              <Link href="/vendor-bills/new">
                <Plus className="size-4" />
                New vendor bill
              </Link>
            </Button>
          }
        />
      ) : (
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Bill #</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Bill date</TableHead>
                <TableHead>Due date</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Paid</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>GSTR-2B</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bills.map((bill) => (
                <TableRow key={bill.id}>
                  <TableCell>
                    <Link
                      href={`/vendor-bills/${bill.id}`}
                      className="font-mono text-xs text-primary hover:underline"
                    >
                      {bill.billNumber}
                    </Link>
                  </TableCell>
                  <TableCell className="font-medium text-foreground">{bill.supplierName}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(bill.billDate)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(bill.dueDate)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatINR(bill.total)}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {formatINR(bill.paidAmount)}
                  </TableCell>
                  <TableCell>{statusBadge(bill.status)}</TableCell>
                  <TableCell>{gstr2bBadge(bill.gstr2bMatched)}</TableCell>
                  <TableCell className="text-right">
                    <CopyIdButton id={bill.id} label="Copy bill ID" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableCard>
      )}
    </div>
  );
}
