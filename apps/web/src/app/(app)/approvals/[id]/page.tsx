import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { appApproval, appOrganization, appPurchaseOrder, appTask, users } from '@/db/schema';
import type { TaskAttachment } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { ADMIN_ROLES } from '@/lib/roles';
import { formatDate, formatINR } from '@/lib/utils';
import { approvePurchaseOrder, rejectPurchaseOrder } from '@/server/actions/purchase-orders';
import { approveTaskEmail, rejectTaskEmail } from '@/server/actions/tasks';
import { eq } from 'drizzle-orm';
import { ChevronLeft } from 'lucide-react';
import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

export const metadata = { title: 'Approval Detail' };
export const dynamic = 'force-dynamic';

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

function decisionBadge(decision: string) {
  if (decision === 'approved') return <Badge variant="success">Approved</Badge>;
  if (decision === 'rejected') return <Badge variant="destructive">Rejected</Badge>;
  const variant: BadgeVariant = 'warning';
  return <Badge variant={variant}>Pending</Badge>;
}

function MetaRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-foreground">{value}</span>
    </div>
  );
}

export default async function ApprovalDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const { id } = await params;

  const [approval] = await db.select().from(appApproval).where(eq(appApproval.id, id)).limit(1);

  if (!approval) notFound();

  // Load task details if this is a task approval
  let task: typeof appTask.$inferSelect | null = null;
  let taskOrg: { legalName: string } | null = null;

  if (approval.entityType === 'task') {
    const [taskRow] = await db
      .select()
      .from(appTask)
      .where(eq(appTask.id, approval.entityId))
      .limit(1);
    task = taskRow ?? null;

    if (task?.organizationId) {
      const [orgRow] = await db
        .select({ legalName: appOrganization.legalName })
        .from(appOrganization)
        .where(eq(appOrganization.id, task.organizationId))
        .limit(1);
      taskOrg = orgRow ?? null;
    }
  }

  // Load PO details if this is a PO approval
  let po: {
    id: string;
    docNumber: string;
    supplierSnapshot: unknown;
    docDate: Date;
    total: string;
  } | null = null;

  if (approval.entityType === 'purchase_order') {
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const isUuid = UUID_RE.test(approval.entityId);
    const [row] = await db
      .select({
        id: appPurchaseOrder.id,
        docNumber: appPurchaseOrder.docNumber,
        supplierSnapshot: appPurchaseOrder.supplierSnapshot,
        docDate: appPurchaseOrder.docDate,
        total: appPurchaseOrder.total,
      })
      .from(appPurchaseOrder)
      .where(
        isUuid
          ? eq(appPurchaseOrder.id, approval.entityId)
          : eq(appPurchaseOrder.docNumber, approval.entityId),
      )
      .limit(1);
    po = row ?? null;
  }

  // Load requester name
  const [requester] = await db
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, approval.requestedBy))
    .limit(1);

  const isPending = approval.decision === 'pending';
  const supplier = po?.supplierSnapshot as { legalName?: string; tradeName?: string } | null;
  const supplierName = supplier?.tradeName ?? supplier?.legalName ?? 'Unknown supplier';
  const amount = Number.parseFloat(approval.amount ?? '0');

  async function handleApprove(formData: FormData) {
    'use server';
    const poId = formData.get('poId') as string;
    await approvePurchaseOrder(poId);
    revalidatePath('/approvals');
    redirect('/approvals');
  }

  async function handleReject(formData: FormData) {
    'use server';
    const poId = formData.get('poId') as string;
    const reason = formData.get('reason') as string;
    await rejectPurchaseOrder(poId, reason || 'Rejected');
    revalidatePath('/approvals');
    redirect('/approvals');
  }

  async function handleApproveTask(formData: FormData) {
    'use server';
    const approvalId = formData.get('approvalId') as string;
    await approveTaskEmail(approvalId);
    redirect('/approvals');
  }

  async function handleRejectTask(formData: FormData) {
    'use server';
    const approvalId = formData.get('approvalId') as string;
    const reason = formData.get('reason') as string;
    await rejectTaskEmail(approvalId, reason || 'Rejected');
    redirect('/approvals');
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link href="/approvals">
          <ChevronLeft className="size-4" />
          Back to approvals
        </Link>
      </Button>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Approval request</h1>
          <p className="text-sm text-muted-foreground">
            {isPending ? 'Awaiting your decision' : 'This request has been decided'}
          </p>
        </div>
        {decisionBadge(approval.decision)}
      </div>

      {/* ── Task approval ── */}
      {approval.entityType === 'task' && task && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Task details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <MetaRow label="Organization" value={taskOrg?.legalName ?? '—'} />
              <MetaRow label="Task" value={task.title} />
              {task.description && (
                <div>
                  <p className="text-sm text-muted-foreground">Description</p>
                  <p className="mt-1 text-sm text-foreground">{task.description}</p>
                </div>
              )}
              <div>
                <p className="text-sm text-muted-foreground">Completion note</p>
                <p className="mt-1 text-sm font-medium text-foreground">
                  {task.completionNote ?? '—'}
                </p>
              </div>
              {(task.attachments as TaskAttachment[])?.length > 0 && (
                <div>
                  <p className="text-sm text-muted-foreground">Attachments</p>
                  <ul className="mt-1 space-y-1">
                    {(task.attachments as TaskAttachment[]).map((a) => (
                      <li key={a.name} className="text-xs text-primary">
                        {a.name}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <MetaRow label="Requested by" value={requester?.name ?? requester?.email ?? '—'} />
            </CardContent>
          </Card>

          {isPending && (
            <Card>
              <CardHeader>
                <CardTitle>Decision</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form action={handleApproveTask}>
                  <input type="hidden" name="approvalId" value={id} />
                  <Button type="submit" className="w-full">
                    Approve &amp; send email to client
                  </Button>
                </form>
                <form action={handleRejectTask} className="space-y-2">
                  <input type="hidden" name="approvalId" value={id} />
                  <textarea
                    name="reason"
                    placeholder="Reason for rejection (optional)"
                    rows={2}
                    className="w-full resize-none rounded-lg border border-input bg-card px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  />
                  <Button type="submit" variant="destructive" className="w-full">
                    Reject
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {!isPending && (
            <div
              className={`rounded-lg border p-4 text-sm ${
                approval.decision === 'approved'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                  : 'border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200'
              }`}
            >
              <span className="font-medium capitalize">{approval.decision}</span>
              {approval.reason && <p className="mt-1 text-xs">{approval.reason}</p>}
            </div>
          )}
        </div>
      )}

      {/* ── PO approval ── */}
      {approval.entityType !== 'task' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Purchase order</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <MetaRow
                label="Document"
                value={<span className="font-mono">{po?.docNumber ?? '—'}</span>}
              />
              <MetaRow label="Supplier" value={supplierName} />
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-muted-foreground">Amount</span>
                <span className="text-lg font-bold tabular-nums text-foreground">
                  {formatINR(amount)}
                </span>
              </div>
              <MetaRow label="Date" value={po?.docDate ? formatDate(po.docDate) : '—'} />
              <MetaRow label="Requested by" value={requester?.name ?? requester?.email ?? '—'} />
              <MetaRow label="Created" value={formatDate(approval.createdAt)} />
            </CardContent>
          </Card>

          {isPending && po && (
            <Card>
              <CardHeader>
                <CardTitle>Decision</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form action={handleApprove}>
                  <input type="hidden" name="poId" value={po.id} />
                  <Button type="submit" className="w-full">
                    Approve
                  </Button>
                </form>
                <form action={handleReject} className="space-y-2">
                  <input type="hidden" name="poId" value={po.id} />
                  <textarea
                    name="reason"
                    placeholder="Reason for rejection (optional)"
                    rows={2}
                    className="w-full resize-none rounded-lg border border-input bg-card px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  />
                  <Button type="submit" variant="destructive" className="w-full">
                    Reject
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {!isPending && (
            <div
              className={`rounded-lg border p-4 text-sm ${
                approval.decision === 'approved'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                  : 'border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200'
              }`}
            >
              <span className="font-medium capitalize">{approval.decision}</span>
              {approval.reason && <p className="mt-1 text-xs">{approval.reason}</p>}
              {approval.decidedAt && (
                <p className="mt-1 text-xs opacity-70">
                  {new Date(approval.decidedAt).toLocaleString('en-IN')}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
