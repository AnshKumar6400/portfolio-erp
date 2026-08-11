'use client';

/**
 * AuditFooter — shows the last edit actor and timestamp for a settings section.
 *
 * Rendered at the bottom of each SectionForm. Data is passed as props from the
 * parent server component; this component has no data-fetching logic.
 */

interface AuditFooterProps {
  /** ISO 8601 timestamp of the last edit, or null if never edited. */
  lastEditedAt: string | null;
  /** Display name or email of the actor, or null if never edited. */
  lastEditedBy: string | null;
  /** Section label used in the aria-label string. */
  sectionLabel: string;
}

function formatRelativeTime(isoString: string): string {
  const date = new Date(isoString);
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMs / 3_600_000);
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffMins < 2) return 'just now';
  if (diffHours < 1) return `${diffMins} minutes ago`;
  if (diffHours === 1) return '1 hour ago';
  if (diffHours < 24) return `${diffHours} hours ago`;
  if (diffDays === 1) return 'yesterday';
  if (diffDays < 30) return `${diffDays} days ago`;

  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function AuditFooter({ lastEditedAt, lastEditedBy, sectionLabel }: AuditFooterProps) {
  if (!lastEditedAt) {
    return (
      <p
        className="text-xs text-muted-foreground"
        aria-label={`${sectionLabel} has not been edited — showing file defaults`}
      >
        No edits recorded — showing file defaults.
      </p>
    );
  }

  const relativeTime = formatRelativeTime(lastEditedAt);
  const absoluteTime = new Date(lastEditedAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <p
      className="text-xs text-muted-foreground"
      aria-label={`${sectionLabel} last edited ${absoluteTime}${lastEditedBy ? ` by ${lastEditedBy}` : ''}`}
    >
      Last edited{' '}
      <time dateTime={lastEditedAt} title={absoluteTime}>
        {relativeTime}
      </time>
      {lastEditedBy && (
        <>
          {' '}
          by <span className="font-medium">{lastEditedBy}</span>
        </>
      )}
    </p>
  );
}
