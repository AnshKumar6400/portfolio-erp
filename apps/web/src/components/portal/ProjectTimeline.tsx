import { cn } from '@/lib/utils';
import type { MilestoneRow, ProjectUpdateRow } from '@/server/queries/projects';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

/**
 * Client-facing project timeline — an honest, mobile-first milestone strip.
 * Semantic HTML, server-rendered (zero client JS), status conveyed by text +
 * colour (WCAG 1.4.1). A purpose-built read-only projection: it renders only
 * client-visible milestones/updates and NEVER any internal/financial field
 * (e.g. billingAmount).
 *
 * Research note: a true baseline "was Jun 30 (+8d)" slip needs a stored
 * original date (a future column); for now we surface the honest, computable
 * signal — an OVERDUE state when a due date has passed and the milestone isn't
 * complete.
 */

const DOT: Record<string, string> = {
  completed: 'border-emerald-500 bg-emerald-500 text-white',
  in_progress: 'border-blue-500 bg-blue-500',
  blocked: 'border-amber-500 bg-amber-500',
  planned: 'border-muted-foreground/40 bg-transparent',
};

const LABEL: Record<string, string> = {
  completed: 'Completed',
  in_progress: 'In progress',
  blocked: 'On hold',
  planned: 'Upcoming',
};

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function isOverdue(m: MilestoneRow): boolean {
  return m.status !== 'completed' && m.dueDate != null && new Date(m.dueDate) < startOfToday();
}

function fmt(d: Date | null): string {
  return d
    ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '';
}

export interface TimelineStatus {
  tone: 'on_track' | 'attention' | 'delayed';
  label: string;
  pill: string;
  dot: string;
  nextName: string | null;
  nextDate: Date | null;
  nextOverdue: boolean;
}

/** The 2-second "are we on track?" read, derived from client-visible milestones. */
export function getTimelineStatus(milestones: MilestoneRow[]): TimelineStatus {
  const next = milestones.find((m) => m.status !== 'completed') ?? null;
  const anyOverdue = milestones.some(isOverdue);
  const anyBlocked = milestones.some((m) => m.status === 'blocked');

  let tone: TimelineStatus['tone'] = 'on_track';
  let label = 'On track';
  if (anyOverdue) {
    tone = 'delayed';
    label = 'Running behind';
  } else if (anyBlocked) {
    tone = 'attention';
    label = 'On hold';
  }

  const pill =
    tone === 'delayed'
      ? 'bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-950/40 dark:text-red-300'
      : tone === 'attention'
        ? 'bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-950/40 dark:text-amber-300'
        : 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/40 dark:text-emerald-300';
  const dot =
    tone === 'delayed' ? 'bg-red-500' : tone === 'attention' ? 'bg-amber-500' : 'bg-emerald-500';

  return {
    tone,
    label,
    pill,
    dot,
    nextName: next?.name ?? null,
    nextDate: next?.dueDate ?? null,
    nextOverdue: next ? isOverdue(next) : false,
  };
}

/** The status pill + "what's next" line — the at-a-glance summary for the card header. */
export function TimelineSummary({ status }: { status: TimelineStatus }) {
  return (
    <div className="space-y-1.5">
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset',
          status.pill,
        )}
      >
        <span className={cn('size-1.5 rounded-full', status.dot)} aria-hidden />
        {status.label}
      </span>
      {status.nextName && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Next:</span> {status.nextName}
          {status.nextDate
            ? status.nextOverdue
              ? ` · was due ${fmt(status.nextDate)}`
              : ` · expected ${fmt(status.nextDate)}`
            : ''}
        </p>
      )}
    </div>
  );
}

export function ProjectTimeline({
  milestones,
  updates,
}: {
  milestones: MilestoneRow[];
  updates: ProjectUpdateRow[];
}) {
  if (milestones.length === 0) {
    return <p className="text-sm text-muted-foreground">No milestones shared yet.</p>;
  }

  // Latest client-visible update per milestone (the "why"). `updates` arrive
  // newest-first, so the first hit per milestone is the most recent.
  const whyByMilestone = new Map<string, ProjectUpdateRow>();
  for (const u of updates) {
    if (u.milestoneId && !whyByMilestone.has(u.milestoneId)) whyByMilestone.set(u.milestoneId, u);
  }

  return (
    <ol className="relative space-y-5 border-l border-border pl-6">
      {milestones.map((m) => {
        const done = m.status === 'completed';
        const overdue = isOverdue(m);
        const why = whyByMilestone.get(m.id);
        return (
          <li key={m.id} className="relative">
            <span
              className={cn(
                'absolute -left-[31px] top-0.5 flex size-4 items-center justify-center rounded-full border-2',
                done
                  ? DOT.completed
                  : overdue
                    ? 'border-red-500 bg-red-500 text-white'
                    : (DOT[m.status] ?? DOT.planned),
              )}
              aria-hidden
            >
              {done ? (
                <CheckCircle2 className="size-3" />
              ) : overdue ? (
                <AlertTriangle className="size-2.5" />
              ) : null}
            </span>
            <p className="text-sm font-medium text-foreground">{m.name}</p>
            {m.description && (
              <p className="mt-0.5 text-xs text-muted-foreground">{m.description}</p>
            )}
            <p
              className={cn(
                'mt-1 text-xs',
                overdue ? 'font-semibold text-destructive' : 'text-muted-foreground',
              )}
            >
              {overdue ? 'Overdue' : (LABEL[m.status] ?? m.status)}
              {done && m.completedAt
                ? ` · ${fmt(m.completedAt)}`
                : m.dueDate
                  ? ` · ${overdue ? 'was due ' : 'expected '}${fmt(m.dueDate)}`
                  : ''}
            </p>
            {(() => {
              if (!m.baselineDueDate || !m.dueDate) return null;
              const slip = Math.round(
                (new Date(m.dueDate).getTime() - new Date(m.baselineDueDate).getTime()) /
                  86_400_000,
              );
              if (slip <= 0) return null;
              return (
                <p className="mt-0.5 text-xs text-amber-600 dark:text-amber-400">
                  was {fmt(m.baselineDueDate)} (+{slip}d)
                </p>
              );
            })()}
            {why?.body && (
              <p className="mt-1.5 rounded-md bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Update:</span> {why.body}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
