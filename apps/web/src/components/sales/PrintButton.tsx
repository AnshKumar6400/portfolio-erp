'use client';

import { Button } from '@/components/ui/button';
import { FileDown } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

interface PrintButtonProps {
  docId: string;
}

export function PrintButton({ docId }: PrintButtonProps) {
  const [loading, setLoading] = useState(false);

  async function download() {
    setLoading(true);
    try {
      const res = await fetch(`/api/sales-docs/${docId}/pdf`);
      if (!res.ok) throw new Error('PDF generation failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const cd = res.headers.get('content-disposition') ?? '';
      const match = cd.match(/filename="([^"]+)"/);
      a.href = url;
      a.download = match?.[1] ?? 'document.pdf';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Could not generate PDF. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      className="min-h-[44px]"
      onClick={download}
      disabled={loading}
    >
      <FileDown className="size-4" />
      {loading ? 'Generating…' : 'Download PDF'}
    </Button>
  );
}
