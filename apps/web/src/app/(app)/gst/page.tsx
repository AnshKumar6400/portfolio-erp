import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { appSalesDoc } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { ADMIN_ROLES } from '@/lib/roles';
import { formatINR } from '@/lib/utils';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { Download, FileText, Landmark, Receipt, Scale } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'GST Returns' };

// ---------- helpers ----------

function currentFy(): string {
  const now = new Date();
  const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${fyStart}-${String(fyStart + 1).slice(-2)}`;
}

const inr = (value: number): string => formatINR(value);

// ---------- data ----------

interface GstrSummary {
  cgst: number;
  sgst: number;
  igst: number;
  subtotal: number;
  count: number;
}

const ZERO: GstrSummary = { cgst: 0, sgst: 0, igst: 0, subtotal: 0, count: 0 };

const FALLBACK = [{ cgst: '0', sgst: '0', igst: '0', subtotal: '0', total: '0', count: '0' }];

function parseRow(
  rows: { cgst: string; sgst: string; igst: string; subtotal: string; count: string }[],
): GstrSummary {
  const r = rows[0];
  if (!r) return ZERO;
  return {
    cgst: Number.parseFloat(r.cgst) || 0,
    sgst: Number.parseFloat(r.sgst) || 0,
    igst: Number.parseFloat(r.igst) || 0,
    subtotal: Number.parseFloat(r.subtotal) || 0,
    count: Number.parseInt(r.count, 10) || 0,
  };
}

async function fetchGstr1(
  orgId: string,
  fy: string,
): Promise<{ all: GstrSummary; b2b: GstrSummary; b2c: GstrSummary }> {
  const selectShape = {
    cgst: sql<string>`coalesce(sum(${appSalesDoc.cgst}), 0)`,
    sgst: sql<string>`coalesce(sum(${appSalesDoc.sgst}), 0)`,
    igst: sql<string>`coalesce(sum(${appSalesDoc.igst}), 0)`,
    subtotal: sql<string>`coalesce(sum(${appSalesDoc.subtotal}), 0)`,
    total: sql<string>`coalesce(sum(${appSalesDoc.total}), 0)`,
    count: sql<string>`count(*)`,
  };

  const base = and(
    eq(appSalesDoc.orgId, orgId),
    eq(appSalesDoc.type, 'tax_invoice'),
    inArray(appSalesDoc.status, ['submitted']),
    eq(appSalesDoc.fy, fy),
  );

  try {
    const [allRows, b2bRows, b2cRows] = await Promise.all([
      db
        .select(selectShape)
        .from(appSalesDoc)
        .where(base)
        .catch(() => FALLBACK),
      db
        .select(selectShape)
        .from(appSalesDoc)
        .where(and(base, isNotNull(sql`${appSalesDoc.customerSnapshot}->>'gstin'`)))
        .catch(() => FALLBACK),
      db
        .select(selectShape)
        .from(appSalesDoc)
        .where(and(base, isNull(sql`${appSalesDoc.customerSnapshot}->>'gstin'`)))
        .catch(() => FALLBACK),
    ]);

    return {
      all: parseRow(allRows as Parameters<typeof parseRow>[0]),
      b2b: parseRow(b2bRows as Parameters<typeof parseRow>[0]),
      b2c: parseRow(b2cRows as Parameters<typeof parseRow>[0]),
    };
  } catch {
    return { all: ZERO, b2b: ZERO, b2c: ZERO };
  }
}

// ---------- sub-components ----------

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums text-foreground">{value}</span>
    </div>
  );
}

// ---------- page ----------

export default async function GstPage() {
  const session = await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  const fy = currentFy();
  const { all, b2b, b2c } = await fetchGstr1(orgId, fy);

  const liability = all.cgst + all.sgst + all.igst;
  const itcClaimed = 0;
  const netPayable = liability - itcClaimed;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Compliance"
        title="GST returns"
        description="Outward and inward supply summaries for the current financial year."
        actions={
          <div className="flex items-center gap-2">
            <Badge variant="info">FY {fy}</Badge>
            <Link
              href={`/api/gst/export?fy=${fy}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium transition-colors hover:bg-muted"
            >
              <Download className="size-4" />
              Download CSV
            </Link>
          </div>
        }
      />

      {/* Headline figures */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Taxable value"
          value={inr(all.subtotal)}
          icon={<Receipt />}
          hint={`${all.count} submitted invoice${all.count === 1 ? '' : 's'}`}
        />
        <StatCard
          label="Total liability"
          value={inr(liability)}
          icon={<Landmark />}
          hint="CGST + SGST + IGST"
        />
        <StatCard
          label="ITC claimed"
          value={inr(itcClaimed)}
          icon={<FileText />}
          hint="AP module not yet live"
        />
        <StatCard
          label="Net payable"
          value={inr(netPayable)}
          icon={<Scale />}
          hint="Liability less ITC"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* GSTR-1 */}
        <Card>
          <CardHeader>
            <CardTitle>GSTR-1 — Outward supplies</CardTitle>
            <p className="text-sm text-muted-foreground">
              {all.count} submitted tax invoice{all.count === 1 ? '' : 's'} this FY
            </p>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            <div className="pb-2">
              <StatRow label="Taxable value" value={inr(all.subtotal)} />
              <StatRow label="CGST" value={inr(all.cgst)} />
              <StatRow label="SGST" value={inr(all.sgst)} />
              <StatRow label="IGST" value={inr(all.igst)} />
            </div>
            <div className="pt-2">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                B2B (registered)
              </p>
              <StatRow label="Invoices" value={String(b2b.count)} />
              <StatRow label="Taxable" value={inr(b2b.subtotal)} />
              <StatRow label="Total GST" value={inr(b2b.cgst + b2b.sgst + b2b.igst)} />
            </div>
            <div className="pt-2">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                B2C (unregistered)
              </p>
              <StatRow label="Invoices" value={String(b2c.count)} />
              <StatRow label="Taxable" value={inr(b2c.subtotal)} />
              <StatRow label="Total GST" value={inr(b2c.cgst + b2c.sgst + b2c.igst)} />
            </div>
          </CardContent>
        </Card>

        {/* GSTR-3B */}
        <Card>
          <CardHeader>
            <CardTitle>GSTR-3B — Summary return</CardTitle>
            <p className="text-sm text-muted-foreground">
              Monthly summary of outward and inward supplies
            </p>
          </CardHeader>
          <CardContent>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Tax liability
            </p>
            <StatRow label="CGST" value={inr(all.cgst)} />
            <StatRow label="SGST" value={inr(all.sgst)} />
            <StatRow label="IGST" value={inr(all.igst)} />
            <div className="flex items-center justify-between border-t border-border pt-2 text-sm font-semibold text-foreground">
              <span>Total liability</span>
              <span className="tabular-nums">{inr(liability)}</span>
            </div>

            <div className="pt-4">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Input tax credit
              </p>
              <StatRow label="ITC claimed" value={inr(itcClaimed)} />
              <p className="mt-1 text-xs text-muted-foreground">
                AP module not yet live — ITC is ₹0.
              </p>
            </div>

            <div className="mt-3 flex items-center justify-between rounded-lg bg-primary/5 px-3 py-2.5 text-sm font-semibold">
              <span className="text-foreground">Net payable</span>
              <span className="tabular-nums text-primary">{inr(netPayable)}</span>
            </div>
          </CardContent>
        </Card>

        {/* GSTR-2B */}
        <Card>
          <CardHeader>
            <CardTitle>GSTR-2B — Inward supplies</CardTitle>
            <p className="text-sm text-muted-foreground">Auto-drafted ITC from vendor invoices</p>
          </CardHeader>
          <CardContent>
            <EmptyState
              className="border-0 px-2 py-8 shadow-none"
              icon={<FileText />}
              title="No AP data yet"
              description="Vendor bills module required to populate GSTR-2B inward supplies."
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
