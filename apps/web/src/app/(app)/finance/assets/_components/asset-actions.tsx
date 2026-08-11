'use client';

import { disposeFixedAsset } from '@/server/actions/fixed-assets';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from 'sonner';

export function DisposeButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  if (pending) return <Loader2 className="size-4 animate-spin text-muted-foreground" />;

  return (
    <button
      type="button"
      onClick={() => {
        const date = window.prompt(
          'Disposal date (YYYY-MM-DD)',
          new Date().toISOString().slice(0, 10),
        );
        if (!date) return;
        const valueRaw = window.prompt('Sale / scrap value (₹, optional)', '0') ?? '';
        const value = valueRaw.trim() === '' ? undefined : Number(valueRaw);
        start(async () => {
          try {
            await disposeFixedAsset(id, date, value);
            toast.success('Asset disposed');
            router.refresh();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not dispose');
          }
        });
      }}
      className="rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-foreground hover:bg-accent"
    >
      Dispose
    </button>
  );
}
