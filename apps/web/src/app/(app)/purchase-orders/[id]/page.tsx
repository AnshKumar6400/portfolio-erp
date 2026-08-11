import { PoActions } from '@/components/purchase-orders/PoActions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { formatDate } from '@/lib/utils';
import { cancelPurchaseOrder } from '@/server/actions/purchase-orders';
import { getPurchaseOrderById } from '@/server/queries/purchase-orders';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

export const metadata = { title: 'Purchase order' };

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  draft: 'secondary',
  sent: 'info',
  approved: 'success',
  partially_received: 'warning',
  received: 'success',
  cancelled: 'destructive',
};

type PageProps = { params: Promise<{ id: string }> };

export default async function PurchaseOrderDetailPage({ params }: PageProps) {
  await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/purchase-orders'));
  const { id } = await params;

  const po = await getPurchaseOrderById(id).catch(() => null);
  if (!po) notFound();

  const canCancel = po.status !== 'cancelled' && po.status !== 'received';
  const canCreateBill = po.status !== 'cancelled';
  const canReceive = po.status === 'approved' || po.status === 'partially_received';

  async function handleCancel() {
    'use server';
    const result = await cancelPurchaseOrder(id);
    if (!result.ok) {
      redirect(`/purchase-orders/${id}?error=${encodeURIComponent(result.error ?? 'failed')}`);
    }
    redirect(`/purchase-orders/${id}`);
  }

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link href="/purchase-orders">
          <ChevronLeft className="size-4" />
          Back to purchase orders
        </Link>
      </Button>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-bold tracking-tight text-foreground">
              {po.docNumber}
            </h1>
            <Badge variant={STATUS_VARIANT[po.status] ?? 'secondary'}>{po.status}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {po.supplierName} · {formatDate(po.docDate)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canReceive && (
            <Button asChild>
              <Link href={`/purchase-orders/${id}/grn/new`}>Receive goods</Link>
            </Button>
          )}
          {canCreateBill && (
            <Button asChild variant="outline">
              <Link href={`/vendor-bills/new?fromPo=${id}`}>Create Vendor Bill</Link>
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="pt-6">
          <PoActions poId={id} />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Line items</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>HSN/SAC</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {po.lines.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="text-muted-foreground">{l.position}</TableCell>
                    <TableCell className="font-medium text-foreground">{l.description}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {l.hsnSac}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{l.qty}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div>
                <p className="text-muted-foreground">Supplier</p>
                <p className="font-medium text-foreground">{po.supplierName}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Document date</p>
                <p className="font-medium text-foreground">{formatDate(po.docDate)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Expected delivery</p>
                <p className="font-medium text-foreground">
                  {po.expectedDeliveryDate ? formatDate(po.expectedDeliveryDate) : '—'}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Created</p>
                <p className="font-medium text-foreground">{formatDate(po.createdAt)}</p>
              </div>
              {po.notes && (
                <div>
                  <p className="text-muted-foreground">Notes</p>
                  <p className="font-medium whitespace-pre-wrap text-foreground">{po.notes}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {canCancel && (
            <Card>
              <CardHeader>
                <CardTitle>Actions</CardTitle>
              </CardHeader>
              <CardContent>
                <form action={handleCancel}>
                  <Button type="submit" variant="destructive" className="w-full">
                    Cancel PO
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
