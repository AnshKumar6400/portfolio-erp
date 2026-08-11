import { DeliveryActions } from '@/components/deliveries/DeliveryActions';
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
import { getDeliveryById } from '@/server/queries/deliveries';
import { ArrowDownLeft, ArrowUpRight, ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

export const metadata = { title: 'Delivery' };

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  draft: 'secondary',
  dispatched: 'info',
  delivered: 'success',
  cancelled: 'destructive',
};

type PageProps = { params: Promise<{ id: string }> };

export default async function DeliveryDetailPage({ params }: PageProps) {
  await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/deliveries'));
  const { id } = await params;

  const delivery = await getDeliveryById(id).catch(() => null);
  if (!delivery) notFound();

  const refHref = delivery.refDocType === 'sales_doc' ? '/sales/invoices' : '/purchase-orders';

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link href="/deliveries">
          <ChevronLeft className="size-4" />
          Back to deliveries
        </Link>
      </Button>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-bold tracking-tight text-foreground">
              {delivery.docNumber ?? 'Inbound Receipt'}
            </h1>
            <Badge variant={STATUS_VARIANT[delivery.status] ?? 'secondary'}>
              {delivery.status}
            </Badge>
          </div>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            {delivery.direction === 'outbound' ? (
              <ArrowUpRight className="size-4 text-primary" />
            ) : (
              <ArrowDownLeft className="size-4 text-amber-600" />
            )}
            {delivery.direction === 'outbound' ? 'Outbound' : 'Inbound'} · {delivery.toFromName} ·{' '}
            {formatDate(delivery.docDate)}
          </p>
        </div>
      </div>

      {/* Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Actions</CardTitle>
        </CardHeader>
        <CardContent>
          <DeliveryActions
            deliveryId={id}
            direction={delivery.direction}
            status={delivery.status}
            docNumber={delivery.docNumber}
          />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Line items */}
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
                  <TableHead>Unit</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {delivery.lines.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="text-muted-foreground">{l.position}</TableCell>
                    <TableCell className="font-medium text-foreground">{l.description}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {l.hsnSac}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{l.qty}</TableCell>
                    <TableCell className="text-muted-foreground">{l.unit}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {l.rate !== null
                        ? l.rate.toLocaleString('en-IN', { minimumFractionDigits: 2 })
                        : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Side meta panel */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div>
                <p className="text-muted-foreground">
                  {delivery.direction === 'outbound' ? 'Customer' : 'Supplier'}
                </p>
                <p className="font-medium text-foreground">{delivery.toFromName}</p>
                {delivery.toFromAddress && (
                  <p className="text-xs text-muted-foreground">{delivery.toFromAddress}</p>
                )}
              </div>
              <div>
                <p className="text-muted-foreground">Linked document</p>
                <Link href={refHref} className="font-mono font-medium text-primary hover:underline">
                  {delivery.refDocNumber ?? '—'}
                </Link>
              </div>
              <div>
                <p className="text-muted-foreground">Challan date</p>
                <p className="font-medium text-foreground">{formatDate(delivery.docDate)}</p>
              </div>
              {delivery.vehicleNumber && (
                <div>
                  <p className="text-muted-foreground">Vehicle no.</p>
                  <p className="font-medium text-foreground">{delivery.vehicleNumber}</p>
                </div>
              )}
              {delivery.transporterName && (
                <div>
                  <p className="text-muted-foreground">Transporter</p>
                  <p className="font-medium text-foreground">{delivery.transporterName}</p>
                </div>
              )}
              {delivery.eWayBillNumber && (
                <div>
                  <p className="text-muted-foreground">E-Way Bill no.</p>
                  <p className="font-medium text-foreground">{delivery.eWayBillNumber}</p>
                </div>
              )}
              {delivery.notes && (
                <div>
                  <p className="text-muted-foreground">Notes</p>
                  <p className="font-medium whitespace-pre-wrap text-foreground">
                    {delivery.notes}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Proof of delivery (if delivered) */}
          {delivery.status === 'delivered' && (
            <Card>
              <CardHeader>
                <CardTitle>Proof of delivery</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div>
                  <p className="text-muted-foreground">Delivered on</p>
                  <p className="font-medium text-foreground">{formatDate(delivery.deliveredAt)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Received by</p>
                  <p className="font-medium text-foreground">{delivery.receivedBy ?? '—'}</p>
                </div>
                {delivery.proofAttachmentPath && (
                  <div>
                    <p className="text-muted-foreground">Proof attachment</p>
                    <a
                      href={`/api/attachments?path=${encodeURIComponent(delivery.proofAttachmentPath)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-xs text-primary hover:underline"
                    >
                      View attachment
                    </a>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Inbound challan attachment */}
          {delivery.direction === 'inbound' && delivery.challanAttachmentPath && (
            <Card>
              <CardHeader>
                <CardTitle>Supplier challan</CardTitle>
              </CardHeader>
              <CardContent>
                <a
                  href={`/api/attachments?path=${encodeURIComponent(delivery.challanAttachmentPath)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm text-primary hover:underline"
                >
                  View supplier challan PDF
                </a>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
