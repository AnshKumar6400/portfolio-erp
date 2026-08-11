'use client';

import type { MyTaskRow } from '@/server/queries/tasks';
import { useMemo, useState } from 'react';
import { KanbanBoard } from './KanbanBoard';
import { PremiumTaskRow } from './PremiumTaskRow';
import { StatusReply } from './StatusReply';
import { type CalEvent, TaskCalendar } from './TaskCalendar';
import { type GroupBy, type TaskView, ViewSwitcher } from './ViewSwitcher';

const DUE_GROUPS: { key: string; label: string; color: string }[] = [
  { key: 'overdue', label: 'Overdue', color: 'text-red-600 dark:text-red-400' },
  { key: 'today', label: 'Today', color: 'text-orange-600 dark:text-orange-400' },
  { key: 'this_week', label: 'This Week', color: 'text-yellow-600 dark:text-yellow-400' },
  { key: 'later', label: 'Later', color: 'text-muted-foreground' },
  { key: 'no_date', label: 'No Due Date', color: 'text-muted-foreground' },
];

const PRIORITY_GROUPS: { key: string; label: string; color: string }[] = [
  { key: 'urgent', label: 'Urgent', color: 'text-red-600 dark:text-red-400' },
  { key: 'high', label: 'High', color: 'text-orange-600 dark:text-orange-400' },
  { key: 'medium', label: 'Medium', color: 'text-yellow-600 dark:text-yellow-400' },
  { key: 'low', label: 'Low', color: 'text-blue-500 dark:text-blue-400' },
];

function dueBucket(dueDate: Date | string | null): string {
  if (!dueDate) return 'no_date';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(dueDate);
  due.setHours(0, 0, 0, 0);
  const diff = (due.getTime() - today.getTime()) / 86_400_000;
  if (diff < 0) return 'overdue';
  if (diff === 0) return 'today';
  if (diff <= 6) return 'this_week';
  return 'later';
}

function SwimlaneHeader({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <div className="flex items-center gap-2 py-1">
      <span className={`text-xs font-bold uppercase tracking-wider ${color}`}>{label}</span>
      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
        {count}
      </span>
      <div className="flex-1 border-t border-border/60" />
    </div>
  );
}

export function MyTasksView({
  tasks,
  currentUserId,
  isCeo,
}: {
  tasks: MyTaskRow[];
  currentUserId: string;
  isCeo: boolean;
}) {
  const [view, setView] = useState<TaskView>('list');
  const [groupBy, setGroupBy] = useState<GroupBy>('duedate');

  const calEvents = useMemo<CalEvent[]>(
    () =>
      tasks.flatMap((t) => {
        const dueDate = t.dueDate;
        if (dueDate == null) return [];
        return [
          {
            id: t.id,
            title: t.title,
            date: dueDate,
            kind: 'task' as const,
            status: t.status,
            priority: t.priority,
            assigneeId: t.assigneeId,
            assigneeName: t.assigneeName,
            projectName: t.projectName ?? undefined,
          },
        ];
      }),
    [tasks],
  );

  const grouped = useMemo(() => {
    if (groupBy === 'project') {
      const map = new Map<string, { label: string; tasks: MyTaskRow[] }>();
      for (const t of tasks) {
        const key = t.projectId ?? '__none__';
        const label = t.projectName ?? 'No Project';
        let group = map.get(key);
        if (!group) {
          group = { label, tasks: [] };
          map.set(key, group);
        }
        group.tasks.push(t);
      }
      return [...map.entries()].map(([key, val]) => ({
        key,
        label: val.label,
        color: 'text-muted-foreground',
        tasks: val.tasks,
      }));
    }

    if (groupBy === 'duedate') {
      return DUE_GROUPS.map(({ key, label, color }) => ({
        key,
        label,
        color,
        tasks: tasks.filter((t) => dueBucket(t.dueDate) === key),
      })).filter((g) => g.tasks.length > 0);
    }

    // priority
    return PRIORITY_GROUPS.map(({ key, label, color }) => ({
      key,
      label,
      color,
      tasks: tasks.filter((t) => (t.priority ?? 'medium') === key),
    })).filter((g) => g.tasks.length > 0);
  }, [tasks, groupBy]);

  return (
    <div className="space-y-4">
      <ViewSwitcher
        view={view}
        onView={setView}
        groupBy={groupBy}
        onGroupBy={setGroupBy}
        views={['list', 'board', 'calendar']}
        groups={['project', 'duedate', 'priority']}
      />

      {view === 'board' && (
        <KanbanBoard tasks={tasks} isCeo={isCeo} currentUserId={currentUserId} linkToProject />
      )}

      {view === 'calendar' && <TaskCalendar events={calEvents} />}

      {view === 'list' && (
        <div className="space-y-6">
          {grouped.length === 0 && <p className="text-sm text-muted-foreground">No open tasks.</p>}
          {grouped.map((group) => (
            <div key={group.key} className="space-y-2">
              <SwimlaneHeader label={group.label} count={group.tasks.length} color={group.color} />
              <div className="space-y-2">
                {group.tasks.map((task) => (
                  <PremiumTaskRow
                    key={task.id}
                    task={{
                      id: task.id,
                      title: task.title,
                      status: task.status,
                      priority: task.priority,
                      dueDate: task.dueDate,
                      assigneeId: task.assigneeId,
                      assigneeName: task.assigneeName,
                      isBlocked: task.isBlocked,
                      projectId: task.projectId,
                      projectName: task.projectName,
                      projectCode: task.projectCode,
                    }}
                    showProject
                    actions={<StatusReply taskId={task.id} />}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
