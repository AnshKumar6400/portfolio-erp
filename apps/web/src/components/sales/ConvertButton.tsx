'use client';

import { Button } from '@/components/ui/button';
import { useRouter } from 'next/navigation';
import * as React from 'react';

type ConvertAction = (
  id: string,
) => Promise<{ ok: true; id: string; docNumber: string } | { ok: false; error: string }>;

interface ConvertButtonProps {
  docId: string;
  label: string;
  confirmMessage: string;
  /** Destination path prefix — the new doc id is appended. */
  successPathPrefix: string;
  action: ConvertAction;
  disabled?: boolean;
}

export function ConvertButton({
  docId,
  label,
  confirmMessage,
  successPathPrefix,
  action,
  disabled = false,
}: ConvertButtonProps) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleClick() {
    if (!confirm(confirmMessage)) return;
    setPending(true);
    setError(null);
    try {
      const result = await action(docId);
      if (result.ok) {
        router.push(`${successPathPrefix}/${result.id}`);
        router.refresh();
      } else {
        setError(result.error);
      }
    } catch {
      setError('An unexpected error occurred. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        size="sm"
        className="min-h-[44px]"
        onClick={handleClick}
        disabled={disabled || pending}
        aria-busy={pending}
      >
        {pending ? 'Converting…' : label}
      </Button>
      {error && (
        <p className="text-xs text-destructive" role="alert" aria-live="assertive">
          {error}
        </p>
      )}
    </div>
  );
}
