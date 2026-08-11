import Link from 'next/link';

const PRIORITY: Record<string, { dot: string; label: string; chip: string }> = {
  urgent: {
    dot: 'bg-red-500',
    label: 'Urgent',
    chip: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  },
  high: {
    dot: 'bg-orange-400',
    label: 'High',
    chip: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
  },
  medium: {
    dot: 'bg-yellow-400',
    label: 'Medium',
    chip: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  },
  low: {
    dot: 'bg-blue-400',
    label: 'Low',
    chip: 'bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300',
  },
};

const STATUS: Record<string, { label: string; chip: string }> = {
  open: { label: 'Open', chip: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' },
  in_progress: {
    label: 'In Progress',
    chip: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
  },
  in_review: {
    label: 'In Review',
    chip: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300',
  },
  pending_approval: {
    label: 'Pending Approval',
    chip: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  },
  done: {
    label: 'Done',
    chip: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  },
  rejected: {
    label: 'Rejected',
    chip: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  },
};

const AVATAR_COLORS = [
  'bg-purple-500',
  'bg-blue-500',
  'bg-green-500',
  'bg-pink-500',
  'bg-orange-500',
  'bg-teal-500',
  'bg-red-500',
  'bg-indigo-500',
];

const DEFAULT_PRIORITY = {
  dot: 'bg-yellow-400',
  label: 'Medium',
  chip: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
};

const DEFAULT_STATUS = {
  label: 'Open',
  chip: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
};

function avatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffff;
  return AVATAR_COLORS[h % AVATAR_COLORS.length] ?? 'bg-purple-500';
}

function fmtDate(d: Date | string | null): string {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export interface PremiumTaskRowTask {
  id: string;
  title: string;
  status: string;
  priority: string;
  dueDate: Date | string | null;
  assigneeId: string | null;
  assigneeName?: string | null;
  isBlocked?: boolean | null;
  projectId?: string | null;
  projectName?: string | null;
  projectCode?: string | null;
}

export function PremiumTaskRow({
  task,
  showProject,
  actions,
}: {
  task: PremiumTaskRowTask;
  showProject?: boolean;
  actions?: React.ReactNode;
}) {
  const p = PRIORITY[task.priority] ?? DEFAULT_PRIORITY;
  const s = STATUS[task.status] ?? DEFAULT_STATUS;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const overdue =
    task.dueDate != null &&
    new Date(task.dueDate) < today &&
    task.status !== 'done' &&
    task.status !== 'rejected';

  const displayName = task.assigneeName ?? '';
  const initials = displayName
    ? displayName
        .split(' ')
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : '?';

  return (
    <div className="group flex items-center gap-3 rounded-lg border bg-card px-4 py-3 shadow-sm transition-all hover:border-primary/30 hover:shadow-md">
      {/* Priority dot */}
      <span className={`h-5 w-1.5 shrink-0 rounded-full ${p.dot}`} title={p.label} />

      {/* Title + meta */}
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          {task.projectId && showProject ? (
            <Link
              href={`/projects/${task.projectId}`}
              className="truncate text-sm font-semibold text-foreground hover:underline"
            >
              {task.title}
            </Link>
          ) : (
            <span className="truncate text-sm font-semibold text-foreground">{task.title}</span>
          )}
          {task.isBlocked && (
            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-700 dark:bg-red-900/40 dark:text-red-300">
              Blocked
            </span>
          )}
        </div>
        {showProject && task.projectName && (
          <p className="text-xs text-muted-foreground">
            {task.projectCode ? `${task.projectCode} · ` : ''}
            {task.projectName}
          </p>
        )}
      </div>

      {/* Chips */}
      <div className="hidden items-center gap-2 sm:flex">
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${p.chip}`}
        >
          {p.label}
        </span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${s.chip}`}>
          {s.label}
        </span>
        {task.dueDate && (
          <span
            className={`text-xs tabular-nums font-medium ${overdue ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'}`}
          >
            {overdue ? '⚠ ' : ''}
            {fmtDate(task.dueDate)}
          </span>
        )}
      </div>

      {/* Avatar */}
      {task.assigneeId ? (
        <span
          className={`flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${avatarColor(task.assigneeName ?? task.assigneeId)}`}
          title={task.assigneeName ?? 'Assigned'}
        >
          {initials}
        </span>
      ) : (
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-muted-foreground/30 text-[10px] text-muted-foreground">
          ?
        </span>
      )}

      {actions && <div className="shrink-0">{actions}</div>}
    </div>
  );
}
