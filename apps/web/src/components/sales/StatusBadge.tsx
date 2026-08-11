'use client';

import { Badge } from '@/components/ui/badge';

export type SalesDocStatus =
  | 'draft'
  | 'sent'
  | 'accepted'
  | 'rejected'
  | 'expired'
  | 'advance_received'
  | 'submitted'
  | 'cancelled';

type BadgeVariant =
  | 'default'
  | 'secondary'
  | 'destructive'
  | 'outline'
  | 'success'
  | 'warning'
  | 'info';

const STATUS_CONFIG: Record<SalesDocStatus, { label: string; variant: BadgeVariant }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  sent: { label: 'Sent', variant: 'info' },
  accepted: { label: 'Accepted', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'destructive' },
  expired: { label: 'Expired', variant: 'warning' },
  advance_received: { label: 'Advance Received', variant: 'info' },
  submitted: { label: 'Submitted', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'destructive' },
};

interface StatusBadgeProps {
  status: SalesDocStatus;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const cfg = STATUS_CONFIG[status];
  return (
    <Badge variant={cfg.variant} className={className}>
      {cfg.label}
    </Badge>
  );
}
