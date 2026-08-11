'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  addMilestone,
  removeMilestone,
  rescheduleMilestone,
  transitionMilestone,
} from '@/server/actions/projects';
import { setTaskMilestone } from '@/server/actions/tasks';
import { CalendarClock, CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';

export interface MilestoneItem {
  id: string;
  name: string;
  description: string | null;
  status: string;
  clientVisible: boolean;
  dueDate: Date | string | null;
  baselineDueDate?: Date | string | null;
  completedAt: Date | string | null;
  taskTotal?: number;
  taskDone?: number;
}

const DAY_MS = 86_400_000;

/** Days the current due date has slipped past the committed baseline (or null). */
function slipDays(
  due: Date | string | null,
  baseline: Date | string | null | undefined,
): number | null {
  if (!due || !baseline) return null;
  const d = Math.round((new Date(due).getTime() - new Date(baseline).getTime()) / DAY_MS);
  return d > 0 ? d : null;
}

function toDateInput(d: Date | string | null): string {
  if (!d) return '';
  return new Date(d).toISOString().slice(0, 10);
}

const STATUSES = [
  { value: 'planned', label: 'Planned' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'blocked', label: 'Blocked' },
] as const;

type Status = (typeof STATUSES)[number]['value'];

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  planned: 'secondary',
  in_progress: 'info',
  completed: 'success',
  blocked: 'destructive',
};

const SELECT_CLASS =
  'h-8 rounded-md border border-input bg-transparent px-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

function fmt(d: Date | string | null): string {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export interface MilestoneTask {
  id: string;
  title: string;
  status: string;
  milestoneId: string | null;
}

export function MilestoneManager({
  projectId,
  milestones,
  tasks = [],
  canAssignTasks = false,
}: {
  projectId: string;
  milestones: MilestoneItem[];
  tasks?: MilestoneTask[];
  /** CEO/PM can add/remove which tasks make up a milestone. */
  canAssignTasks?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [addSel, setAddSel] = useState<Record<string, string>>({});

  function assignTaskToMilestone(taskId: string, milestoneId: string | null) {
    setError(null);
    startTransition(async () => {
      const res = await setTaskMilestone(taskId, milestoneId);
      if (res.ok) router.refresh();
      else setError(res.error);
    });
  }

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [billingAmount, setBillingAmount] = useState('');
  const [clientVisible, setClientVisible] = useState(true);

  function changeStatus(milestoneId: string, status: Status) {
    setError(null);
    startTransition(async () => {
      try {
        await transitionMilestone({ milestoneId, status });
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update milestone');
      }
    });
  }

  function reschedule(milestoneId: string, date: string) {
    if (!date) return;
    setError(null);
    startTransition(async () => {
      try {
        await rescheduleMilestone({ milestoneId, dueDate: new Date(date) });
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to reschedule milestone');
      }
    });
  }

  function remove(milestoneId: string, milestoneName: string) {
    if (!window.confirm(`Delete milestone "${milestoneName}"? This can't be undone.`)) return;
    setError(null);
    startTransition(async () => {
      try {
        await removeMilestone({ milestoneId });
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete milestone');
      }
    });
  }

  function onAdd(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        await addMilestone({
          projectId,
          name,
          description: description || undefined,
          dueDate: dueDate ? new Date(dueDate) : undefined,
          billingAmount: billingAmount ? Number(billingAmount) : undefined,
          clientVisible,
        });
        setName('');
        setDescription('');
        setDueDate('');
        setBillingAmount('');
        setClientVisible(true);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to add milestone');
      }
    });
  }

  return (
    <div className="space-y-4">
      {milestones.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No milestones yet. Add the first phase below.
        </p>
      ) : (
        <ol className="relative space-y-5 border-l border-border pl-6">
          {milestones.map((m) => {
            const done = m.status === 'completed';
            return (
              <li key={m.id} className="relative">
                <span
                  className={cn(
                    'absolute -left-[31px] top-1 flex size-4 items-center justify-center rounded-full border-2',
                    done
                      ? 'border-primary bg-primary text-primary-foreground'
                      : m.status === 'in_progress'
                        ? 'border-primary bg-background'
                        : 'border-muted-foreground/40 bg-background',
                  )}
                >
                  {done && <CheckCircle2 className="size-3" />}
                </span>
                <div className="rounded-xl border border-border/70 bg-card p-3.5 shadow-card">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground">{m.name}</p>
                      {m.description && (
                        <p className="mt-0.5 text-xs text-muted-foreground">{m.description}</p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        {m.dueDate && (
                          <span className="text-xs text-muted-foreground">
                            Due {fmt(m.dueDate)}
                          </span>
                        )}
                        {slipDays(m.dueDate, m.baselineDueDate) !== null && (
                          <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                            was {fmt(m.baselineDueDate ?? null)} (+
                            {slipDays(m.dueDate, m.baselineDueDate)}d)
                          </span>
                        )}
                        {(m.taskTotal ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                            {m.taskDone ?? 0}/{m.taskTotal} tasks
                          </span>
                        )}
                        {!m.clientVisible && <Badge variant="warning">Internal</Badge>}
                        {!done && (
                          <label className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <CalendarClock className="size-3" />
                            <input
                              type="date"
                              defaultValue={toDateInput(m.dueDate)}
                              disabled={pending}
                              onChange={(e) => reschedule(m.id, e.target.value)}
                              className="rounded border bg-background px-1.5 py-0.5 text-xs"
                              aria-label={`Reschedule ${m.name}`}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={STATUS_VARIANT[m.status] ?? 'secondary'}>
                        {STATUSES.find((s) => s.value === m.status)?.label ?? m.status}
                      </Badge>
                      <select
                        className={SELECT_CLASS}
                        value={m.status}
                        disabled={pending}
                        onChange={(e) => changeStatus(m.id, e.target.value as Status)}
                        aria-label={`Set status for ${m.name}`}
                      >
                        {STATUSES.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={pending}
                        onClick={() => remove(m.id, m.name)}
                        aria-label={`Delete milestone ${m.name}`}
                        className="size-7 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                  {(tasks.some((t) => t.milestoneId === m.id) || canAssignTasks) && (
                    <div className="mt-2.5 space-y-2 border-t pt-2">
                      {tasks.some((t) => t.milestoneId === m.id) ? (
                        <ul className="space-y-1">
                          {tasks
                            .filter((t) => t.milestoneId === m.id)
                            .map((t) => (
                              <li key={t.id} className="flex items-center gap-2 text-xs">
                                <span
                                  className={
                                    t.status === 'done'
                                      ? 'text-emerald-500'
                                      : 'text-muted-foreground'
                                  }
                                >
                                  {t.status === 'done' ? '✓' : '○'}
                                </span>
                                <span
                                  className={`flex-1 ${
                                    t.status === 'done'
                                      ? 'text-muted-foreground line-through'
                                      : 'text-foreground'
                                  }`}
                                >
                                  {t.title}
                                </span>
                                {canAssignTasks && (
                                  <button
                                    type="button"
                                    disabled={pending}
                                    onClick={() => assignTaskToMilestone(t.id, null)}
                                    className="text-muted-foreground hover:text-destructive disabled:opacity-50"
                                    aria-label={`Remove ${t.title} from this milestone`}
                                  >
                                    <X className="size-3" />
                                  </button>
                                )}
                              </li>
                            ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          No tasks in this milestone yet.
                        </p>
                      )}
                      {canAssignTasks && (
                        <div className="flex gap-2">
                          <select
                            value={addSel[m.id] ?? ''}
                            onChange={(e) => setAddSel((s) => ({ ...s, [m.id]: e.target.value }))}
                            className="h-7 flex-1 rounded-md border bg-background px-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                            aria-label="Add a task to this milestone"
                          >
                            <option value="">Add a task to this milestone…</option>
                            {tasks
                              .filter((t) => t.milestoneId !== m.id)
                              .map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.title}
                                </option>
                              ))}
                          </select>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            disabled={pending || !addSel[m.id]}
                            onClick={() => {
                              const sel = addSel[m.id];
                              if (sel) {
                                assignTaskToMilestone(sel, m.id);
                                setAddSel((s) => ({ ...s, [m.id]: '' }));
                              }
                            }}
                          >
                            <Plus className="size-3" /> Add
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {error && <p className="text-sm text-red-500">{error}</p>}

      <form
        onSubmit={onAdd}
        className="space-y-3 rounded-xl border border-dashed border-border bg-muted/30 p-4"
      >
        <p className="text-sm font-medium">Add milestone</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Milestone name (e.g. Schematic review)"
            required
          />
          <Input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            placeholder="Due date"
          />
        </div>
        <Input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short description (optional)"
        />
        <div className="flex flex-wrap items-center gap-4">
          <Input
            type="number"
            min="0"
            step="0.01"
            value={billingAmount}
            onChange={(e) => setBillingAmount(e.target.value)}
            placeholder="Billing ₹ (optional)"
            className="w-44"
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={clientVisible}
              onChange={(e) => setClientVisible(e.target.checked)}
            />
            Visible to client
          </label>
          <Button type="submit" size="sm" disabled={pending || name.trim().length < 2}>
            Add
          </Button>
        </div>
      </form>
    </div>
  );
}
