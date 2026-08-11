import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import {
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { appApproval, appPurchaseOrder, appSalesDoc } from '@/db/schema';
import { auth, requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { ADMIN_ROLES } from '@/lib/roles';
import { formatDate, formatINR } from '@/lib/utils';
import { transitionStatus } from '@/server/actions/sales-docs';
import { listPendingTaskApprovals } from '@/server/queries/tasks';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { CheckSquare, FileCheck, Mail, ShoppingCart } from 'lucide-react';
import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { redirect } from 'next/navigation';

function docUrl(type: string, id: string): string {
  if (type === 'quotation') return `/sales/quotations/${id}`;
  if (type === 'proforma') return `/sales/proformas/${id}`;
  if (type === 'tax_invoice') return `/sales/invoices/${id}`;
  return `/sales/${id}`;
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  sent: 'Sent',
  accepted: 'Accepted',
  rejected: 'Rejected',
  expired: 'Expired',
  advance_received: 'Advance Received',
  submitted: 'Submitted',
  cancelled: 'Cancelled',
};

const DOC_TYPE_LABEL: Record<string, string> = {
  quotation: 'Quotation',
  proforma: 'Proforma',
  tax_invoice: 'Tax Invoice',
  credit_note: 'Credit Note',
  debit_note: 'Debit Note',
};

/** Returns the next approval status for a given (docType, currentStatus) pair. */
function nextApprovalStatus(docType: string, status: string): string | null {
  if (status === 'sent' && (docType === 'quotation' || docType === 'proforma')) {
    return 'accepted';
  }
  if (status === 'draft' && docType === 'tax_invoice') {
    return 'submitted';
  }
  return null;
}

async function approveDocument(formData: FormData) {
  'use server';
  const session = await auth();
  const orgId = session?.user?.orgId;
  if (!orgId) return;
  const id = formData.get('id') as string;
  const newStatus = formData.get('newStatus') as string;
  if (!id || !newStatus) return;
  await transitionStatus(id, newStatus as Parameters<typeof transitionStatus>[1], { orgId });
  revalidatePath('/approvals');
}

export default async function ApprovalsPage() {
  const session = await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  const taskApprovals = await listPendingTaskApprovals(orgId);

  const poApprovals = await db
    .select({
      id: appApproval.id,
      entityId: appApproval.entityId,
      amount: appApproval.amount,
      createdAt: appApproval.createdAt,
    })
    .from(appApproval)
    .where(and(eq(appApproval.entityType, 'purchase_order'), eq(appApproval.decision, 'pending')))
    .orderBy(desc(appApproval.createdAt))
    .limit(20);

  // Fetch PO details for each approval — guard against legacy rows where entityId
  // was stored as a docNumber (varchar) rather than a UUID.
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const poIds = poApprovals.map((a) => a.entityId).filter((id) => UUID_RE.test(id));
  const poDetails =
    poIds.length > 0
      ? await db
          .select({
            id: appPurchaseOrder.id,
            docNumber: appPurchaseOrder.docNumber,
            supplierSnapshot: appPurchaseOrder.supplierSnapshot,
          })
          .from(appPurchaseOrder)
          .where(inArray(appPurchaseOrder.id, poIds))
      : [];

  const poMap = new Map(poDetails.map((p) => [p.id, p]));

  const docs = await db
    .select({
      id: appSalesDoc.id,
      docNumber: appSalesDoc.docNumber,
      type: appSalesDoc.type,
      customerSnapshot: appSalesDoc.customerSnapshot,
      total: appSalesDoc.total,
      docDate: appSalesDoc.docDate,
      status: appSalesDoc.status,
    })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        inArray(appSalesDoc.status, ['sent', 'draft']),
        inArray(appSalesDoc.type, ['quotation', 'proforma', 'tax_invoice']),
      ),
    )
    .orderBy(desc(appSalesDoc.createdAt))
    .limit(50);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Workflow"
        title="Approvals queue"
        description="Quotations & proformas pending acceptance, draft tax invoices pending submission, task emails and high-value purchase orders."
      />

      {/* ── Sales document approvals ── */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <FileCheck className="size-5 text-primary" />
          <h2 className="text-lg font-semibold text-foreground">Documents pending approval</h2>
        </div>

        {docs.length === 0 ? (
          <EmptyState
            icon={<FileCheck />}
            title="Nothing pending"
            description="No documents are currently pending approval."
          />
        ) : (
          <TableCard>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Doc Number</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {docs.map((doc) => {
                  const customer = doc.customerSnapshot as {
                    legalName?: string;
                    tradeName?: string;
                  } | null;
                  const customerName = customer?.tradeName ?? customer?.legalName ?? '—';
                  const next = nextApprovalStatus(doc.type, doc.status);

                  return (
                    <TableRow key={doc.id}>
                      <TableCell className="font-mono text-xs">
                        <Link
                          href={docUrl(doc.type, doc.id)}
                          className="text-primary hover:underline"
                        >
                          {doc.docNumber}
                        </Link>
                      </TableCell>
                      <TableCell>{DOC_TYPE_LABEL[doc.type] ?? doc.type}</TableCell>
                      <TableCell className="max-w-[200px] truncate font-medium text-foreground">
                        {customerName}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatINR(doc.total)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDate(doc.docDate)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="warning">{STATUS_LABEL[doc.status] ?? doc.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {next ? (
                          <form action={approveDocument} className="flex justify-end">
                            <input type="hidden" name="id" value={doc.id} />
                            <input type="hidden" name="newStatus" value={next} />
                            <Button type="submit" size="sm">
                              {next === 'accepted' ? 'Accept' : 'Submit'}
                            </Button>
                          </form>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableCard>
        )}
      </section>

      {/* ── Task email approvals ── */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Mail className="size-5 text-primary" />
          <div>
            <h2 className="text-lg font-semibold text-foreground">Task email approvals</h2>
            <p className="text-sm text-muted-foreground">
              Team members marked tasks done and need your approval to email the client.
            </p>
          </div>
        </div>

        {taskApprovals.length === 0 ? (
          <EmptyState
            icon={<CheckSquare />}
            title="No task approvals pending"
            description="Completion emails awaiting approval will appear here."
          />
        ) : (
          <TableCard>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Task</TableHead>
                  <TableHead>Organization</TableHead>
                  <TableHead>Requested by</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {taskApprovals.map((ta) => (
                  <TableRow key={ta.approvalId}>
                    <TableCell className="max-w-[200px] truncate font-medium text-foreground">
                      {ta.taskTitle}
                    </TableCell>
                    <TableCell className="max-w-[160px] truncate">
                      {ta.orgName ?? 'Internal project'}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {ta.requestedByName ?? ta.requestedByEmail ?? '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(ta.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/approvals/${ta.approvalId}`}>Review</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableCard>
        )}
      </section>

      {/* ── Purchase order approvals ── */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <ShoppingCart className="size-5 text-primary" />
          <div>
            <h2 className="text-lg font-semibold text-foreground">Purchase order approvals</h2>
            <p className="text-sm text-muted-foreground">
              Purchase orders above ₹50,000 pending your approval.
            </p>
          </div>
        </div>

        {poApprovals.length === 0 ? (
          <EmptyState
            icon={<ShoppingCart />}
            title="No purchase orders pending"
            description="High-value purchase orders awaiting approval will appear here."
          />
        ) : (
          <TableCard>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Doc Number</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Requested</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {poApprovals.map((approval) => {
                  const poRow = poMap.get(approval.entityId);
                  const supplier = poRow?.supplierSnapshot as {
                    legalName?: string;
                    tradeName?: string;
                  } | null;
                  const supplierName = supplier?.tradeName ?? supplier?.legalName ?? '—';

                  return (
                    <TableRow key={approval.id}>
                      <TableCell className="font-mono text-xs">
                        <Link
                          href={`/purchase-orders/${approval.entityId}`}
                          className="text-primary hover:underline"
                        >
                          {poRow?.docNumber ?? approval.entityId.slice(0, 8)}
                        </Link>
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate font-medium text-foreground">
                        {supplierName}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatINR(approval.amount ?? 0)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDate(approval.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button asChild size="sm" variant="outline">
                          <a href={`/approvals/${approval.id}`}>Review</a>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableCard>
        )}
      </section>
    </div>
  );
}
