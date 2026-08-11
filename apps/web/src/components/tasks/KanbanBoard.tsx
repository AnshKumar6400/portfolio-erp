'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { reorderTask, setTaskBlocked, setTaskStatus } from '@/server/actions/tasks';
import type { OrgEmployee, TaskWithMeta } from '@/server/queries/tasks';
import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { CheckCircle2, GripVertical, Loader2, User } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CompleteForm } from './TasksPanel';

const COLUMNS: { key: string; label: string }[] = [
  { key: 'open', label: 'To Do' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'in_review', label: 'In Review' },
  { key: 'pending_approval', label: 'Pending Approval' },
  { key: 'done', label: 'Done' },
];
const FREE = new Set(['open', 'in_progress', 'in_review']);
const LABEL: Record<string, string> = {
  open: 'To Do',
  in_progress: 'In Progress',
  in_review: 'In Review',
  pending_approval: 'Pending Approval',
  done: 'Done',
  rejected: 'Needs changes',
};
const MOVE_OPTIONS = [
  { value: 'open', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'in_review', label: 'In Review' },
];

type Filter = 'all' | 'mine' | 'overdue' | 'blocked' | 'unassigned';
type TaskStatus = TaskWithMeta['status'];

const PRIORITY: Record<string, { label: string; variant: 'destructive' | 'warning' }> = {
  urgent: { label: 'Urgent', variant: 'destructive' },
  high: { label: 'High', variant: 'warning' },
};

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
function isOverdue(t: TaskWithMeta) {
  return t.dueDate != null && new Date(t.dueDate) < startOfToday() && t.status !== 'done';
}

interface CardCtx {
  isCeo: boolean;
  busy: string | null;
  completing: string | null;
  onMove: (id: string, status: string) => void;
  onBlock: (t: TaskWithMeta) => void;
  onComplete: (id: string) => void;
  onCancelComplete: () => void;
  onDoneRefresh: () => void;
  /** When true (cross-project My Tasks board), the card title links to its project. */
  linkToProject: boolean;
}

/** Card body — shared by the in-column card and the drag overlay. */
function CardBody({ t, ctx, handle }: { t: TaskWithMeta; ctx: CardCtx; handle?: React.ReactNode }) {
  const overdue = isOverdue(t);
  const prio = PRIORITY[t.priority];
  const free = FREE.has(t.status);
  return (
    <div className="space-y-2 rounded-lg border bg-card p-3 text-sm shadow-card">
      {t.isBlocked && (
        <div className="rounded bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
          ⛔ Blocked{t.blockedReason ? ` — ${t.blockedReason}` : ''}
        </div>
      )}
      {(t.blockedByOpen ?? 0) > 0 && (
        <div className="rounded bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
          🔒 Blocked by {t.blockedByOpen} open task{t.blockedByOpen === 1 ? '' : 's'}
        </div>
      )}
      <div className="flex items-start gap-1.5">
        {handle}
        {ctx.linkToProject && t.projectId ? (
          <Link
            href={`/projects/${t.projectId}`}
            className="font-medium leading-snug hover:underline"
          >
            {t.title}
          </Link>
        ) : (
          <p className="font-medium leading-snug">{t.title}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <User className="size-3" />
          {t.assigneeName ?? 'Unassigned'}
        </span>
        {t.dueDate && (
          <span className={overdue ? 'font-semibold text-destructive' : ''}>
            {overdue ? 'Overdue ' : 'Due '}
            {new Date(t.dueDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
          </span>
        )}
        {prio && <Badge variant={prio.variant}>{prio.label}</Badge>}
      </div>

      {ctx.completing === t.id ? (
        <CompleteForm
          taskId={t.id}
          isCeo={ctx.isCeo}
          onDone={ctx.onDoneRefresh}
          onCancel={ctx.onCancelComplete}
        />
      ) : (
        free && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <select
              aria-label="Move to column"
              value={t.status}
              disabled={ctx.busy === t.id}
              onChange={(e) => ctx.onMove(t.id, e.target.value)}
              className="rounded-md border bg-background px-1.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
            >
              {MOVE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              disabled={ctx.busy === t.id}
              onClick={() => ctx.onComplete(t.id)}
            >
              <CheckCircle2 className="size-3" />
              Done…
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              disabled={ctx.busy === t.id}
              onClick={() => ctx.onBlock(t)}
            >
              {ctx.busy === t.id ? (
                <Loader2 className="size-3 animate-spin" />
              ) : t.isBlocked ? (
                'Unblock'
              ) : (
                'Block'
              )}
            </Button>
          </div>
        )
      )}
      {t.status === 'pending_approval' && (
        <p className="text-[11px] text-amber-600">Waiting on CEO approval.</p>
      )}
    </div>
  );
}

/** Midpoint position for a card dropped between `prev` and `next` (fractional index). */
function midPos(prev: number | undefined, next: number | undefined): number {
  if (prev == null && next == null) return 65536;
  if (prev == null) return (next as number) / 2;
  if (next == null) return prev + 65536;
  return (prev + next) / 2;
}

/** A draggable card (free columns only). It is also a droppable so a card can be
 *  dropped onto another card to reorder within the column. The whole card is the
 *  drag surface — the PointerSensor's 8px activation distance means clicks on the
 *  card's inner buttons/menus still register; only a real drag moves the card
 *  (previously only the ~14px grip was draggable, so grabbing the card did nothing). */
function DraggableCard({ t, ctx }: { t: TaskWithMeta; ctx: CardCtx }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: t.id });
  const { setNodeRef: setDropRef } = useDroppable({ id: t.id });
  const setRefs = (node: HTMLElement | null) => {
    setNodeRef(node);
    setDropRef(node);
  };
  // The dedicated handle avoids making a container with links and buttons act
  // like a button, while still giving keyboard users a focusable drag control.
  const handle = (
    <button
      type="button"
      className="mt-0.5 rounded text-muted-foreground/60 hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
      aria-label={`Reorder ${t.title}`}
      {...attributes}
      {...listeners}
    >
      <GripVertical className="size-3.5" />
    </button>
  );
  return (
    <div ref={setRefs} className={`group ${isDragging ? 'opacity-40' : ''}`}>
      <CardBody t={t} ctx={ctx} handle={handle} />
    </div>
  );
}

/** A column; free columns are droppable targets. */
function BoardColumn({
  col,
  cards,
  ctx,
}: {
  col: { key: string; label: string };
  cards: TaskWithMeta[];
  ctx: CardCtx;
}) {
  const droppable = FREE.has(col.key);
  const { setNodeRef, isOver } = useDroppable({ id: col.key, disabled: !droppable });
  return (
    <div className="lg:w-72 lg:shrink-0">
      <div className="mb-2 flex items-center justify-between px-1">
        <h3 className="text-sm font-semibold text-foreground">{col.label}</h3>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
          {cards.length}
        </span>
      </div>
      <div
        ref={setNodeRef}
        className={`space-y-2 rounded-xl border-2 p-2 transition-colors ${
          isOver ? 'border-emerald-400/60 bg-emerald-500/5' : 'border-transparent bg-muted/30'
        }`}
      >
        {cards.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">—</p>
        ) : droppable ? (
          cards.map((t) => <DraggableCard key={t.id} t={t} ctx={ctx} />)
        ) : (
          cards.map((t) => <CardBody key={t.id} t={t} ctx={ctx} />)
        )}
      </div>
    </div>
  );
}

/**
 * Per-project Kanban. The column IS the task status (single source of truth).
 * Drag-and-drop (pointer + keyboard) is layered on top of the Move menu, which
 * stays the primary, mobile + accessible control (WCAG 2.2 SC 2.5.7). Drag is
 * limited to the open sub-columns; completion routes through the approval +
 * client-email flow (CompleteForm) — no status drift, no bypass.
 */
export function KanbanBoard({
  tasks,
  isCeo,
  currentUserId,
  linkToProject = false,
}: {
  projectId?: string;
  tasks: TaskWithMeta[];
  employees?: OrgEmployee[];
  canManage?: boolean;
  isCeo: boolean;
  currentUserId: string;
  /** Cross-project board (My Tasks): link each card title to its project. */
  linkToProject?: boolean;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>('all');
  const [completing, setCompleting] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  // Optimistic status + position overrides so a drag/move feels instant before refresh.
  const [optimistic, setOptimistic] = useState<Record<string, string>>({});
  const [optimisticPos, setOptimisticPos] = useState<Record<string, number>>({});

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const statusOf = (t: TaskWithMeta) => optimistic[t.id] ?? t.status;
  const posOf = (t: TaskWithMeta) => optimisticPos[t.id] ?? t.position ?? 0;

  const visible = useMemo(
    () =>
      tasks.filter((t) => {
        switch (filter) {
          case 'mine':
            return t.assigneeId === currentUserId;
          case 'overdue':
            return isOverdue(t);
          case 'blocked':
            return t.isBlocked;
          case 'unassigned':
            return !t.assigneeId;
          default:
            return true;
        }
      }),
    [tasks, filter, currentUserId],
  );

  /** Remove a task's optimistic status override (so it falls back to its real,
   *  server-side status) — used to roll back a failed move. */
  function clearOptimistic(taskId: string) {
    setOptimistic((o) => {
      const { [taskId]: _drop, ...rest } = o;
      return rest;
    });
  }

  async function move(taskId: string, status: string) {
    setBusy(taskId);
    setOptimistic((o) => ({ ...o, [taskId]: status }));
    try {
      const res = await setTaskStatus(taskId, status as TaskStatus);
      if (!res.ok) {
        clearOptimistic(taskId); // roll back the optimistic move
        toast.error(res.error ?? 'Could not move the task');
        return;
      }
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function toggleBlock(t: TaskWithMeta) {
    const reason = t.isBlocked
      ? undefined
      : window.prompt('What is blocking this task?') || undefined;
    if (!t.isBlocked && reason === undefined) return;
    setBusy(t.id);
    try {
      const res = await setTaskBlocked(t.id, !t.isBlocked, reason);
      if (!res.ok) {
        toast.error(res.error ?? 'Could not update the task');
        return;
      }
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  function handleDragStart(e: DragStartEvent) {
    setActiveId(e.active.id as string);
  }
  async function reorder(taskId: string, position: number) {
    setOptimisticPos((p) => ({ ...p, [taskId]: position })); // instant visual
    setBusy(taskId);
    try {
      const res = await reorderTask(taskId, position);
      if (!res.ok) {
        setOptimisticPos((p) => {
          const { [taskId]: _drop, ...rest } = p;
          return rest;
        });
        toast.error(res.error ?? 'Could not reorder the task');
        return;
      }
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const overId = e.over?.id as string | undefined;
    const taskId = e.active.id as string;
    if (!overId || overId === taskId) return;
    const active = tasks.find((x) => x.id === taskId);
    if (!active) return;

    // Dropped on a column container → move between status columns.
    if (FREE.has(overId)) {
      if (statusOf(active) !== overId) await move(taskId, overId);
      return;
    }

    // Dropped on another card.
    const over = tasks.find((x) => x.id === overId);
    if (!over) return;
    const targetStatus = statusOf(over);
    if (!FREE.has(targetStatus)) return;

    // Different column → move status (it re-sorts into that column).
    if (statusOf(active) !== targetStatus) {
      await move(taskId, targetStatus);
      return;
    }

    // Same column → reorder: drop just above the card it was dropped onto.
    const ordered = visible
      .filter((c) => statusOf(c) === targetStatus && c.id !== taskId)
      .sort((a, b) => posOf(a) - posOf(b));
    const overIdx = ordered.findIndex((c) => c.id === overId);
    if (overIdx === -1) return;
    const newPos = midPos(ordered[overIdx - 1]?.position, ordered[overIdx]?.position);
    await reorder(taskId, newPos);
  }

  const ctx: CardCtx = {
    isCeo,
    busy,
    completing,
    onMove: move,
    onBlock: toggleBlock,
    onComplete: setCompleting,
    onCancelComplete: () => setCompleting(null),
    linkToProject,
    onDoneRefresh: () => {
      setCompleting(null);
      router.refresh();
    },
  };

  const chips: { key: Filter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'mine', label: 'My cards' },
    { key: 'overdue', label: 'Overdue' },
    { key: 'blocked', label: 'Blocked' },
    { key: 'unassigned', label: 'Unassigned' },
  ];

  const rejected = visible.filter((t) => statusOf(t) === 'rejected');
  const activeTask = activeId ? tasks.find((t) => t.id === activeId) : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) =>
            `Picked up "${tasks.find((t) => t.id === active.id)?.title ?? 'task'}".`,
          onDragOver: ({ over }) =>
            over ? `Over ${LABEL[String(over.id)] ?? String(over.id)}.` : 'Not over a column.',
          onDragEnd: ({ over }) =>
            over && FREE.has(String(over.id))
              ? `Moved to ${LABEL[String(over.id)]}.`
              : 'Move cancelled.',
          onDragCancel: () => 'Move cancelled.',
        },
      }}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setFilter(c.key)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                filter === c.key
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:overflow-x-auto lg:pb-2">
          {COLUMNS.map((col) => (
            <BoardColumn
              key={col.key}
              col={col}
              cards={visible
                .filter((t) => statusOf(t) === col.key)
                .sort((a, b) => posOf(a) - posOf(b))}
              ctx={ctx}
            />
          ))}
        </div>

        {rejected.length > 0 && (
          <div>
            <h3 className="mb-2 px-1 text-sm font-semibold text-red-600">
              Needs changes ({rejected.length})
            </h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {rejected.map((t) => (
                <CardBody key={t.id} t={t} ctx={ctx} />
              ))}
            </div>
          </div>
        )}

        <p className="text-[11px] text-muted-foreground">
          Use the drag handle to reorder a card, or use its Move menu to change columns.
        </p>
      </div>

      <DragOverlay dropAnimation={null}>
        {activeTask ? (
          <div className="w-full cursor-grabbing opacity-95 shadow-pop">
            <CardBody t={activeTask} ctx={ctx} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
