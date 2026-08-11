import { Badge, type BadgeProps } from '../primitives/badge';

export type DocStatus = 'Draft' | 'Submitted' | 'Cancelled' | 'Paid' | 'Overdue' | 'Pending';

const STATUS_VARIANT: Record<DocStatus, BadgeProps['variant']> = {
  Draft: 'secondary',
  Submitted: 'info',
  Cancelled: 'destructive',
  Paid: 'success',
  Overdue: 'warning',
  Pending: 'outline',
};

interface DocStatusBadgeProps {
  status: DocStatus;
  className?: string;
}

/**
 * DocStatusBadge — colour-coded badge for document lifecycle states.
 * Server-Component-friendly (no hooks).
 *
 * @example
 * <DocStatusBadge status="Paid" />
 * <DocStatusBadge status="Overdue" />
 */
export function DocStatusBadge({ status, className }: DocStatusBadgeProps) {
  return (
    <Badge variant={STATUS_VARIANT[status]} className={className} aria-label={`Status: ${status}`}>
      {status}
    </Badge>
  );
}
