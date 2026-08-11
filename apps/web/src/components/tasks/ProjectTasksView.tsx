'use client';

import { MilestoneGantt } from '@/components/projects/MilestoneGantt';
import type { MilestoneRow } from '@/server/queries/projects';
import type { OrgEmployee, TaskWithMeta } from '@/server/queries/tasks';
import { useMemo, useState } from 'react';
import { KanbanBoard } from './KanbanBoard';
import { type CalEvent, TaskCalendar } from './TaskCalendar';
import { TasksPanel } from './TasksPanel';
import { type GroupBy, type TaskView, ViewSwitcher } from './ViewSwitcher';

export function ProjectTasksView({
  projectId,
  tasks,
  employees,
  milestones = [],
  dependencies = {},
  canManage,
  isCeo,
  currentUserId,
}: {
  projectId: string;
  tasks: TaskWithMeta[];
  employees: OrgEmployee[];
  milestones?: MilestoneRow[];
  dependencies?: Record<string, string[]>;
  canManage: boolean;
  isCeo: boolean;
  currentUserId: string;
}) {
  const [view, setView] = useState<TaskView>('list');
  const [groupBy, setGroupBy] = useState<GroupBy>('milestone');

  const calEvents = useMemo<CalEvent[]>(() => {
    const taskEvents: CalEvent[] = tasks.flatMap((t) => {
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
        },
      ];
    });

    const msEvents: CalEvent[] = milestones.flatMap((m) => {
      const dueDate = m.dueDate;
      if (dueDate == null) return [];
      return [
        {
          id: m.id,
          title: m.name,
          date: dueDate,
          kind: 'milestone' as const,
          status: m.status,
        },
      ];
    });

    return [...taskEvents, ...msEvents];
  }, [tasks, milestones]);

  // Strip to just id+name for TasksPanel (its pickers only need those fields)
  const milestonesForPanel = useMemo(
    () => milestones.map((m) => ({ id: m.id, name: m.name })),
    [milestones],
  );

  return (
    <div className="space-y-4">
      <ViewSwitcher
        view={view}
        onView={setView}
        groupBy={groupBy}
        onGroupBy={setGroupBy}
        views={['list', 'board', 'calendar', 'gantt']}
        groups={['milestone', 'duedate', 'priority']}
      />

      {view === 'board' && (
        <KanbanBoard
          projectId={projectId}
          tasks={tasks}
          employees={employees}
          canManage={canManage}
          isCeo={isCeo}
          currentUserId={currentUserId}
        />
      )}

      {view === 'calendar' && <TaskCalendar events={calEvents} />}

      {view === 'gantt' &&
        (milestones.length > 0 ? (
          <MilestoneGantt milestones={milestones} interactive />
        ) : (
          <p className="text-sm text-muted-foreground">
            No milestones yet. Add target dates in the Milestones tab to see the Gantt chart.
          </p>
        ))}

      {view === 'list' && (
        <TasksPanel
          projectId={projectId}
          tasks={tasks}
          isCeo={isCeo}
          employees={employees}
          milestones={milestonesForPanel}
          dependencies={dependencies}
          canManage={canManage}
          groupBy={
            groupBy === 'milestone' ? 'milestone' : groupBy === 'duedate' ? 'duedate' : 'priority'
          }
          milestoneNames={Object.fromEntries(milestones.map((m) => [m.id, m.name]))}
        />
      )}
    </div>
  );
}
