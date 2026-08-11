'use client';

import { Button } from '@/components/ui/button';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

interface Props {
  action: () => Promise<{ ok: boolean; error?: string }>;
  label?: string;
}

export function SendToCustomerButton({ action, label = 'Send to Customer' }: Props) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  async function handleClick() {
    setPending(true);
    try {
      const result = await action();
      if (result.ok) {
        toast.success('Email sent to customer.');
        router.refresh();
      } else {
        toast.error(result.error ?? 'Failed to send email.');
      }
    } catch {
      toast.error('Something went wrong. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="min-h-[44px]"
      onClick={handleClick}
      disabled={pending}
      aria-busy={pending}
    >
      {pending ? 'Sending…' : label}
    </Button>
  );
}
