import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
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
import { importBankStatement } from '@/server/actions/bank-reconcile';
import {
  type StatementSummary,
  getBankReconcileStats,
  getStatementLines,
  listBankStatements,
} from '@/server/queries/bank-reconcile';
import { AlertCircle, CheckCircle2, FileText, Scale, Upload } from 'lucide-react';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Bank reconciliation' };
export const dynamic = 'force-dynamic';

async function handleImport(fd: FormData): Promise<void> {
  'use server';
  const result = await importBankStatement(fd);
  if (result.ok) {
    redirect(`/bank-reconcile?imported=${result.lineCount}`);
  } else {
    redirect(`/bank-reconcile?importError=${encodeURIComponent(result.error)}`);
  }
}

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

const STATUS_BADGE: Record<string, { label: string; variant: BadgeVariant }> = {
  reconciled: { label: 'Reconciled', variant: 'success' },
  unmatched: { label: 'Unmatched', variant: 'destructive' },
  pending: { label: 'Pending', variant: 'secondary' },
};

async function loadData(selectedStatementId?: string): Promise<{
  statements: StatementSummary[];
  reconciled: number;
  unmatched: number;
  balanceDiff: number;
  lines: Awaited<ReturnType<typeof getStatementLines>>;
  error?: string;
}> {
  try {
    const statements = await listBankStatements();
    const statsList = await Promise.all(statements.map((s) => getBankReconcileStats(s.id)));
    const reconciled = statsList.reduce((acc, s) => acc + s.reconciled, 0);
    const unmatched = statsList.reduce((acc, s) => acc + s.unmatched, 0);
    const balanceDiff = statsList.reduce((acc, s) => acc + s.balanceDiff, 0);
    const lines = selectedStatementId ? await getStatementLines(selectedStatementId) : [];
    return { statements, reconciled, unmatched, balanceDiff, lines };
  } catch (err) {
    return {
      statements: [],
      reconciled: 0,
      unmatched: 0,
      balanceDiff: 0,
      lines: [],
      error: err instanceof Error ? err.message : 'Failed to load data',
    };
  }
}

export default async function BankReconcilePage({
  searchParams,
}: {
  searchParams: Promise<{ statement?: string; imported?: string; importError?: string }>;
}) {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const params = await searchParams;
  const selectedId = params.statement;
  const importedCount = params.imported ? Number(params.imported) : null;
  const importError = params.importError ?? null;

  const { statements, reconciled, unmatched, balanceDiff, lines, error } =
    await loadData(selectedId);

  const selectedStatement = selectedId ? statements.find((s) => s.id === selectedId) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Treasury"
        title="Bank reconciliation"
        description="Match bank CSV statement lines against ledger entries."
        actions={
          <form action={handleImport} className="flex flex-wrap items-center gap-2">
            <input
              name="accountName"
              placeholder="Account name"
              defaultValue="Kotak Current"
              className="h-9 w-36 rounded-lg border border-input bg-card px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            />
            <label className="sr-only" htmlFor="csvFile">
              CSV file
            </label>
            <input
              id="csvFile"
              name="csvFile"
              type="file"
              accept=".csv,text/csv"
              required
              className="text-sm file:mr-2 file:rounded file:border file:bg-background file:px-2 file:py-1 file:text-sm"
            />
            <Button type="submit">
              <Upload className="size-4" />
              Import CSV
            </Button>
          </form>
        }
      />

      {importedCount !== null && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          Successfully imported {importedCount} statement lines.
        </div>
      )}
      {importError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Import failed: {importError}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          Could not load bank statements: {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Reconciled"
          value={String(reconciled)}
          icon={<CheckCircle2 />}
          hint="Matched statement lines"
        />
        <StatCard
          label="Unmatched"
          value={String(unmatched)}
          icon={<AlertCircle />}
          hint="Lines needing attention"
        />
        <StatCard
          label="Balance difference"
          value={formatINR(balanceDiff)}
          icon={<Scale />}
          hint="Across all statements"
        />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Statement list */}
        <Card>
          <CardHeader>
            <CardTitle>Imported statements</CardTitle>
          </CardHeader>
          <CardContent>
            {statements.length === 0 ? (
              <EmptyState
                className="border-0 px-2 py-8 shadow-none"
                icon={<Upload />}
                title="No statements yet"
                description="Import a bank statement CSV to begin reconciliation."
              />
            ) : (
              <ul className="divide-y divide-border">
                {statements.map((s) => (
                  <li key={s.id}>
                    <a
                      href={`/bank-reconcile?statement=${s.id}`}
                      className={`flex items-center justify-between gap-2 rounded-lg px-2 py-3 transition-colors hover:bg-accent ${
                        selectedId === s.id ? 'bg-accent' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4">
                          <FileText />
                        </span>
                        <div>
                          <p className="text-sm font-medium text-foreground">{s.accountName}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatDate(s.statementDate)} · {s.lineCount} lines
                          </p>
                        </div>
                      </div>
                      <div className="text-right text-xs text-muted-foreground">
                        <p>Open: {formatINR(s.openingBalance)}</p>
                        <p>Close: {formatINR(s.closingBalance)}</p>
                      </div>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Statement lines */}
        <Card>
          <CardHeader>
            <CardTitle>
              {selectedStatement
                ? `Lines — ${selectedStatement.accountName} (${formatDate(selectedStatement.statementDate)})`
                : 'Statement lines'}
            </CardTitle>
          </CardHeader>
          <CardContent className={selectedStatement && lines.length > 0 ? 'p-0' : undefined}>
            {!selectedStatement ? (
              <EmptyState
                className="border-0 px-2 py-8 shadow-none"
                icon={<Scale />}
                title="Select a statement"
                description="Choose an imported statement to view its lines."
              />
            ) : lines.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No lines found.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Reference</TableHead>
                    <TableHead className="text-right">Debit</TableHead>
                    <TableHead className="text-right">Credit</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map((line) => {
                    const badge = STATUS_BADGE[line.status] ?? {
                      label: 'Pending',
                      variant: 'secondary' as const,
                    };
                    return (
                      <TableRow key={line.id}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {formatDate(line.txnDate)}
                        </TableCell>
                        <TableCell
                          className="max-w-[160px] truncate text-xs"
                          title={line.description}
                        >
                          {line.description}
                        </TableCell>
                        <TableCell
                          className="max-w-[120px] truncate font-mono text-xs text-muted-foreground"
                          title={line.reference ?? undefined}
                        >
                          {line.reference ?? '—'}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums text-destructive">
                          {line.debitAmount > 0 ? formatINR(line.debitAmount) : '—'}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums text-emerald-600 dark:text-emerald-400">
                          {line.creditAmount > 0 ? formatINR(line.creditAmount) : '—'}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatINR(line.balance)}
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="rounded-lg border border-border/70 bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">Supported format:</span> Kotak current account
        statement CSV — both the detailed export (Sl. No. | Transaction Date | Value Date |
        Description | Chq/Ref No. | Amount | Dr/Cr | Balance) and a simple Date | Description |
        Debit | Credit | Balance layout.
      </div>
    </div>
  );
}
