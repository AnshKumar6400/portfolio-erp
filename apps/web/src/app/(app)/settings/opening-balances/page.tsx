import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { ADMIN_ROLES } from '@/lib/roles';
import { Scale, Wallet } from 'lucide-react';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Opening Balances — Settings' };
export const dynamic = 'force-dynamic';

type AccountRow = {
  name: string;
  code: string;
  group: 'Assets' | 'Liabilities' | 'Equity';
  debit: number;
  credit: number;
};

const ACCOUNTS: AccountRow[] = [
  // Assets
  { name: 'Cash', code: '1001', group: 'Assets', debit: 0, credit: 0 },
  { name: 'Bank — HDFC Current', code: '1010', group: 'Assets', debit: 0, credit: 0 },
  { name: 'Accounts Receivable', code: '1200', group: 'Assets', debit: 0, credit: 0 },
  { name: 'Stock in Trade', code: '1300', group: 'Assets', debit: 0, credit: 0 },
  { name: 'Fixed Assets', code: '1500', group: 'Assets', debit: 0, credit: 0 },
  // Liabilities
  { name: 'Accounts Payable', code: '2001', group: 'Liabilities', debit: 0, credit: 0 },
  { name: 'GST Payable', code: '2100', group: 'Liabilities', debit: 0, credit: 0 },
  { name: 'TDS Payable', code: '2110', group: 'Liabilities', debit: 0, credit: 0 },
  // Equity
  { name: 'Capital', code: '3001', group: 'Equity', debit: 0, credit: 0 },
  { name: 'Retained Earnings', code: '3100', group: 'Equity', debit: 0, credit: 0 },
];

const GROUP_ORDER: AccountRow['group'][] = ['Assets', 'Liabilities', 'Equity'];

const GROUP_BADGE_VARIANT: Record<AccountRow['group'], 'info' | 'destructive' | 'secondary'> = {
  Assets: 'info',
  Liabilities: 'destructive',
  Equity: 'secondary',
};

function fmt(n: number) {
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default async function OpeningBalancesPage() {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const totalDebit = ACCOUNTS.reduce((s, a) => s + a.debit, 0);
  const totalCredit = ACCOUNTS.reduce((s, a) => s + a.credit, 0);
  const balanced = totalDebit === totalCredit;

  return (
    <div className="space-y-6 pb-20 sm:pb-0">
      <PageHeader
        eyebrow="Settings"
        title="Opening balances — FY 2026-27"
        description="Trial balance as of 1 April 2026. Source: FY 2025-26 audit finalisation."
      />

      <div className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground">
        <Scale className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
        <span>
          Opening balances for FY 2026-27. Edit via journal entry in the accounting module.
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total debit" value={`₹ ${fmt(totalDebit)}`} icon={<Wallet />} />
        <StatCard label="Total credit" value={`₹ ${fmt(totalCredit)}`} icon={<Wallet />} />
        <StatCard
          label="Balance check"
          value={balanced ? 'Balanced' : 'Unbalanced'}
          icon={<Scale />}
          hint={balanced ? 'Debit equals credit' : 'Debit and credit differ'}
        />
      </div>

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Trial balance</CardTitle>
          <CardDescription>All amounts in Indian Rupees (₹).</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Account name</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Group</TableHead>
                <TableHead className="text-right">Debit (₹)</TableHead>
                <TableHead className="text-right">Credit (₹)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {GROUP_ORDER.map((group) =>
                ACCOUNTS.filter((a) => a.group === group).map((account) => (
                  <TableRow key={account.code}>
                    <TableCell className="font-medium text-foreground">{account.name}</TableCell>
                    <TableCell className="font-mono text-muted-foreground">
                      {account.code}
                    </TableCell>
                    <TableCell>
                      <Badge variant={GROUP_BADGE_VARIANT[group]}>{group}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                      {fmt(account.debit)}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                      {fmt(account.credit)}
                    </TableCell>
                  </TableRow>
                )),
              )}
              <TableRow className="border-t-2 border-border bg-muted/50 font-semibold hover:bg-muted/50">
                <TableCell colSpan={3}>
                  <span className="inline-flex items-center gap-2">
                    Total
                    {balanced ? (
                      <Badge variant="success">DR = CR</Badge>
                    ) : (
                      <Badge variant="destructive">Unbalanced</Badge>
                    )}
                  </span>
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  ₹ {fmt(totalDebit)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  ₹ {fmt(totalCredit)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
