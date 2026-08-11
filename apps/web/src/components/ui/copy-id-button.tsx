'use client';

import { Button } from '@/components/ui/button';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

interface Props {
  id: string;
  label?: string;
}

export function CopyIdButton({ id, label = 'Copy ID' }: Props) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(id).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copied!' : `${label}: ${id}`}
      aria-label={copied ? 'Copied' : label}
    >
      {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
    </Button>
  );
}
