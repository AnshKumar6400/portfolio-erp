'use client';

import { Button } from '@/components/ui/button';
import { sendPoToVendor } from '@/server/actions/purchase-orders';
import { FileDown, Loader2, Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function PoActions({ poId }: { poId: string }) {
  const router = useRouter();
  const [downloading, setDownloading] = useState(false);
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function download() {
    setDownloading(true);
    try {
      const res = await fetch(`/api/purchase-orders/${poId}/pdf`);
      if (!res.ok) throw new Error('PDF generation failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const cd = res.headers.get('content-disposition') ?? '';
      a.href = url;
      a.download = cd.match(/filename="([^"]+)"/)?.[1] ?? 'purchase-order.pdf';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setMsg('Could not generate PDF.');
    } finally {
      setDownloading(false);
    }
  }

  async function send() {
    if (!confirm('Email this purchase order (with PDF) to the vendor?')) return;
    setSending(true);
    setMsg(null);
    try {
      const result = await sendPoToVendor(poId);
      // sendPoToVendor returns the recipient in `error` on success (reused field)
      setMsg(result.ok ? (result.error ?? 'Sent to vendor.') : (result.error ?? 'Failed to send.'));
      if (result.ok) router.refresh();
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={download} disabled={downloading}>
          {downloading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <FileDown className="size-4" />
          )}
          Download PDF
        </Button>
        <Button variant="outline" size="sm" onClick={send} disabled={sending}>
          {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          {sending ? 'Sending…' : 'Send to Vendor'}
        </Button>
      </div>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </div>
  );
}
