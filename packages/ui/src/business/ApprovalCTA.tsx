'use client';

import { Check, Loader2, X } from 'lucide-react';
import * as React from 'react';
import { cn } from '../cn';
import { Button } from '../primitives/button';

interface ApprovalCTAProps {
  /** Called when the user taps Approve */
  onApprove: () => void | Promise<void>;
  /** Called when the user taps Reject */
  onReject: () => void | Promise<void>;
  /** Document label shown above buttons (e.g., "PO/2026-27/0001") */
  documentRef?: string;
  /** Pre-formatted amount string (e.g., "₹1,23,456.78") */
  formattedAmount?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * ApprovalCTA — large mobile-friendly approve/reject button pair.
 * Designed for PWA push notification approval flows.
 * Buttons are full-width on mobile, side-by-side on sm+.
 *
 * @example
 * <ApprovalCTA
 *   documentRef="PO/2026-27/0001"
 *   formattedAmount="₹1,23,456.78"
 *   onApprove={handleApprove}
 *   onReject={handleReject}
 * />
 */
export function ApprovalCTA({
  onApprove,
  onReject,
  documentRef,
  formattedAmount,
  disabled = false,
  className,
}: ApprovalCTAProps) {
  const [approveLoading, setApproveLoading] = React.useState(false);
  const [rejectLoading, setRejectLoading] = React.useState(false);

  const handleApprove = async () => {
    setApproveLoading(true);
    try {
      await onApprove();
    } finally {
      setApproveLoading(false);
    }
  };

  const handleReject = async () => {
    setRejectLoading(true);
    try {
      await onReject();
    } finally {
      setRejectLoading(false);
    }
  };

  const busy = approveLoading || rejectLoading;

  return (
    <div className={cn('w-full space-y-3', className)}>
      {(documentRef ?? formattedAmount) && (
        <div className="text-center space-y-0.5">
          {documentRef && <p className="text-sm font-mono text-muted-foreground">{documentRef}</p>}
          {formattedAmount && (
            <p className="text-2xl font-semibold tabular-nums">{formattedAmount}</p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button
          variant="brand"
          size="xl"
          className="flex-1"
          onClick={handleApprove}
          disabled={disabled || busy}
          aria-label="Approve"
        >
          {approveLoading ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="h-5 w-5" aria-hidden="true" />
          )}
          Approve
        </Button>

        <Button
          variant="outline"
          size="xl"
          className="flex-1 border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground"
          onClick={handleReject}
          disabled={disabled || busy}
          aria-label="Reject"
        >
          {rejectLoading ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            <X className="h-5 w-5" aria-hidden="true" />
          )}
          Reject
        </Button>
      </div>
    </div>
  );
}
