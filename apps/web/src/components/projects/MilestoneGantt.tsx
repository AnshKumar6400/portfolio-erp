'use client';

import { cn } from '@/lib/utils';
import { rescheduleMilestone } from '@/server/actions/projects';
import type { MilestoneRow } from '@/server/queries/projects';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

/**
 * Time-scaled milestone schedule (Gantt). Read-only by default (safe for the
 * client portal); pass `interactive` on internal project views to enable
 * drag-to-reschedule of a milestone's due date via `rescheduleMilestone`.
 *
 * Honest by construction: bars are positioned only from stored dates
 * (due date / completion). Overdue is the computable signal (a due date passed
 * and the milestone isn't complete). It renders ONLY the fields it is handed
 * (name / status / dates) and NEVER any financial field (e.g. billingAmount).
 *
 * Milestones carry a single target date (no per-milestone start), so each bar
 * is drawn as a sequential phase: it spans from the previous dated milestone's
 * date (or the window start) to its own date — the standard milestone-chain
 * rendering. Dragging a bar moves that milestone's date (the bar's end).
 */

const BAR: Record<string, string> = {
  completed: 'bg-emerald-500/85',
  in_progress: 'bg-blue-500/85',
  blocked: 'bg-amber-500/85',
  planned: 'bg-slate-400/75 dark:bg-slate-600/75',
};
const OVERDUE_BAR = 'bg-red-500/85';

const STATUS_TEXT: Record<string, string> = {
  completed: 'Completed',
  in_progress: 'In progress',
  blocked: 'On hold',
  planned: 'Upcoming',
};

const DAY = 86_400_000;

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}
function fmtDate(d: Date): string {
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtMonth(d: Date): string {
  return d.toLocaleDateString('en-IN', { month: 'short' });
}

/** Raw scheduling date (completion when done, else due date); ignores overrides. */
function rawSchedDate(m: MilestoneRow): Date | null {
  const raw = m.status === 'completed' ? (m.completedAt ?? m.dueDate) : m.dueDate;
  return raw ? new Date(raw) : null;
}
function isOverdue(m: MilestoneRow, effMs: number | null): boolean {
  return m.status !== 'completed' && effMs != null && effMs < startOfToday().getTime();
}

function slipInfo(m: MilestoneRow, effMs: number | null): { days: number; baseline: Date } | null {
  if (m.baselineDueDate == null || effMs == null) return null;
  const baseline = new Date(m.baselineDueDate);
  const days = Math.round((effMs - baseline.getTime()) / DAY);
  if (days === 0) return null;
  return { days, baseline };
}

const ROW = 'h-9';

export function MilestoneGantt({
  milestones,
  className,
  interactive = false,
}: {
  milestones: MilestoneRow[];
  className?: string;
  /** Enable drag-to-reschedule (internal project views only; never the portal). */
  interactive?: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = React.useTransition();
  // Per-milestone optimistic due date (ms) applied during/after a drag until refresh.
  const [optimistic, setOptimistic] = React.useState<Record<string, number>>({});
  const plotRef = React.useRef<HTMLDivElement>(null);
  const dragId = React.useRef<string | null>(null);
  const moved = React.useRef(false);

  // Effective scheduling date (ms) for a milestone, honouring an optimistic drag.
  const effMs = React.useCallback(
    (m: MilestoneRow): number | null => {
      const optimisticDate = optimistic[m.id];
      if (optimisticDate != null) return optimisticDate;
      const d = rawSchedDate(m);
      return d ? d.getTime() : null;
    },
    [optimistic],
  );

  if (milestones.length === 0) return null;

  const today = startOfToday();
  const dated = milestones.filter((m) => effMs(m) != null);
  if (dated.length === 0) {
    return (
      <p className={cn('text-sm text-muted-foreground', className)}>
        No target dates set yet — add due dates to milestones to see the schedule.
      </p>
    );
  }

  // Time window snapped to whole months, always including today.
  const times = dated.map((m) => effMs(m) as number);
  const minT = Math.min(...times, today.getTime());
  const maxT = Math.max(...times, today.getTime());
  const windowStart = startOfMonth(new Date(minT));
  let windowEnd = addMonths(startOfMonth(new Date(maxT)), 1);
  if (windowEnd.getTime() - windowStart.getTime() < 60 * DAY) {
    windowEnd = addMonths(windowStart, 2);
  }
  const span = windowEnd.getTime() - windowStart.getTime();
  const pct = (ms: number) => ((ms - windowStart.getTime()) / span) * 100;

  // Sequential phases in date order.
  const order = [...dated].sort((a, b) => (effMs(a) as number) - (effMs(b) as number));
  const geom = new Map<string, { left: number; width: number }>();
  let prev = windowStart.getTime();
  for (const m of order) {
    const end = effMs(m) as number;
    const start = end < prev ? end : prev;
    const left = pct(start);
    geom.set(m.id, { left, width: Math.max(pct(end) - left, 1.5) });
    if (end > prev) prev = end;
  }

  const ticks: Date[] = [];
  for (let t = addMonths(windowStart, 1); t < windowEnd; t = addMonths(t, 1)) ticks.push(t);
  const todayPct = today >= windowStart && today <= windowEnd ? pct(today.getTime()) : null;

  /** Snap a clientX pixel position to a whole-day ms within the visible window. */
  function dateFromClientX(clientX: number): number | null {
    const el = plotRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0) return null;
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const snapped = new Date(windowStart.getTime() + frac * span);
    snapped.setHours(0, 0, 0, 0);
    return snapped.getTime();
  }

  function persist(id: string, dateMs: number) {
    setOptimistic((o) => ({ ...o, [id]: dateMs }));
    startTransition(async () => {
      try {
        await rescheduleMilestone({ milestoneId: id, dueDate: new Date(dateMs) });
        router.refresh();
      } catch (err) {
        setOptimistic((o) => {
          const { [id]: _drop, ...rest } = o;
          return rest;
        });
        toast.error(err instanceof Error ? err.message : 'Could not reschedule the milestone');
      }
    });
  }

  const rows = milestones.map((m) => {
    const eff = effMs(m);
    const overdue = isOverdue(m, eff);
    const statusText = overdue ? 'Overdue' : (STATUS_TEXT[m.status] ?? m.status);
    const tone = overdue ? OVERDUE_BAR : (BAR[m.status] ?? BAR.planned);
    const g = geom.get(m.id) ?? null;
    const verb = m.status === 'completed' ? 'done' : 'due';

    const slip = slipInfo(m, eff);
    const late = slip ? slip.days > 0 : false;
    const slipDays = slip ? Math.abs(slip.days) : 0;
    const slipBadge = slip ? `${late ? '+' : '−'}${slipDays}d` : null;
    const slipPct =
      slip && slip.baseline >= windowStart && slip.baseline <= windowEnd
        ? pct(slip.baseline.getTime())
        : null;
    const slipText = slip
      ? ` — ${slipDays} ${slipDays === 1 ? 'day' : 'days'} ${late ? 'late' : 'early'} vs committed ${fmtDate(slip.baseline)}`
      : '';
    const effDate = eff != null ? new Date(eff) : null;
    // Completed milestones aren't reschedulable (their bar reflects completion).
    const canDrag = interactive && m.status !== 'completed';

    return {
      m,
      overdue,
      d: effDate,
      statusText,
      tone,
      g,
      late,
      slipBadge,
      slipPct,
      canDrag,
      label: `${m.name} — ${statusText}${effDate ? ` — ${verb} ${fmtDate(effDate)}` : ''}${slipText}${canDrag ? ' — drag to reschedule' : ''}`,
    };
  });

  return (
    <figure
      className={cn('rounded-2xl border border-border/70 bg-card p-4 shadow-card', className)}
    >
      <figcaption className="sr-only">
        Project schedule with {dated.length} dated milestone{dated.length === 1 ? '' : 's'} from{' '}
        {fmtDate(windowStart)} to {fmtDate(windowEnd)}.
        {interactive ? ' Drag a bar to reschedule its due date.' : ''}
      </figcaption>

      <div className="overflow-x-auto">
        <div className="min-w-[600px]">
          <div className="grid grid-cols-[minmax(120px,180px)_1fr]">
            {/* Left labels */}
            <div>
              <div className="h-7" />
              {rows.map(({ m, overdue, d, statusText, late, slipBadge }) => (
                <div key={m.id} className={cn('flex flex-col justify-center pr-3', ROW)}>
                  <span
                    className="truncate text-sm font-medium leading-tight text-foreground"
                    title={m.name}
                  >
                    {m.name}
                  </span>
                  <span
                    className={cn(
                      'flex items-center gap-1.5 truncate text-[10px] leading-tight',
                      overdue ? 'font-medium text-destructive' : 'text-muted-foreground',
                    )}
                  >
                    <span className="truncate">
                      {statusText}
                      {d ? ` · ${fmtDate(d)}` : ''}
                    </span>
                    {slipBadge ? (
                      <span
                        className={cn(
                          'shrink-0 rounded px-1 font-semibold tabular-nums',
                          late
                            ? 'bg-destructive/10 text-destructive'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
                        )}
                      >
                        {slipBadge}
                      </span>
                    ) : null}
                  </span>
                </div>
              ))}
            </div>

            {/* Plot area */}
            <div ref={plotRef} className="relative border-l border-border/60">
              {/* gridlines + today overlay (full height) */}
              <div className="pointer-events-none absolute inset-0" aria-hidden>
                {ticks.map((t) => (
                  <div
                    key={t.getTime()}
                    className="absolute top-0 bottom-0 border-l border-border/40"
                    style={{ left: `${pct(t.getTime())}%` }}
                  />
                ))}
                {todayPct != null && (
                  <div
                    className="absolute top-0 bottom-0 border-l-2 border-primary/60"
                    style={{ left: `${todayPct}%` }}
                  />
                )}
              </div>

              {/* month axis */}
              <div className="relative h-7" aria-hidden>
                {ticks.map((t) => (
                  <span
                    key={t.getTime()}
                    className="absolute top-1 -translate-x-1/2 whitespace-nowrap text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
                    style={{ left: `${pct(t.getTime())}%` }}
                  >
                    {fmtMonth(t)}
                    {t.getMonth() === 0 ? ` ’${String(t.getFullYear()).slice(2)}` : ''}
                  </span>
                ))}
              </div>

              {/* bars */}
              {rows.map(({ m, g, tone, label, slipPct, canDrag }) => (
                <div key={m.id} className={cn('relative', ROW)}>
                  {slipPct != null && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute top-1/2 z-10 size-2 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[1px] border border-dashed border-foreground/50 bg-background/60"
                      style={{ left: `${slipPct}%` }}
                    />
                  )}
                  {g ? (
                    <div
                      role="img"
                      aria-label={label}
                      title={label}
                      className={cn(
                        'absolute top-1/2 h-4 -translate-y-1/2 rounded-full ring-1 ring-inset ring-black/5',
                        tone,
                        canDrag && 'cursor-ew-resize touch-none hover:ring-2 hover:ring-primary/50',
                      )}
                      style={{ left: `${g.left}%`, width: `${g.width}%`, minWidth: '0.75rem' }}
                      onPointerDown={
                        canDrag
                          ? (e) => {
                              e.preventDefault();
                              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                              dragId.current = m.id;
                              moved.current = false;
                            }
                          : undefined
                      }
                      onPointerMove={
                        canDrag
                          ? (e) => {
                              if (dragId.current !== m.id) return;
                              const ms = dateFromClientX(e.clientX);
                              if (ms == null) return;
                              moved.current = true;
                              setOptimistic((o) => ({ ...o, [m.id]: ms }));
                            }
                          : undefined
                      }
                      onPointerUp={
                        canDrag
                          ? (e) => {
                              if (dragId.current !== m.id) return;
                              dragId.current = null;
                              (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
                              const ms = optimistic[m.id];
                              const orig = rawSchedDate(m)?.getTime();
                              if (moved.current && ms != null && ms !== orig) persist(m.id, ms);
                            }
                          : undefined
                      }
                    />
                  ) : (
                    <span className="absolute top-1/2 left-0 -translate-y-1/2 text-[10px] text-muted-foreground">
                      Not scheduled
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* legend */}
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
        {(
          [
            ['Completed', 'bg-emerald-500'],
            ['In progress', 'bg-blue-500'],
            ['Overdue', 'bg-red-500'],
            ['On hold', 'bg-amber-500'],
            ['Upcoming', 'bg-slate-400 dark:bg-slate-600'],
          ] as const
        ).map(([label, dot]) => (
          <li key={label} className="flex items-center gap-1.5">
            <span className={cn('size-2 rounded-full', dot)} aria-hidden />
            {label}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span
            className="size-2 rotate-45 rounded-[1px] border border-dashed border-foreground/50 bg-background/60"
            aria-hidden
          />
          Committed date
        </li>
        {interactive ? (
          <li className="text-muted-foreground/80">Drag a bar to reschedule</li>
        ) : null}
      </ul>
    </figure>
  );
}
