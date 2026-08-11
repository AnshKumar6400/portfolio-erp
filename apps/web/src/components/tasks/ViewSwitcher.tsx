'use client';

import { Calendar, GanttChartSquare, KanbanSquare, List } from 'lucide-react';

export type TaskView = 'list' | 'board' | 'calendar' | 'gantt';
export type GroupBy = 'project' | 'duedate' | 'priority' | 'milestone';

const VIEW_META: Record<TaskView, { icon: React.ReactNode; label: string }> = {
  list: { icon: <List className="size-3.5" />, label: 'List' },
  board: { icon: <KanbanSquare className="size-3.5" />, label: 'Board' },
  calendar: { icon: <Calendar className="size-3.5" />, label: 'Calendar' },
  gantt: { icon: <GanttChartSquare className="size-3.5" />, label: 'Gantt' },
};

const GROUP_LABELS: Record<GroupBy, string> = {
  project: 'Project',
  duedate: 'Due Date',
  priority: 'Priority',
  milestone: 'Milestone',
};

export function ViewSwitcher({
  view,
  onView,
  groupBy,
  onGroupBy,
  views,
  groups,
}: {
  view: TaskView;
  onView: (v: TaskView) => void;
  groupBy: GroupBy;
  onGroupBy: (g: GroupBy) => void;
  views: TaskView[];
  groups: GroupBy[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="inline-flex w-fit rounded-lg border bg-card p-0.5 shadow-sm">
        {views.map((v) => {
          const m = VIEW_META[v];
          return (
            <button
              key={v}
              type="button"
              onClick={() => onView(v)}
              title={m.label}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                view === v
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {m.icon}
              {m.label}
            </button>
          );
        })}
      </div>

      {view === 'list' && (
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Group by</span>
          <select
            value={groupBy}
            onChange={(e) => onGroupBy(e.target.value as GroupBy)}
            className="h-8 rounded-md border bg-card px-2 text-xs font-medium shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {groups.map((g) => (
              <option key={g} value={g}>
                {GROUP_LABELS[g]}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
