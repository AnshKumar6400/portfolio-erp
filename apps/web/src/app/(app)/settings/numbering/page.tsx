import {
  EmptyState,
  PageHeader,
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { ADMIN_ROLES } from '@/lib/roles';
import { listSequences } from '@/server/queries/document-sequence';
import { Hash } from 'lucide-react';
import { redirect } from 'next/navigation';
import { NumberingForm } from './_NumberingForm';

export const metadata = { title: 'Document numbering' };
export const dynamic = 'force-dynamic';

const CURRENT_FY = '2026-27';

export default async function NumberingPage() {
  const session = await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  const rows = await listSequences(orgId, CURRENT_FY);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Settings"
        title="Document numbering"
        description={
          <>
            Sales documents use{' '}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
              {'{prefix}/{initials}/{fy2}/{mon}/{seq:000}'}
            </code>{' '}
            (e.g. <span className="font-mono">RC/UB/26/Jun/001</span>) and reset per client per
            month. Other series use{' '}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
              {'{prefix}/{fy}/{seq:0Nd}'}
            </code>
            . Showing FY <span className="font-mono">{CURRENT_FY}</span>.
          </>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<Hash />}
          title="No sequences allocated yet"
          description="Series are created automatically when the first document is issued."
        />
      ) : (
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Document type</TableHead>
                <TableHead>FY</TableHead>
                <TableHead>Client</TableHead>
                <TableHead className="text-right">Month</TableHead>
                <TableHead>Prefix</TableHead>
                <TableHead className="text-right">Next seq</TableHead>
                <TableHead className="text-right">Padding</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const scoped = r.periodMonth > 0;
                return (
                  <TableRow key={`${r.docType}-${r.fy}-${r.clientCode}-${r.periodMonth}`}>
                    <TableCell className="font-medium text-foreground">{r.docType}</TableCell>
                    <TableCell className="font-mono">{r.fy}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {scoped ? r.clientCode : '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {scoped ? r.periodMonth : '—'}
                    </TableCell>
                    <TableCell className="font-mono">{r.prefix}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{r.nextSeq}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.padding}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableCard>
      )}

      <NumberingForm rows={rows} orgId={orgId} fy={CURRENT_FY} />
    </div>
  );
}
