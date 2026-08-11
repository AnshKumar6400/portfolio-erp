'use client';

import { Button } from '@/components/ui/button';
import {
  deleteDeliverable,
  publishDeliverable,
  unpublishDeliverable,
} from '@/server/actions/deliverables';
import { Download } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

export function DeliverableActions({
  id,
  status,
}: {
  id: string;
  status: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(fn: () => Promise<unknown>) {
    setError(null);
    startTransition(async () => {
      try {
        await fn();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Action failed');
      }
    });
  }

  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-xs text-red-500">{error}</span>}
      <a
        href={`/api/deliverables/${id}/download`}
        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-accent"
      >
        <Download className="size-3.5" />
        Download
      </a>
      {status === 'published' ? (
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => run(() => unpublishDeliverable({ id }))}
        >
          Unpublish
        </Button>
      ) : (
        <Button size="sm" disabled={pending} onClick={() => run(() => publishDeliverable({ id }))}>
          Publish
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => {
          if (confirm('Delete this deliverable? This cannot be undone.')) {
            run(() => deleteDeliverable({ id }));
          }
        }}
      >
        Delete
      </Button>
    </div>
  );
}
