'use client';

import { AIDescriptionButton } from '@/components/sales/AIDescriptionModal';
import { Button } from '@/components/ui/button';
import type { TaskPriority } from '@/db/schema';
import {
  addTaskDependency,
  assignTask,
  completeTask,
  createTask,
  removeTaskDependency,
  updateTaskDetails,
} from '@/server/actions/tasks';
import type { OrgEmployee, TaskRow } from '@/server/queries/tasks';
import {
  CheckCircle2,
  Loader2,
  PlusCircle,
  SlidersHorizontal,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

interface Props {
  /** Client org context (org detail page). Omit when used under a project. */
  organizationId?: string;
  /** Project context (project detail page). Omit when used under an org. */
  projectId?: string;
  tasks: TaskRow[];
  isCeo: boolean;
  /** Org employees, for the assignee picker (CEO/PM only). */
  employees?: OrgEmployee[];
  /** Project milestones, for the milestone picker. */
  milestones?: { id: string; name: string }[];
  /** milestoneId → milestone name, used for groupBy=milestone swimlanes. */
  milestoneNames?: Record<string, string>;
  /** taskId → blocker task ids, for the dependency picker (slice 4). */
  dependencies?: Record<string, string[]>;
  /** Whether the viewer can assign owners (CEO/PM). */
  canManage?: boolean;
  /** Group tasks into swimlane sections inside the panel. */
  groupBy?: 'milestone' | 'duedate' | 'priority';
}

/* ─── priority picker options ────────────────────────────────────────── */
const PRIORITIES: { value: TaskPriority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

interface UploadedFile {
  path: string;
  name: string;
  mimeType: string;
  previewUrl?: string;
}

async function uploadFile(file: File): Promise<UploadedFile | null> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('/api/attachments', { method: 'POST', body: fd });
  const data = (await res.json()) as { ok: boolean; attachmentPath?: string };
  if (!data.ok || !data.attachmentPath) return null;
  const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;
  return { path: data.attachmentPath, name: file.name, mimeType: file.type, previewUrl };
}

/* ─── status badge config ─────────────────────────────────────────────── */
const STATUS: Record<string, { label: string; color: string }> = {
  open: {
    label: 'Open',
    color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  },
  in_progress: {
    label: 'In Progress',
    color: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
  },
  in_review: {
    label: 'In Review',
    color: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300',
  },
  pending_approval: {
    label: 'Pending Approval',
    color: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  },
  done: {
    label: 'Done',
    color: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  },
  rejected: {
    label: 'Rejected',
    color: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  },
};

/* ─── file picker sub-component ──────────────────────────────────────── */
function FilePicker({
  files,
  onChange,
}: {
  files: UploadedFile[];
  onChange: (files: UploadedFile[]) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleSelect(list: FileList | null) {
    if (!list || list.length === 0) return;
    setUploading(true);
    const results = await Promise.all(Array.from(list).map(uploadFile));
    onChange([...files, ...results.filter((r): r is UploadedFile => r !== null)]);
    setUploading(false);
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs gap-1"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? <Loader2 className="size-3 animate-spin" /> : <Upload className="size-3" />}
          {uploading ? 'Uploading…' : 'Add Images / Files'}
        </Button>
        {files.length > 0 && (
          <span className="text-xs text-muted-foreground">
            {files.length} file{files.length !== 1 ? 's' : ''} attached
          </span>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*,.pdf"
        multiple
        id="completion-attachments"
        className="hidden"
        onChange={(e) => handleSelect(e.target.files)}
      />
      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {files.map((f, i) => (
            // Key by the unique server attachment path, not the array index:
            // files are removable (splice below), and index keys would mis-associate
            // preview nodes across a mid-list removal.
            <div key={f.path} className="relative group">
              {f.previewUrl ? (
                <img
                  src={f.previewUrl}
                  alt={f.name}
                  className="h-14 w-14 rounded border object-cover"
                />
              ) : (
                <div className="h-14 w-14 flex items-center justify-center rounded border bg-muted text-[10px] font-medium text-muted-foreground">
                  {f.name.split('.').pop()?.toUpperCase() ?? 'FILE'}
                </div>
              )}
              <button
                type="button"
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="absolute -top-1 -right-1 hidden group-hover:flex size-4 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow"
                aria-label="Remove attachment"
              >
                <X className="size-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── main panel ─────────────────────────────────────────────────────── */
/* ── groupBy helpers ─────────────────────────────────────────────────── */

const DUE_ORDER = ['overdue', 'today', 'this_week', 'later', 'no_date'];
const DUE_LABELS: Record<string, { label: string; color: string }> = {
  overdue: { label: 'Overdue', color: 'text-red-600 dark:text-red-400' },
  today: { label: 'Today', color: 'text-orange-600 dark:text-orange-400' },
  this_week: { label: 'This Week', color: 'text-yellow-600 dark:text-yellow-400' },
  later: { label: 'Later', color: 'text-muted-foreground' },
  no_date: { label: 'No Due Date', color: 'text-muted-foreground' },
};

const PRIORITY_ORDER = ['urgent', 'high', 'medium', 'low'];
const PRIORITY_LABELS: Record<string, { label: string; color: string }> = {
  urgent: { label: 'Urgent', color: 'text-red-600 dark:text-red-400' },
  high: { label: 'High', color: 'text-orange-600 dark:text-orange-400' },
  medium: { label: 'Medium', color: 'text-yellow-600 dark:text-yellow-400' },
  low: { label: 'Low', color: 'text-blue-500 dark:text-blue-400' },
};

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

export function TasksPanel({
  organizationId,
  projectId,
  tasks,
  isCeo,
  employees = [],
  milestones = [],
  milestoneNames = {},
  dependencies = {},
  canManage = false,
  groupBy,
}: Props) {
  const router = useRouter();
  const [showNew, setShowNew] = useState(false);
  const [completing, setCompleting] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const employeeName = (id: string | null) => {
    if (!id) return null;
    const e = employees.find((x) => x.id === id);
    return e?.name ?? e?.email ?? 'Assigned';
  };

  async function handleAssign(taskId: string, assigneeId: string | null) {
    setAssigning(taskId);
    try {
      await assignTask(taskId, assigneeId);
      router.refresh();
    } finally {
      setAssigning(null);
    }
  }

  // New-task form state
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newDue, setNewDue] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriority>('medium');
  const [newMilestone, setNewMilestone] = useState('');
  const [newAssignee, setNewAssignee] = useState('');
  const [newRecurrence, setNewRecurrence] = useState('');
  const [newBusy, setNewBusy] = useState(false);

  function resetNew() {
    setNewTitle('');
    setNewDesc('');
    setNewDue('');
    setNewPriority('medium');
    setNewMilestone('');
    setNewAssignee('');
    setNewRecurrence('');
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setNewBusy(true);
    try {
      await createTask({
        organizationId,
        projectId,
        title: newTitle.trim(),
        description: newDesc.trim() || undefined,
        dueDate: newDue ? new Date(newDue).toISOString() : undefined,
        priority: newPriority,
        milestoneId: newMilestone || undefined,
        assigneeId: newAssignee || undefined,
        recurrenceRule: newRecurrence || undefined,
      });
      setShowNew(false);
      resetNew();
      toast.success('Task created');
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create the task');
    } finally {
      setNewBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* header row */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {tasks.length === 0
            ? 'No tasks yet.'
            : `${tasks.length} task${tasks.length !== 1 ? 's' : ''}`}
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setShowNew((v) => !v);
            resetNew();
          }}
        >
          <PlusCircle className="size-4" />
          New Task
        </Button>
      </div>

      {/* new task form */}
      {showNew && (
        <form onSubmit={handleCreate} className="rounded-lg border bg-card p-4 space-y-3">
          <p className="text-sm font-semibold">New Task</p>

          {/* title */}
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            required
            placeholder="Task title *"
            className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />

          {/* description + AI */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label htmlFor="new-task-description" className="text-xs text-muted-foreground">
                Description (optional)
              </label>
              <AIDescriptionButton
                description={newDesc}
                onAccept={(v) => setNewDesc(v)}
                disabled={!newDesc.trim()}
              />
            </div>
            <textarea
              id="new-task-description"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              rows={2}
              placeholder="What needs to be done?"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring resize-none"
            />
          </div>

          {/* schedule + planning */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="new-task-due" className="text-xs text-muted-foreground">
                Due date
              </label>
              <input
                id="new-task-due"
                type="date"
                value={newDue}
                onChange={(e) => setNewDue(e.target.value)}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="new-task-priority" className="text-xs text-muted-foreground">
                Priority
              </label>
              <select
                id="new-task-priority"
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              >
                {PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="new-task-milestone" className="text-xs text-muted-foreground">
                Milestone
              </label>
              <select
                id="new-task-milestone"
                value={newMilestone}
                onChange={(e) => setNewMilestone(e.target.value)}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">— No milestone —</option>
                {milestones.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="new-task-assignee" className="text-xs text-muted-foreground">
                Assignee
              </label>
              <select
                id="new-task-assignee"
                value={newAssignee}
                onChange={(e) => setNewAssignee(e.target.value)}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">Unassigned</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name ?? emp.email}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="new-task-repeat" className="text-xs text-muted-foreground">
                Repeats
              </label>
              <select
                id="new-task-repeat"
                value={newRecurrence}
                onChange={(e) => setNewRecurrence(e.target.value)}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">Doesn't repeat</option>
                <option value="every:1d">Daily</option>
                <option value="every:7d">Weekly</option>
                <option value="every:14d">Every 2 weeks</option>
                <option value="every:30d">Monthly</option>
              </select>
            </div>
          </div>

          {/* actions */}
          <div className="flex gap-2 pt-1">
            <Button type="submit" size="sm" disabled={newBusy || !newTitle.trim()}>
              {newBusy ? <Loader2 className="size-4 animate-spin" /> : 'Create Task'}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowNew(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {/* task list */}
      {renderTaskList(tasks)}
    </div>
  );

  function renderTaskCard(task: TaskRow) {
    const st = STATUS[task.status] ?? {
      label: 'Open',
      color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
    };
    const priorityDot: Record<string, string> = {
      urgent: 'bg-red-500',
      high: 'bg-orange-400',
      medium: 'bg-yellow-400',
      low: 'bg-blue-400',
    };
    const dot = priorityDot[task.priority] ?? 'bg-slate-400';

    return (
      <div
        key={task.id}
        className="rounded-lg border bg-card p-4 space-y-3 shadow-sm hover:border-primary/20 hover:shadow-md transition-all"
      >
        {/* title row */}
        <div className="flex items-start gap-3">
          <span className={`mt-1 h-4 w-1.5 shrink-0 rounded-full ${dot}`} title={task.priority} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold text-sm text-foreground">{task.title}</p>
              <span
                className={`shrink-0 text-xs font-medium px-2.5 py-0.5 rounded-full ${st.color}`}
              >
                {st.label}
              </span>
            </div>
          </div>
        </div>

        {/* description */}
        {task.description && (
          <p className="text-xs text-muted-foreground leading-relaxed ml-4">{task.description}</p>
        )}

        {/* completion note */}
        {task.completionNote && (
          <div className="ml-4 border-l-2 border-green-400 pl-3 space-y-0.5">
            <p className="text-xs font-medium text-muted-foreground">Completion note</p>
            <p className="text-xs">{task.completionNote}</p>
          </div>
        )}

        {/* pending approval note */}
        {task.status === 'pending_approval' && !isCeo && (
          <p className="ml-4 text-xs text-amber-600">Awaiting CEO approval before email is sent.</p>
        )}

        {/* mark done / complete form */}
        {task.status === 'open' && (
          <div className="ml-4">
            {completing === task.id ? (
              <CompleteForm
                taskId={task.id}
                isCeo={isCeo}
                onDone={() => {
                  setCompleting(null);
                  router.refresh();
                }}
                onCancel={() => setCompleting(null)}
              />
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                onClick={() => setCompleting(task.id)}
              >
                <CheckCircle2 className="size-3" />
                Mark Done
              </Button>
            )}
          </div>
        )}

        {/* assignee */}
        <div className="ml-4 flex items-center gap-2 text-xs">
          <User className="size-3.5 text-muted-foreground" />
          {canManage && employees.length > 0 ? (
            <select
              aria-label="Assign owner"
              value={task.assigneeId ?? ''}
              disabled={assigning === task.id}
              onChange={(e) => handleAssign(task.id, e.target.value || null)}
              className="rounded-md border bg-background px-1.5 py-0.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
            >
              <option value="">Unassigned</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name ?? emp.email}
                </option>
              ))}
            </select>
          ) : (
            <span className="font-medium text-foreground">
              {employeeName(task.assigneeId) ?? 'Unassigned'}
            </span>
          )}
        </div>

        {/* meta */}
        <p className="ml-4 text-xs text-muted-foreground">
          Created {new Date(task.createdAt).toLocaleDateString('en-IN')}
          {task.dueDate ? ` · Due ${new Date(task.dueDate).toLocaleDateString('en-IN')}` : ''}
          {task.completedAt
            ? ` · Completed ${new Date(task.completedAt).toLocaleDateString('en-IN')}`
            : ''}
        </p>

        {/* edit details */}
        <div className="ml-4">
          {editing === task.id ? (
            <EditDetailsForm
              task={task}
              milestones={milestones}
              employees={employees}
              candidates={tasks
                .filter((c) => c.id !== task.id)
                .map((c) => ({ id: c.id, title: c.title }))}
              dependsOn={dependencies[task.id] ?? []}
              onDone={() => {
                setEditing(null);
                router.refresh();
              }}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => setEditing(task.id)}
            >
              <SlidersHorizontal className="size-3" />
              Edit details
            </Button>
          )}
        </div>
      </div>
    );
  }

  function renderTaskList(taskList: TaskRow[]) {
    if (!groupBy) {
      return <div className="space-y-3">{taskList.map((task) => renderTaskCard(task))}</div>;
    }

    if (groupBy === 'duedate') {
      const sections = DUE_ORDER.flatMap((key) => {
        const config = DUE_LABELS[key];
        if (!config) return [];
        return [{ key, ...config, tasks: taskList.filter((t) => dueBucket(t.dueDate) === key) }];
      }).filter((s) => s.tasks.length > 0);

      return (
        <div className="space-y-6">
          {sections.map((s) => (
            <div key={s.key} className="space-y-3">
              <SwimlaneHeader label={s.label} count={s.tasks.length} color={s.color} />
              {s.tasks.map((task) => renderTaskCard(task))}
            </div>
          ))}
          {sections.length === 0 && <p className="text-sm text-muted-foreground">No tasks.</p>}
        </div>
      );
    }

    if (groupBy === 'priority') {
      const sections = PRIORITY_ORDER.flatMap((key) => {
        const config = PRIORITY_LABELS[key];
        if (!config) return [];
        return [
          { key, ...config, tasks: taskList.filter((t) => (t.priority ?? 'medium') === key) },
        ];
      }).filter((s) => s.tasks.length > 0);

      return (
        <div className="space-y-6">
          {sections.map((s) => (
            <div key={s.key} className="space-y-3">
              <SwimlaneHeader label={s.label} count={s.tasks.length} color={s.color} />
              {s.tasks.map((task) => renderTaskCard(task))}
            </div>
          ))}
          {sections.length === 0 && <p className="text-sm text-muted-foreground">No tasks.</p>}
        </div>
      );
    }

    // milestone grouping
    const msMap = new Map<string, { label: string; tasks: TaskRow[] }>();
    for (const task of taskList) {
      const key = task.milestoneId ?? '__none__';
      const label = task.milestoneId
        ? (milestoneNames[task.milestoneId] ?? 'Milestone')
        : 'No Milestone';
      let section = msMap.get(key);
      if (!section) {
        section = { label, tasks: [] };
        msMap.set(key, section);
      }
      section.tasks.push(task);
    }
    const sections = [...msMap.entries()].map(([key, val]) => ({ key, ...val }));

    return (
      <div className="space-y-6">
        {sections.map((s) => (
          <div key={s.key} className="space-y-3">
            <SwimlaneHeader label={s.label} count={s.tasks.length} color="text-muted-foreground" />
            {s.tasks.map((task) => renderTaskCard(task))}
          </div>
        ))}
        {sections.length === 0 && <p className="text-sm text-muted-foreground">No tasks.</p>}
      </div>
    );
  }
}

/* ─── complete form ───────────────────────────────────────────────────── */
export function CompleteForm({
  taskId,
  isCeo,
  onDone,
  onCancel,
}: {
  taskId: string;
  isCeo: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    try {
      await completeTask({
        taskId,
        completionNote: note.trim(),
        attachments: files.map(({ path, name, mimeType }) => ({ path, name, mimeType })),
      });
      toast.success('Task completed');
      onDone();
    } catch (err) {
      // Surface the failure instead of silently leaving the modal looking "done".
      toast.error(err instanceof Error ? err.message : 'Could not complete the task');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-2 rounded-lg border bg-muted/30 p-3 space-y-3">
      <p className="text-xs font-semibold">Mark as Done</p>

      {/* completion note + AI */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label htmlFor="completion-note" className="text-xs text-muted-foreground">
            What was completed? <span className="text-destructive">*</span>
          </label>
          <AIDescriptionButton
            description={note}
            onAccept={(v) => setNote(v)}
            disabled={!note.trim()}
          />
        </div>
        <textarea
          id="completion-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          required
          rows={3}
          placeholder="Describe what was done…"
          className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring resize-none"
        />
      </div>

      {/* attachments */}
      <div className="space-y-1">
        <label htmlFor="completion-attachments" className="text-xs text-muted-foreground">
          Attach images / files
        </label>
        <FilePicker files={files} onChange={setFiles} />
      </div>

      {/* actions */}
      <div className="space-y-2">
        <div className="flex gap-2">
          <Button type="submit" size="sm" className="h-8 text-xs" disabled={busy || !note.trim()}>
            {busy ? (
              <Loader2 className="size-3 animate-spin" />
            ) : isCeo ? (
              'Done & Send Email'
            ) : (
              'Done (Request Approval)'
            )}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 text-xs"
            onClick={onCancel}
          >
            Cancel
          </Button>
        </div>
        {!isCeo && (
          <p className="text-xs text-amber-600">
            This will go to the CEO for approval before the email is sent to the client.
          </p>
        )}
      </div>
    </form>
  );
}

/* ─── edit details form ───────────────────────────────────────────────── */
/** Format a Date (or ISO date) into a `yyyy-MM-dd` value for `<input type=date>`. */
function toDateInput(d: Date | string | null): string {
  if (!d) return '';
  const date = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

function EditDetailsForm({
  task,
  milestones,
  employees,
  candidates,
  dependsOn,
  onDone,
  onCancel,
}: {
  task: TaskRow;
  milestones: { id: string; name: string }[];
  employees: OrgEmployee[];
  candidates: { id: string; title: string }[];
  dependsOn: string[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const router = useRouter();
  const [due, setDue] = useState(toDateInput(task.dueDate));
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [milestone, setMilestone] = useState(task.milestoneId ?? '');
  const [assignee, setAssignee] = useState(task.assigneeId ?? '');
  const [deps, setDeps] = useState<string[]>(dependsOn);
  const [addId, setAddId] = useState('');
  const [depBusy, setDepBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const titleOf = (id: string) => candidates.find((c) => c.id === id)?.title ?? 'Task';

  async function addDep() {
    if (!addId || deps.includes(addId)) return;
    setDepBusy(true);
    setError(null);
    try {
      const res = await addTaskDependency(task.id, addId);
      if (res.ok) {
        setDeps((d) => [...d, addId]);
        setAddId('');
        router.refresh();
      } else {
        setError(res.error);
      }
    } finally {
      setDepBusy(false);
    }
  }

  async function removeDep(id: string) {
    setDepBusy(true);
    try {
      const res = await removeTaskDependency(task.id, id);
      if (res.ok) {
        setDeps((d) => d.filter((x) => x !== id));
        router.refresh();
      }
    } finally {
      setDepBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await updateTaskDetails(task.id, {
        dueDate: due ? new Date(due).toISOString() : '',
        priority,
        milestoneId: milestone,
        assigneeId: assignee,
      });
      if (res.ok) {
        onDone();
      } else {
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-2 rounded-lg border bg-muted/30 p-3 space-y-3">
      <p className="text-xs font-semibold">Edit details</p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={`edit-due-${task.id}`} className="text-xs text-muted-foreground">
            Due date
          </label>
          <input
            id={`edit-due-${task.id}`}
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`edit-priority-${task.id}`} className="text-xs text-muted-foreground">
            Priority
          </label>
          <select
            id={`edit-priority-${task.id}`}
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {PRIORITIES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`edit-milestone-${task.id}`} className="text-xs text-muted-foreground">
            Milestone
          </label>
          <select
            id={`edit-milestone-${task.id}`}
            value={milestone}
            onChange={(e) => setMilestone(e.target.value)}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">— No milestone —</option>
            {milestones.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`edit-assignee-${task.id}`} className="text-xs text-muted-foreground">
            Assignee
          </label>
          <select
            id={`edit-assignee-${task.id}`}
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">Unassigned</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name ?? emp.email}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* dependencies (slice 4) */}
      <div className="space-y-1.5 border-t pt-2">
        <p className="text-xs font-medium text-muted-foreground">Blocked by</p>
        {deps.length === 0 ? (
          <p className="text-xs text-muted-foreground">No blockers.</p>
        ) : (
          <ul className="space-y-1">
            {deps.map((id) => (
              <li
                key={id}
                className="flex items-center justify-between gap-2 rounded border px-2 py-1 text-xs"
              >
                <span className="truncate">{titleOf(id)}</span>
                <button
                  type="button"
                  disabled={depBusy}
                  onClick={() => removeDep(id)}
                  className="text-muted-foreground hover:text-destructive disabled:opacity-50"
                  aria-label="Remove blocker"
                >
                  <X className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <select
            value={addId}
            onChange={(e) => setAddId(e.target.value)}
            className="h-8 flex-1 rounded-md border bg-background px-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
            aria-label="Add a blocking task"
          >
            <option value="">Add a blocking task…</option>
            {candidates
              .filter((c) => !deps.includes(c.id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
          </select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            disabled={!addId || depBusy}
            onClick={addDep}
          >
            Add
          </Button>
        </div>
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}

      <div className="flex gap-2">
        <Button type="submit" size="sm" className="h-8 text-xs" disabled={busy}>
          {busy ? <Loader2 className="size-3 animate-spin" /> : 'Save'}
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
