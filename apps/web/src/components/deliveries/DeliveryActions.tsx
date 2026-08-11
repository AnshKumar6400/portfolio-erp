'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  cancelDelivery,
  markDelivered,
  markDispatched,
  uploadChallanAttachment,
} from '@/server/actions/deliveries';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

interface Props {
  deliveryId: string;
  direction: 'outbound' | 'inbound';
  status: string;
  docNumber: string | null;
}

export function DeliveryActions({ deliveryId, direction, status, docNumber }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [showDeliverForm, setShowDeliverForm] = React.useState(false);
  const [deliveredAt, setDeliveredAt] = React.useState(new Date().toISOString().slice(0, 10));
  const [receivedBy, setReceivedBy] = React.useState('');
  const [proofFile, setProofFile] = React.useState<File | null>(null);
  const [isUploading, setIsUploading] = React.useState(false);

  async function uploadFile(file: File): Promise<string | null> {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/attachments', { method: 'POST', body: fd });
    const data = (await res.json()) as { ok: boolean; attachmentPath?: string; error?: string };
    if (!data.ok || !data.attachmentPath) {
      toast.error(data.error ?? 'Upload failed');
      return null;
    }
    return data.attachmentPath;
  }

  function handleDispatch() {
    startTransition(async () => {
      const result = await markDispatched(deliveryId);
      if (!result.ok) {
        toast.error(result.error ?? 'Failed');
        return;
      }
      toast.success('Marked as dispatched');
      router.refresh();
    });
  }

  async function handleDeliver(e: React.FormEvent) {
    e.preventDefault();
    if (!receivedBy.trim()) {
      toast.error('Recipient name is required');
      return;
    }

    setIsUploading(true);
    let proofPath: string | undefined;
    if (proofFile) {
      const path = await uploadFile(proofFile);
      if (!path) {
        setIsUploading(false);
        return;
      }
      proofPath = path;
    }
    setIsUploading(false);

    startTransition(async () => {
      const result = await markDelivered(deliveryId, {
        deliveredAt,
        receivedBy: receivedBy.trim(),
        proofAttachmentPath: proofPath,
      });
      if (!result.ok) {
        toast.error(result.error ?? 'Failed');
        return;
      }
      toast.success('Marked as delivered');
      setShowDeliverForm(false);
      router.refresh();
    });
  }

  async function handleChallanUpload(file: File) {
    setIsUploading(true);
    const path = await uploadFile(file);
    setIsUploading(false);
    if (!path) return;

    startTransition(async () => {
      const result = await uploadChallanAttachment(deliveryId, path);
      if (!result.ok) {
        toast.error(result.error ?? 'Failed');
        return;
      }
      toast.success('Supplier challan attached');
      router.refresh();
    });
  }

  function handleCancel() {
    if (!confirm('Cancel this delivery record?')) return;
    startTransition(async () => {
      const result = await cancelDelivery(deliveryId);
      if (!result.ok) {
        toast.error(result.error ?? 'Failed');
        return;
      }
      toast.success('Delivery cancelled');
      router.refresh();
    });
  }

  const canCancel = status !== 'cancelled' && status !== 'delivered';
  const canDispatch = direction === 'outbound' && status === 'draft';
  const canDeliver = status === 'draft' || status === 'dispatched';

  return (
    <div className="space-y-4">
      {/* Action buttons row */}
      <div className="flex flex-wrap gap-3">
        {direction === 'outbound' && docNumber && (
          <a href={`/api/deliveries/${deliveryId}/pdf`} target="_blank" rel="noreferrer">
            <Button variant="outline" disabled={isPending}>
              Download Challan PDF
            </Button>
          </a>
        )}
        {canDispatch && (
          <Button onClick={handleDispatch} disabled={isPending}>
            {isPending ? 'Updating…' : 'Mark as Dispatched'}
          </Button>
        )}
        {canDeliver && !showDeliverForm && (
          <Button onClick={() => setShowDeliverForm(true)} disabled={isPending}>
            Mark as Delivered
          </Button>
        )}
        {direction === 'inbound' && status !== 'cancelled' && (
          <label className="cursor-pointer">
            <Button variant="outline" disabled={isPending || isUploading} asChild>
              <span>{isUploading ? 'Uploading…' : 'Upload Supplier Challan'}</span>
            </Button>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg"
              className="sr-only"
              disabled={isPending || isUploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  handleChallanUpload(f);
                }
              }}
            />
          </label>
        )}
        {canCancel && (
          <Button variant="destructive" onClick={handleCancel} disabled={isPending}>
            Cancel
          </Button>
        )}
      </div>

      {/* Mark as Delivered inline form */}
      {showDeliverForm && (
        <form
          onSubmit={handleDeliver}
          className="rounded-lg border border-border bg-muted/30 p-4 space-y-4"
        >
          <p className="text-sm font-medium">Mark as Delivered</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="da-date">
                Delivery Date <span className="text-destructive">*</span>
              </Label>
              <Input
                id="da-date"
                type="date"
                value={deliveredAt}
                onChange={(e) => setDeliveredAt(e.target.value)}
                disabled={isPending}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="da-recv">
                Received By <span className="text-destructive">*</span>
              </Label>
              <Input
                id="da-recv"
                value={receivedBy}
                onChange={(e) => setReceivedBy(e.target.value)}
                disabled={isPending}
                placeholder="Full name of recipient"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="da-proof">Proof (photo / signed challan, optional)</Label>
              <Input
                id="da-proof"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                disabled={isPending || isUploading}
              />
            </div>
          </div>
          <div className="flex gap-3">
            <Button type="submit" disabled={isPending || isUploading}>
              {isPending || isUploading ? 'Saving…' : 'Confirm Delivery'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowDeliverForm(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
