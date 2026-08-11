import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { StatCard } from '@/components/ui/stat-card';
import {
  appCustomerPayment,
  appDeliverable,
  appOrganization,
  appProject,
  appSalesDoc,
} from '@/db/schema';
import { auth } from '@/lib/auth';
import { getVerifiedCustomerPortalContact } from '@/lib/customer-portal';
import { db } from '@/lib/db';
import { generateDocActionToken } from '@/lib/doc-action-token';
import { env } from '@/lib/env';
import { and, desc, eq } from 'drizzle-orm';
import { Download, FileDown, FileText, Inbox, Landmark, Receipt, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { acceptQuotation, rejectQuotation } from './actions';

export const metadata: Metadata = { title: 'My Orders — Rapid Circuitry' };

const INR = (n: number | string) =>
  Number(n).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const fmt = (d: Date | null) =>
  d
    ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';

type BadgeVariant =
  | 'default'
  | 'success'
  | 'warning'
  | 'info'
  | 'secondary'
  | 'destructive'
  | 'outline';

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  draft: 'secondary',
  sent: 'info',
  accepted: 'success',
  rejected: 'destructive',
  expired: 'warning',
  advance_received: 'info',
  submitted: 'info',
  cancelled: 'secondary',
  paid: 'success',
};

const STATUS_LABEL: Record<string, string> = {
  draft: 'Pending',
  sent: 'Sent',
  accepted: 'Accepted',
  rejected: 'Rejected',
  expired: 'Expired',
  advance_received: 'Advance Paid',
  submitted: 'Invoiced',
  cancelled: 'Cancelled',
  paid: 'Paid',
};

/**
 * Effective display status: when a doc is fully paid, show "Paid" regardless of
 * the underlying workflow status (advance_received / submitted / sent), so the
 * customer never sees "Advance Paid" on something they cleared in full.
 */
function effectiveStatus(status: string, total: string | number, paid: number): string {
  const due = Number(total) - paid;
  if (paid > 0 && due <= 0.01 && !['cancelled', 'rejected', 'expired'].includes(status)) {
    return 'paid';
  }
  return status;
}

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'quotations', label: 'Quotations' },
  { key: 'proformas', label: 'Proformas' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'payments', label: 'Payments' },
  { key: 'documents', label: 'Documents' },
] as const;

type Tab = (typeof TABS)[number]['key'];

export default async function CustomerPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  if (session.user.role !== 'client') redirect('/dashboard');

  const email = session.user.email;
  if (!email) {
    return (
      <div className="py-16 text-center text-muted-foreground">
        No email on account. Contact Rapid Circuitry.
      </div>
    );
  }

  const contact = await getVerifiedCustomerPortalContact(session.user);
  if (!contact) {
    return <NoRecords email={email} />;
  }
  const orgId = contact.orgId;

  const [organization] = await db
    .select({
      id: appOrganization.id,
      legalName: appOrganization.legalName,
      tradeName: appOrganization.tradeName,
    })
    .from(appOrganization)
    .where(and(eq(appOrganization.id, contact.organizationId), eq(appOrganization.orgId, orgId)))
    .limit(1);

  if (!organization) {
    return <NoRecords email={email} />;
  }

  const { tab: tabParam = 'overview' } = await searchParams;
  const tab = (TABS.map((t) => t.key) as string[]).includes(tabParam)
    ? (tabParam as Tab)
    : 'overview';

  const docs = await db
    .select({
      id: appSalesDoc.id,
      type: appSalesDoc.type,
      docNumber: appSalesDoc.docNumber,
      docDate: appSalesDoc.docDate,
      total: appSalesDoc.total,
      status: appSalesDoc.status,
      validUntil: appSalesDoc.validUntil,
    })
    .from(appSalesDoc)
    .where(and(eq(appSalesDoc.organizationId, organization.id), eq(appSalesDoc.orgId, orgId)))
    .orderBy(desc(appSalesDoc.docDate));

  // Batch-fetch paid amounts for proformas and invoices
  const proformaAndInvoiceIds = docs
    .filter((d) => d.type === 'proforma' || d.type === 'tax_invoice')
    .map((d) => d.id);

  let paidByDoc: Map<string, number> = new Map();
  if (proformaAndInvoiceIds.length > 0) {
    try {
      const { getPaidAmounts } = await import('@/server/queries/sales-docs');
      paidByDoc = await getPaidAmounts(proformaAndInvoiceIds, orgId);
    } catch {
      /* ignore — show no payment info if query fails */
    }
  }

  const deliverables =
    tab === 'documents'
      ? await db
          .select({
            id: appDeliverable.id,
            title: appDeliverable.title,
            kind: appDeliverable.kind,
            fileName: appDeliverable.fileName,
            fileSize: appDeliverable.fileSize,
            status: appDeliverable.status,
            createdAt: appDeliverable.createdAt,
            projectName: appProject.name,
            projectCode: appProject.code,
          })
          .from(appDeliverable)
          .innerJoin(appProject, eq(appProject.id, appDeliverable.projectId))
          .where(
            and(
              eq(appProject.organizationId, organization.id),
              eq(appDeliverable.clientVisible, true),
              eq(appDeliverable.orgId, orgId),
            ),
          )
          .orderBy(desc(appDeliverable.createdAt))
      : [];

  const displayName = organization.tradeName ?? organization.legalName;

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="space-y-1.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-primary">Client portal</p>
        <h1 className="text-2xl font-bold tracking-tight">{displayName}</h1>
        <p className="text-sm text-muted-foreground">{email}</p>
      </header>

      {/* Tab bar */}
      <nav className="flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/portal/customer?tab=${t.key}`}
            className={
              tab === t.key
                ? '-mb-px whitespace-nowrap border-b-2 border-primary px-4 py-2.5 text-sm font-semibold text-primary'
                : 'whitespace-nowrap px-4 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground'
            }
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {/* Tab content */}
      {tab === 'overview' && <OverviewTab docs={docs} paidByDoc={paidByDoc} />}
      {tab === 'quotations' && <QuotationsTab docs={docs.filter((d) => d.type === 'quotation')} />}
      {tab === 'proformas' && (
        <ProformasTab docs={docs.filter((d) => d.type === 'proforma')} paidByDoc={paidByDoc} />
      )}
      {tab === 'invoices' && (
        <InvoicesTab
          docs={docs.filter((d) => d.type === 'tax_invoice' || d.type === 'credit_note')}
          paidByDoc={paidByDoc}
        />
      )}
      {tab === 'payments' && <PaymentsTab organizationId={organization.id} />}
      {tab === 'documents' && <DocumentsTab deliverables={deliverables} />}
    </div>
  );
}

// ── Types ────────────────────────────────────────────────────────────────────

type DocRow = {
  id: string;
  type: string;
  docNumber: string;
  docDate: Date | null;
  total: string;
  status: string;
  validUntil: Date | null;
};

// ── Overview ─────────────────────────────────────────────────────────────────

function OverviewTab({ docs, paidByDoc }: { docs: DocRow[]; paidByDoc: Map<string, number> }) {
  const quotations = docs.filter((d) => d.type === 'quotation');
  const proformas = docs.filter((d) => d.type === 'proforma');
  const invoices = docs.filter((d) => d.type === 'tax_invoice');

  const openQuotes = quotations.filter((d) => ['draft', 'sent'].includes(d.status)).length;
  // Proformas with remaining balance (not fully paid)
  const pendingPayment = proformas.filter((d) => {
    const paid = paidByDoc.get(d.id) ?? 0;
    const due = Math.max(0, Number(d.total) - paid);
    return !['cancelled'].includes(d.status) && due > 0;
  }).length;
  const totalSpent = invoices.reduce((s, d) => s + Number(d.total), 0);
  const recent = docs.slice(0, 6);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Open Quotations"
          value={String(openQuotes)}
          hint="awaiting your response"
          icon={<FileText />}
        />
        <StatCard
          label="Pending Payments"
          value={String(pendingPayment)}
          hint="proformas due"
          icon={<Wallet />}
        />
        <StatCard
          label="Invoices"
          value={String(invoices.length)}
          hint="tax invoices issued"
          icon={<Receipt />}
        />
        <StatCard
          label="Total Billed"
          value={INR(totalSpent)}
          hint="all time"
          icon={<Landmark />}
        />
      </div>

      <Section title="Recent Activity">
        {recent.length === 0 ? (
          <Empty msg="No documents yet." />
        ) : (
          <DocTable docs={recent} showType />
        )}
      </Section>
    </div>
  );
}

// ── Quotations ───────────────────────────────────────────────────────────────

function QuotationsTab({ docs }: { docs: DocRow[] }) {
  if (docs.length === 0) return <Empty msg="No quotations found." />;
  const actionable = docs.filter((d) => ['draft', 'sent'].includes(d.status));
  const past = docs.filter((d) => !['draft', 'sent'].includes(d.status));

  return (
    <div className="space-y-5">
      {actionable.length > 0 && (
        <Section title="Awaiting your response" badge={actionable.length}>
          <div className="divide-y divide-border">
            {actionable.map((doc) => (
              <div key={doc.id} className="flex items-center justify-between py-3 px-4 gap-4">
                <div className="min-w-0">
                  <p className="font-mono text-sm font-semibold">{doc.docNumber}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Issued {fmt(doc.docDate)}
                    {doc.validUntil ? ` · Valid until ${fmt(doc.validUntil)}` : ''}
                  </p>
                </div>
                <p className="font-semibold shrink-0">{INR(doc.total)}</p>
                <div className="flex gap-2 shrink-0">
                  <form action={acceptQuotation.bind(null, doc.id)}>
                    <button
                      type="submit"
                      className="rounded-md bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                    >
                      Accept
                    </button>
                  </form>
                  <form action={rejectQuotation.bind(null, doc.id)}>
                    <button
                      type="submit"
                      className="rounded-md border border-border px-3.5 py-1.5 text-xs font-semibold transition-colors hover:bg-muted"
                    >
                      Decline
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}
      {past.length > 0 && (
        <Section title="History">
          <DocTable docs={past} />
        </Section>
      )}
    </div>
  );
}

// ── Proformas ────────────────────────────────────────────────────────────────

function ProformasTab({ docs, paidByDoc }: { docs: DocRow[]; paidByDoc: Map<string, number> }) {
  if (docs.length === 0) return <Empty msg="No proforma invoices found." />;

  const appUrl = env.NEXT_PUBLIC_APP_URL;

  // Pending: not cancelled, and still has balance due
  const pending = docs.filter((d) => {
    if (d.status === 'cancelled') return false;
    const paid = paidByDoc.get(d.id) ?? 0;
    const due = Math.max(0, Number(d.total) - paid);
    return due > 0;
  });
  const done = docs.filter((d) => {
    if (d.status === 'cancelled') return true;
    const paid = paidByDoc.get(d.id) ?? 0;
    const due = Math.max(0, Number(d.total) - paid);
    return due <= 0;
  });

  return (
    <div className="space-y-5">
      {pending.length > 0 && (
        <Section title="Payment due" badge={pending.length}>
          <div className="divide-y divide-border">
            {pending.map((doc) => {
              const paid = paidByDoc.get(doc.id) ?? 0;
              const due = Math.max(0, Math.round((Number(doc.total) - paid) * 100) / 100);
              const token = generateDocActionToken(doc.id, 'pay', 30);
              const payUrl = `${appUrl}/pay?token=${token}`;
              return (
                <div
                  key={doc.id}
                  className="flex items-center justify-between py-3 px-4 gap-4 flex-wrap"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold">{doc.docNumber}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Issued {fmt(doc.docDate)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end text-sm shrink-0">
                    <span className="text-muted-foreground">
                      Total: <span className="font-medium text-foreground">{INR(doc.total)}</span>
                    </span>
                    {paid > 0 && (
                      <span className="text-muted-foreground">
                        Paid: <span className="font-medium text-foreground">{INR(paid)}</span>
                      </span>
                    )}
                    <span className="font-semibold">Due: {INR(due)}</span>
                  </div>
                  <a
                    href={payUrl}
                    className="shrink-0 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-card transition-opacity hover:opacity-90"
                  >
                    Pay {INR(due)}
                  </a>
                </div>
              );
            })}
          </div>
        </Section>
      )}
      {done.length > 0 && (
        <Section title="Completed">
          <DocTable docs={done} paidByDoc={paidByDoc} />
        </Section>
      )}
    </div>
  );
}

// ── Invoices ─────────────────────────────────────────────────────────────────

function InvoicesTab({ docs, paidByDoc }: { docs: DocRow[]; paidByDoc: Map<string, number> }) {
  if (docs.length === 0) return <Empty msg="No tax invoices yet." />;

  return (
    <Section title={`${docs.length} invoice${docs.length !== 1 ? 's' : ''}`}>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border">
            <Th>Document #</Th>
            <Th>Date</Th>
            <Th right>Amount</Th>
            <Th right>Due</Th>
            <Th right>Status</Th>
            <Th right>PDF</Th>
          </tr>
        </thead>
        <tbody>
          {docs.map((doc) => {
            const paid = paidByDoc.get(doc.id) ?? 0;
            const due = Math.max(0, Math.round((Number(doc.total) - paid) * 100) / 100);
            const isFullyPaid = paid > 0 && due <= 0;
            return (
              <tr key={doc.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                <Td mono>{doc.docNumber}</Td>
                <Td muted>{fmt(doc.docDate)}</Td>
                <Td right bold>
                  {INR(doc.total)}
                </Td>
                <Td right>
                  {isFullyPaid ? (
                    <Badge variant="success">Paid</Badge>
                  ) : paid > 0 ? (
                    <span className="font-medium">{INR(due)}</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </Td>
                <Td right>
                  <StatusBadge status={effectiveStatus(doc.status, doc.total, paid)} />
                </Td>
                <Td right>
                  {doc.type === 'tax_invoice' && (
                    <a
                      href={`/api/portal/invoice/${doc.id}/pdf`}
                      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium transition-colors hover:bg-muted"
                      download
                    >
                      <Download className="size-3" />
                      PDF
                    </a>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Section>
  );
}

// ── Payments ─────────────────────────────────────────────────────────────────

async function PaymentsTab({ organizationId }: { organizationId: string }) {
  const payments = await db
    .select({
      id: appCustomerPayment.id,
      paymentDate: appCustomerPayment.paymentDate,
      paymentMethod: appCustomerPayment.paymentMethod,
      razorpayPaymentId: appCustomerPayment.razorpayPaymentId,
      amount: appCustomerPayment.amount,
      createdAt: appCustomerPayment.createdAt,
    })
    .from(appCustomerPayment)
    .where(eq(appCustomerPayment.organizationId, organizationId))
    .orderBy(desc(appCustomerPayment.createdAt));

  if (payments.length === 0) {
    return <Empty msg="No payments recorded yet. Use the Proformas tab to make a payment." />;
  }

  const totalPaid = payments.reduce((s, p) => s + Number(p.amount), 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard
          label="Payments Made"
          value={String(payments.length)}
          hint="total transactions"
          icon={<Receipt />}
        />
        <StatCard label="Total Paid" value={INR(totalPaid)} hint="all time" icon={<Wallet />} />
      </div>

      <Section title="Payment history">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <Th>Date</Th>
              <Th>Reference</Th>
              <Th>Method</Th>
              <Th right>Amount</Th>
              <Th right>Status</Th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                <Td muted>{fmt(p.paymentDate)}</Td>
                <Td mono>{p.razorpayPaymentId ?? '—'}</Td>
                <Td muted>{p.paymentMethod ?? 'Online'}</Td>
                <Td right bold>
                  {INR(p.amount)}
                </Td>
                <Td right>
                  <StatusBadge status="advance_received" />
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

// ── Shared UI components ──────────────────────────────────────────────────────

function NoRecords({ email }: { email: string }) {
  return (
    <EmptyState
      icon={<Inbox />}
      title="No records found"
      description={
        <>
          No documents linked to <strong className="text-foreground">{email}</strong>.
        </>
      }
      action={
        <a
          href="mailto:accounts@rapidcircuitry.com"
          className="text-sm font-semibold text-primary hover:underline"
        >
          Contact accounts@rapidcircuitry.com
        </a>
      }
    />
  );
}

function Section({
  title,
  badge,
  children,
}: { title: string; badge?: number; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <span className="text-sm font-semibold">{title}</span>
        {badge !== undefined && (
          <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-bold text-primary">
            {badge}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

function DocTable({
  docs,
  showType,
  paidByDoc,
}: { docs: DocRow[]; showType?: boolean; paidByDoc?: Map<string, number> }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-border">
          {showType && <Th>Type</Th>}
          <Th>Document #</Th>
          <Th>Date</Th>
          <Th right>Amount</Th>
          <Th right>Status</Th>
        </tr>
      </thead>
      <tbody>
        {docs.map((doc) => (
          <tr key={doc.id} className="border-b border-border last:border-0 hover:bg-muted/30">
            {showType && (
              <Td muted>
                {doc.type === 'tax_invoice'
                  ? 'Invoice'
                  : doc.type === 'proforma'
                    ? 'Proforma'
                    : 'Quotation'}
              </Td>
            )}
            <Td mono>{doc.docNumber}</Td>
            <Td muted>{fmt(doc.docDate)}</Td>
            <Td right bold>
              {INR(doc.total)}
            </Td>
            <Td right>
              <StatusBadge
                status={effectiveStatus(doc.status, doc.total, paidByDoc?.get(doc.id) ?? 0)}
              />
            </Td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={STATUS_VARIANT[status] ?? 'secondary'}>{STATUS_LABEL[status] ?? status}</Badge>
  );
}

function Th({ children, right }: { children?: React.ReactNode; right?: boolean }) {
  return (
    <th
      className={`px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground ${right ? 'text-right' : 'text-left'}`}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  right,
  bold,
  mono,
  muted,
}: {
  children?: React.ReactNode;
  right?: boolean;
  bold?: boolean;
  mono?: boolean;
  muted?: boolean;
}) {
  return (
    <td
      className={`px-4 py-3 ${right ? 'text-right tabular-nums' : ''} ${bold ? 'font-semibold' : ''} ${mono ? 'font-mono text-xs' : 'text-sm'} ${muted ? 'text-muted-foreground' : ''}`}
    >
      {children}
    </td>
  );
}

function Empty({ msg }: { msg: string }) {
  return <p className="px-4 py-10 text-center text-sm text-muted-foreground">{msg}</p>;
}

// ── Documents ─────────────────────────────────────────────────────────────────

type DeliverableRow = {
  id: string;
  title: string;
  kind: string;
  fileName: string;
  fileSize: number | null;
  status: string;
  createdAt: Date;
  projectName: string;
  projectCode: string;
};

function DocumentsTab({ deliverables }: { deliverables: DeliverableRow[] }) {
  if (deliverables.length === 0) {
    return <Empty msg="No documents shared yet. Your project manager will add them here." />;
  }

  function fmtSize(bytes: number | null): string {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return (
    <Section title={`${deliverables.length} document${deliverables.length !== 1 ? 's' : ''}`}>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border">
            <Th>Title</Th>
            <Th>Project</Th>
            <Th>Type</Th>
            <Th>Size</Th>
            <Th>Date</Th>
            <Th right>Download</Th>
          </tr>
        </thead>
        <tbody>
          {deliverables.map((d) => (
            <tr key={d.id} className="border-b border-border last:border-0 hover:bg-muted/30">
              <Td>{d.title}</Td>
              <Td muted>
                <span className="font-mono text-xs">{d.projectCode}</span>{' '}
                <span className="text-muted-foreground">{d.projectName}</span>
              </Td>
              <Td muted>{d.kind}</Td>
              <Td muted>{fmtSize(d.fileSize)}</Td>
              <Td muted>{fmt(d.createdAt)}</Td>
              <Td right>
                <a
                  href={`/api/deliverables/${d.id}/download`}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium transition-colors hover:bg-muted"
                  download={d.fileName}
                >
                  <FileDown className="size-3" />
                  Download
                </a>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}
