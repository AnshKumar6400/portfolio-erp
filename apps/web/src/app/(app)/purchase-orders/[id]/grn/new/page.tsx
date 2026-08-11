import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { cn } from '@/lib/utils';
import { createGrn } from '@/server/actions/grn';
import { getPurchaseOrderById } from '@/server/queries/purchase-orders';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Receive goods' };

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

type PageProps = { params: Promise<{ id: string }> };

export default async function GrnNewPage({ params }: PageProps) {
  await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/purchase-orders'));
  const { id } = await params;

  const po = await getPurchaseOrderById(id).catch(() => null);
  if (!po) redirect('/purchase-orders');
  if (po.status !== 'approved' && po.status !== 'partially_received') {
    redirect(`/purchase-orders/${id}`);
  }
  const poLines = po.lines;

  async function submitGrn(formData: FormData) {
    'use server';
    await requireRole(PROCUREMENT_ROLES);

    const receiptDate = String(formData.get('receiptDate') ?? '').trim();
    const notes = String(formData.get('notes') ?? '').trim();

    const lines = poLines
      .map((l) => {
        const raw = formData.get(`qty:${l.id}`);
        const receivedQty = Number(raw ?? 0);
        return { poLineId: l.id, receivedQty };
      })
      .filter((l) => l.receivedQty > 0);

    if (lines.length === 0) {
      redirect(
        `/purchase-orders/${id}/grn/new?error=${encodeURIComponent('Enter at least one received qty')}`,
      );
    }

    const result = await createGrn({
      poId: id,
      grnDate: receiptDate,
      notes: notes || undefined,
      lines,
    });

    if (!result.ok) {
      redirect(
        `/purchase-orders/${id}/grn/new?error=${encodeURIComponent(result.error ?? 'Failed to record GRN')}`,
      );
    }

    redirect(`/purchase-orders/${id}`);
  }

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link href={`/purchase-orders/${po.id}`}>
          <ChevronLeft className="size-4" />
          Back to {po.docNumber}
        </Link>
      </Button>

      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Receive goods</h1>
        <p className="text-sm text-muted-foreground">
          {po.docNumber} · {po.supplierName}
        </p>
      </div>

      <form action={submitGrn} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Receipt Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="grn-receiptDate">
                Receipt date <span className="text-destructive">*</span>
              </Label>
              <Input
                id="grn-receiptDate"
                name="receiptDate"
                type="date"
                required
                defaultValue={todayISO()}
              />
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="grn-notes">Notes</Label>
              <textarea
                id="grn-notes"
                name="notes"
                rows={3}
                placeholder="Delivery condition, batch info, internal notes…"
                className={cn(
                  'flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm resize-none',
                  'placeholder:text-muted-foreground',
                  'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                )}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Received quantities</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>HSN/SAC</TableHead>
                  <TableHead className="text-right">Ordered</TableHead>
                  <TableHead className="text-right">Received so far</TableHead>
                  <TableHead className="text-right">Receiving now</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {po.lines.map((l) => {
                  const remaining = Math.max(0, l.qty - l.receivedQty);
                  return (
                    <TableRow key={l.id}>
                      <TableCell className="text-muted-foreground">{l.position}</TableCell>
                      <TableCell className="font-medium text-foreground">{l.description}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {l.hsnSac}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{l.qty}</TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {l.receivedQty}
                      </TableCell>
                      <TableCell className="text-right">
                        <Input
                          type="number"
                          min={0}
                          max={remaining}
                          step="any"
                          name={`qty:${l.id}`}
                          defaultValue={remaining}
                          disabled={remaining <= 0}
                          className="ml-auto w-28 text-right"
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          <Link href={`/purchase-orders/${po.id}`}>
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </Link>
          <Button type="submit">Record receipt</Button>
        </div>
      </form>
    </div>
  );
}
