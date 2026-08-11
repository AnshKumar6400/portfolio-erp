'use client';

import { decideExpense, markReimbursed } from '@/server/actions/expenses';
import { Check, Loader2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from 'sonner';

export function ExpenseActions({
  id,
  status,
  reimbursable,
}: {
  id: string;
  status: string;
  reimbursable: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function run(fn: () => Promise<void>, okMsg: string) {
    start(async () => {
      try {
        await fn();
        toast.success(okMsg);
        router.refresh();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Action failed');
      }
    });
  }

  if (pending) return <Loader2 className="size-4 animate-spin text-muted-foreground" />;

  if (status === 'submitted') {
    return (
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => run(() => decideExpense(id, 'approve'), 'Approved')}
          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
        >
          <Check className="size-3.5" /> Approve
        </button>
        <button
          type="button"
          onClick={() => {
            const note = window.prompt('Reason for rejection (optional)') ?? undefined;
            run(() => decideExpense(id, 'reject', note), 'Rejected');
          }}
          className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
        >
          <X className="size-3.5" /> Reject
        </button>
      </div>
    );
  }

  if (status === 'approved' && reimbursable) {
    return (
      <button
        type="button"
        onClick={() => {
          const ref = window.prompt('Payment reference / UTR (optional)') ?? undefined;
          run(() => markReimbursed(id, ref), 'Marked reimbursed');
        }}
        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-foreground hover:bg-accent"
      >
        Mark reimbursed
      </button>
    );
  }

  return null;
}
