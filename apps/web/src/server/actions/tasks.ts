'use server';

import {
  appApproval,
  appContact,
  appOrganization,
  appProject,
  appProjectMilestone,
  appProjectUpdate,
  appTask,
  appTaskDependency,
  users,
} from '@/db/schema';
import type { TaskAttachment, TaskPriority, TaskStatus } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { sendTaskCompletionEmail } from '@/lib/mailer';
import { notifyUsers } from '@/lib/notify';
import {
  ADMIN_ROLES,
  type AppRole,
  INTERNAL_ROLES,
  MANAGER_ROLES,
  isManagerOrAbove,
} from '@/lib/roles';
import { wouldCreateTaskDependencyCycle } from '@/lib/task-dependencies';
import { and, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

export interface CreateTaskInput {
  /** Client org the task is for. Optional when the task lives under a project. */
  organizationId?: string;
  /** Parent project the task belongs to. */
  projectId?: string;
  title: string;
  description?: string;
  /** Optional schedule + planning fields (migration 0017). */
  dueDate?: string | null;
  priority?: TaskPriority;
  milestoneId?: string | null;
  assigneeId?: string | null;
  /** Recurrence rule (migration 0020), e.g. "every:7d". */
  recurrenceRule?: string | null;
}

export async function createTask(input: CreateTaskInput) {
  const session = await requireRole(INTERNAL_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');

  if (!input.organizationId && !input.projectId) {
    throw new Error('Task must belong to an organization or a project');
  }

  // A project-scoped task inherits its client org from the project (if any),
  // so completion emails still reach the right customer contact.
  let organizationId = input.organizationId ?? null;
  if (input.projectId) {
    const [project] = await db
      .select({ id: appProject.id, organizationId: appProject.organizationId })
      .from(appProject)
      .where(and(eq(appProject.id, input.projectId), eq(appProject.orgId, orgId)))
      .limit(1);
    if (!project) throw new Error('Project not found');
    if (!organizationId) organizationId = project.organizationId;
  }

  // A milestone must belong to this task's project; an assignee must be in the org.
  if (input.milestoneId) {
    if (!input.projectId) throw new Error('A milestone requires a project');
    const [m] = await db
      .select({ id: appProjectMilestone.id })
      .from(appProjectMilestone)
      .where(
        and(
          eq(appProjectMilestone.id, input.milestoneId),
          eq(appProjectMilestone.projectId, input.projectId),
        ),
      )
      .limit(1);
    if (!m) throw new Error('Milestone not on this project');
  }
  if (input.assigneeId) {
    const [member] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, input.assigneeId), eq(users.orgId, orgId)))
      .limit(1);
    if (!member) throw new Error('Unknown assignee');
  }

  await db.insert(appTask).values({
    orgId,
    organizationId,
    projectId: input.projectId ?? null,
    title: input.title.trim(),
    description: input.description?.trim() || null,
    status: 'open',
    dueDate: input.dueDate ? new Date(input.dueDate) : null,
    priority: input.priority ?? 'medium',
    milestoneId: input.milestoneId || null,
    assigneeId: input.assigneeId || null,
    recurrenceRule: input.recurrenceRule?.trim() || null,
    createdBy: session.user.id,
  });

  if (organizationId) revalidatePath(`/organizations/${organizationId}`);
  if (input.projectId) revalidatePath(`/projects/${input.projectId}`);
}

/** Parse an "every:Nd" / "every:Nw" recurrence rule into a day count. */
function recurrenceDays(rule: string | null): number | null {
  if (!rule) return null;
  const m = /^every:(\d+)([dw])$/.exec(rule.trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return m[2] === 'w' ? n * 7 : n;
}

/**
 * When a recurring task is completed, spawn its next occurrence: a fresh open
 * task with the due date advanced by the rule's interval. No-op for one-off
 * tasks. Best-effort — a spawn failure never blocks completion.
 */
async function spawnNextOccurrence(task: typeof appTask.$inferSelect): Promise<void> {
  const days = recurrenceDays(task.recurrenceRule);
  if (days == null) return;
  const base = task.dueDate ? new Date(task.dueDate) : new Date();
  const nextDue = new Date(base.getTime() + days * 86_400_000);
  await db.insert(appTask).values({
    orgId: task.orgId,
    organizationId: task.organizationId,
    projectId: task.projectId,
    title: task.title,
    description: task.description,
    status: 'open',
    dueDate: nextDue,
    priority: task.priority,
    milestoneId: task.milestoneId,
    assigneeId: task.assigneeId,
    recurrenceRule: task.recurrenceRule,
    recurrenceParentId: task.recurrenceParentId ?? task.id,
    createdBy: task.createdBy,
  });
}

export interface CompleteTaskInput {
  taskId: string;
  completionNote: string;
  attachments: TaskAttachment[];
}

function canActOnTask(
  user: { id: string; role: AppRole },
  task: { assigneeId: string | null },
): boolean {
  return isManagerOrAbove(user.role) || task.assigneeId === user.id;
}

async function hasUnresolvedTaskDependencies(taskId: string): Promise<boolean> {
  const [result] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(appTaskDependency)
    .innerJoin(appTask, eq(appTaskDependency.dependsOnTaskId, appTask.id))
    .where(
      and(
        eq(appTaskDependency.taskId, taskId),
        ne(appTask.status, 'done'),
        ne(appTask.status, 'rejected'),
      ),
    );
  return (result?.count ?? 0) > 0;
}

export async function completeTask(input: CompleteTaskInput) {
  const session = await requireRole(INTERNAL_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');

  const [task] = await db
    .select()
    .from(appTask)
    .where(and(eq(appTask.id, input.taskId), eq(appTask.orgId, orgId)))
    .limit(1);

  if (!task) throw new Error('Task not found');
  if (!canActOnTask(session.user, task)) {
    throw new Error('Only the assignee, CEO, or a PM can complete this task');
  }
  // Completion is valid from any active board column. The Kanban board exposes
  // "Done…" on open / in_progress / in_review cards, so rejecting anything but
  // 'open' here silently failed those completions (status never persisted).
  if (!['open', 'in_progress', 'in_review'].includes(task.status)) {
    throw new Error(`Task cannot be completed from status "${task.status}"`);
  }
  if (await hasUnresolvedTaskDependencies(task.id)) {
    throw new Error('Complete the task dependencies before completing this task');
  }

  const isCeo = session.user.role === 'ceo';
  const now = new Date();

  if (isCeo) {
    // CEO: mark done and send email immediately
    await db
      .update(appTask)
      .set({
        status: 'done',
        completionNote: input.completionNote,
        attachments: input.attachments,
        completedBy: session.user.id,
        completedAt: now,
        updatedAt: now,
      })
      .where(eq(appTask.id, input.taskId));

    await _sendTaskEmail(task.organizationId, orgId, input.taskId);
    await spawnNextOccurrence(task).catch(() => undefined);
  } else {
    // Non-CEO: create approval request
    const [approval] = await db
      .insert(appApproval)
      .values({
        entityType: 'task',
        entityId: input.taskId,
        requestedBy: session.user.id,
      })
      .returning({ id: appApproval.id });
    if (!approval) throw new Error('Could not create task approval');

    await db
      .update(appTask)
      .set({
        status: 'pending_approval',
        completionNote: input.completionNote,
        attachments: input.attachments,
        completedBy: session.user.id,
        completedAt: now,
        approvalId: approval.id,
        updatedAt: now,
      })
      .where(eq(appTask.id, input.taskId));
  }

  revalidateTaskViews(task);
}

export async function approveTaskEmail(approvalId: string) {
  const session = await requireRole(ADMIN_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');

  const [approval] = await db
    .select()
    .from(appApproval)
    .where(eq(appApproval.id, approvalId))
    .limit(1);

  if (!approval || approval.entityType !== 'task') throw new Error('Not a task approval');

  const [task] = await db
    .select()
    .from(appTask)
    .where(and(eq(appTask.id, approval.entityId), eq(appTask.orgId, orgId)))
    .limit(1);

  if (!task) throw new Error('Task not found');

  const now = new Date();
  const approved = await db.transaction(async (tx) => {
    // Compare-and-set makes this a single-winner operation under concurrent CEO
    // clicks/retries, preventing duplicate email and recurring task side effects.
    const [decision] = await tx
      .update(appApproval)
      .set({ decision: 'approved', approverId: session.user.id, decidedAt: now })
      .where(and(eq(appApproval.id, approvalId), eq(appApproval.decision, 'pending')))
      .returning({ id: appApproval.id });
    if (!decision) return false;

    const [completed] = await tx
      .update(appTask)
      .set({ status: 'done', updatedAt: now })
      .where(
        and(
          eq(appTask.id, task.id),
          eq(appTask.approvalId, approvalId),
          eq(appTask.status, 'pending_approval'),
        ),
      )
      .returning({ id: appTask.id });
    if (!completed) throw new Error('Task approval is no longer actionable');
    return true;
  });
  if (!approved) return;

  await _sendTaskEmail(task.organizationId, orgId, task.id);
  await spawnNextOccurrence(task).catch(() => undefined);

  revalidateTaskViews(task);
}

export async function rejectTaskEmail(approvalId: string, reason: string) {
  const session = await requireRole(ADMIN_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');

  const [approval] = await db
    .select()
    .from(appApproval)
    .where(eq(appApproval.id, approvalId))
    .limit(1);

  if (!approval || approval.entityType !== 'task') throw new Error('Not a task approval');

  const [task] = await db
    .select()
    .from(appTask)
    .where(and(eq(appTask.id, approval.entityId), eq(appTask.orgId, orgId)))
    .limit(1);

  if (!task) throw new Error('Task not found');

  const now = new Date();
  const rejected = await db.transaction(async (tx) => {
    const [decision] = await tx
      .update(appApproval)
      .set({ decision: 'rejected', approverId: session.user.id, decidedAt: now, reason })
      .where(and(eq(appApproval.id, approvalId), eq(appApproval.decision, 'pending')))
      .returning({ id: appApproval.id });
    if (!decision) return false;

    const [reopened] = await tx
      .update(appTask)
      .set({ status: 'rejected', updatedAt: now })
      .where(
        and(
          eq(appTask.id, task.id),
          eq(appTask.approvalId, approvalId),
          eq(appTask.status, 'pending_approval'),
        ),
      )
      .returning({ id: appTask.id });
    if (!reopened) throw new Error('Task approval is no longer actionable');
    return true;
  });
  if (!rejected) return;

  revalidateTaskViews(task);
}

/** Refresh every view a task can appear in (its client org page + its project). */
function revalidateTaskViews(task: { organizationId: string | null; projectId: string | null }) {
  revalidatePath('/approvals');
  if (task.organizationId) revalidatePath(`/organizations/${task.organizationId}`);
  if (task.projectId) revalidatePath(`/projects/${task.projectId}`);
}

async function _sendTaskEmail(organizationId: string | null, _orgId: string, taskId: string) {
  if (!organizationId) return;
  const [org] = await db
    .select({ legalName: appOrganization.legalName, tradeName: appOrganization.tradeName })
    .from(appOrganization)
    .where(eq(appOrganization.id, organizationId))
    .limit(1);

  const [primaryContact] = await db
    .select({ email: appContact.email, name: appContact.name })
    .from(appContact)
    .where(and(eq(appContact.organizationId, organizationId), eq(appContact.isPrimary, true)))
    .limit(1);

  const [task] = await db.select().from(appTask).where(eq(appTask.id, taskId)).limit(1);

  if (!primaryContact?.email || !task || !org) return;

  await sendTaskCompletionEmail({
    to: primaryContact.email,
    customerName: primaryContact.name,
    orgName: org.tradeName ?? org.legalName,
    task: {
      title: task.title,
      description: task.description ?? undefined,
      completionNote: task.completionNote ?? '',
      attachments: (task.attachments as TaskAttachment[]) ?? [],
    },
  });
}

// ---------------------------------------------------------------------------
// Projects collaboration (Stage 1) — assignment + status nudge
// ---------------------------------------------------------------------------

type ActionResult = { ok: true } | { ok: false; error: string };

/** Assign (or clear) a task's owner. CEO/PM only; notifies the new assignee. */
export async function assignTask(taskId: string, assigneeId: string | null): Promise<ActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(MANAGER_ROLES);
  } catch {
    return { ok: false, error: 'Only the CEO or a PM can assign tasks' };
  }
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No org' };

  const [task] = await db
    .select({ id: appTask.id, title: appTask.title, projectId: appTask.projectId })
    .from(appTask)
    .where(and(eq(appTask.id, taskId), eq(appTask.orgId, orgId)))
    .limit(1);
  if (!task) return { ok: false, error: 'Task not found' };

  // A new assignee must belong to the caller's org (no cross-tenant assignment).
  if (assigneeId) {
    const [member] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, assigneeId), eq(users.orgId, orgId)))
      .limit(1);
    if (!member) return { ok: false, error: 'Unknown assignee' };
  }

  await db.update(appTask).set({ assigneeId, updatedAt: new Date() }).where(eq(appTask.id, taskId));

  if (assigneeId && assigneeId !== session.user.id) {
    await notifyUsers([assigneeId], {
      type: 'task_assigned',
      title: 'New task assigned to you',
      body: task.title,
      url: task.projectId ? `/projects/${task.projectId}` : '/my-tasks',
    });
  }

  if (task.projectId) revalidatePath(`/projects/${task.projectId}`);
  revalidatePath('/my-tasks');
  return { ok: true };
}

/**
 * Set a task's planning fields (due date, priority, milestone, assignee).
 * Any field left undefined is untouched; pass '' for a date/milestone/assignee
 * to clear it. Notifies a newly-set assignee, like {@link assignTask}.
 */
export async function updateTaskDetails(
  taskId: string,
  fields: {
    dueDate?: string | null;
    priority?: TaskPriority;
    milestoneId?: string | null;
    assigneeId?: string | null;
  },
): Promise<ActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(INTERNAL_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No org' };

  const [task] = await db
    .select({
      id: appTask.id,
      title: appTask.title,
      projectId: appTask.projectId,
      assigneeId: appTask.assigneeId,
      milestoneId: appTask.milestoneId,
    })
    .from(appTask)
    .where(and(eq(appTask.id, taskId), eq(appTask.orgId, orgId)))
    .limit(1);
  if (!task) return { ok: false, error: 'Task not found' };
  if (!canActOnTask(session.user, task)) {
    return { ok: false, error: 'Only the assignee, CEO, or a PM can update this task' };
  }

  // Ownership (assignee) and milestone moves are CEO/PM only — parity with
  // assignTask. Due date / priority stay editable by the broader set. We gate on
  // an actual change so a non-manager saving unchanged values isn't blocked.
  const isManager = isManagerOrAbove(session.user.role);
  const changingAssignee =
    fields.assigneeId !== undefined && (fields.assigneeId || null) !== task.assigneeId;
  const changingMilestone =
    fields.milestoneId !== undefined && (fields.milestoneId || null) !== task.milestoneId;
  if ((changingAssignee || changingMilestone) && !isManager) {
    return { ok: false, error: 'Only the CEO or a PM can change task ownership or milestone' };
  }

  // A new assignee must belong to the caller's org (no cross-tenant assignment).
  if (changingAssignee && fields.assigneeId) {
    const [member] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, fields.assigneeId), eq(users.orgId, orgId)))
      .limit(1);
    if (!member) return { ok: false, error: 'Unknown assignee' };
  }

  // A new milestone must belong to this task's project.
  if (changingMilestone && fields.milestoneId) {
    if (!task.projectId) return { ok: false, error: 'Task has no project for this milestone' };
    const [m] = await db
      .select({ id: appProjectMilestone.id })
      .from(appProjectMilestone)
      .where(
        and(
          eq(appProjectMilestone.id, fields.milestoneId),
          eq(appProjectMilestone.projectId, task.projectId),
        ),
      )
      .limit(1);
    if (!m) return { ok: false, error: 'Milestone not on this project' };
  }

  const update: Partial<typeof appTask.$inferInsert> = { updatedAt: new Date() };
  if (fields.dueDate !== undefined) {
    update.dueDate = fields.dueDate ? new Date(fields.dueDate) : null;
  }
  if (fields.priority !== undefined) update.priority = fields.priority;
  if (fields.milestoneId !== undefined) update.milestoneId = fields.milestoneId || null;
  if (fields.assigneeId !== undefined) update.assigneeId = fields.assigneeId || null;

  await db.update(appTask).set(update).where(eq(appTask.id, taskId));

  if (fields.assigneeId && fields.assigneeId !== session.user.id) {
    await notifyUsers([fields.assigneeId], {
      type: 'task_assigned',
      title: 'New task assigned to you',
      body: task.title,
      url: task.projectId ? `/projects/${task.projectId}` : '/my-tasks',
    });
  }

  if (task.projectId) revalidatePath(`/projects/${task.projectId}`);
  revalidatePath('/my-tasks');
  return { ok: true };
}

/**
 * CEO/PM nudge: ask one or more employees to update their status on a project.
 * Rides the existing in-app + web-push fan-out (notifyUsers). Recipients are
 * validated to be members of the caller's org.
 */
export async function requestStatusUpdate(
  projectId: string,
  recipientIds: string[],
  message?: string,
): Promise<ActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(MANAGER_ROLES);
  } catch {
    return { ok: false, error: 'Only the CEO or a PM can request status updates' };
  }
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No org' };

  const ids = [...new Set(recipientIds.filter(Boolean))];
  if (ids.length === 0) return { ok: false, error: 'Pick at least one person to nudge' };

  const [project] = await db
    .select({ id: appProject.id, name: appProject.name })
    .from(appProject)
    .where(and(eq(appProject.id, projectId), eq(appProject.orgId, orgId)))
    .limit(1);
  if (!project) return { ok: false, error: 'Project not found' };

  // Only notify recipients who actually belong to the caller's org.
  const members = await db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, ids), eq(users.orgId, orgId)));
  const validIds = members.map((m) => m.id);
  if (validIds.length === 0) return { ok: false, error: 'No valid recipients in your org' };

  const body =
    message?.trim() ||
    `${session.user.name ?? 'A manager'} asked you to update your status on ${project.name}.`;

  await notifyUsers(validIds, {
    type: 'status_request',
    title: `Status update requested · ${project.name}`,
    body,
    url: `/projects/${project.id}`,
  });

  revalidatePath(`/projects/${project.id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Stage 1b / Stage 2 — board status moves, blocked flag, status notes,
// and the batched "Nudge stale" digest.
// ---------------------------------------------------------------------------

/** Statuses a user may move a card into directly. `pending_approval`/`done`
 *  go through `completeTask` (note + approval + client email); `rejected` is a
 *  CEO outcome. */
const FREE_STATUSES: TaskStatus[] = ['open', 'in_progress', 'in_review'];
const FREE_LABEL: Record<string, string> = {
  open: 'To Do',
  in_progress: 'In Progress',
  in_review: 'In Review',
};

/** Close the loop: ping the project owner with a teammate's status note. */
async function notifyProjectOwner(opts: {
  orgId: string;
  projectId: string;
  actorId: string;
  actorName: string | null | undefined;
  taskTitle: string;
  note: string;
}): Promise<void> {
  const [proj] = await db
    .select({ ownerUserId: appProject.ownerUserId })
    .from(appProject)
    .where(and(eq(appProject.id, opts.projectId), eq(appProject.orgId, opts.orgId)))
    .limit(1);
  if (!proj?.ownerUserId || proj.ownerUserId === opts.actorId) return;
  await notifyUsers([proj.ownerUserId], {
    type: 'status_update',
    title: `${opts.actorName ?? 'A teammate'} updated “${opts.taskTitle}”`,
    body: opts.note,
    url: `/projects/${opts.projectId}`,
  });
}

/**
 * Move a card between the "open" sub-columns (To Do / In Progress / In Review)
 * and optionally attach a 1-line status note (logged internally, never client-
 * visible). Updating the status freshens the stale clock.
 */
export async function setTaskStatus(
  taskId: string,
  status: TaskStatus,
  note?: string,
): Promise<ActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(INTERNAL_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No org' };

  if (!FREE_STATUSES.includes(status)) {
    return { ok: false, error: 'Use the completion flow to send a task for approval' };
  }

  const [task] = await db
    .select({
      id: appTask.id,
      title: appTask.title,
      projectId: appTask.projectId,
      assigneeId: appTask.assigneeId,
    })
    .from(appTask)
    .where(and(eq(appTask.id, taskId), eq(appTask.orgId, orgId)))
    .limit(1);
  if (!task) return { ok: false, error: 'Task not found' };
  if (!canActOnTask(session.user, task)) {
    return { ok: false, error: 'Only the assignee, CEO, or a PM can update this task' };
  }

  const now = new Date();
  await db
    .update(appTask)
    .set({ status, lastStatusAt: now, updatedAt: now })
    .where(eq(appTask.id, taskId));

  const trimmed = note?.trim();
  if (trimmed && task.projectId) {
    await db.insert(appProjectUpdate).values({
      orgId,
      projectId: task.projectId,
      title: `Status: ${FREE_LABEL[status] ?? status}`,
      body: trimmed,
      clientVisible: false, // internal status note — never shown to the client
      authorUserId: session.user.id,
    });
    await notifyProjectOwner({
      orgId,
      projectId: task.projectId,
      actorId: session.user.id,
      actorName: session.user.name,
      taskTitle: task.title,
      note: trimmed,
    });
  }

  if (task.projectId) revalidatePath(`/projects/${task.projectId}`);
  revalidatePath('/my-tasks');
  return { ok: true };
}

/**
 * Post a 1-line status update on a task WITHOUT changing its column — the
 * assignee's reply to a nudge. Logs an internal note, freshens the stale clock,
 * and pings the project owner with the answer (closes the loop).
 */
export async function postStatusNote(taskId: string, note: string): Promise<ActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(INTERNAL_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No org' };

  const trimmed = note.trim();
  if (!trimmed) return { ok: false, error: 'Write a short update first' };

  const [task] = await db
    .select({
      id: appTask.id,
      title: appTask.title,
      projectId: appTask.projectId,
      assigneeId: appTask.assigneeId,
    })
    .from(appTask)
    .where(and(eq(appTask.id, taskId), eq(appTask.orgId, orgId)))
    .limit(1);
  if (!task) return { ok: false, error: 'Task not found' };
  if (!canActOnTask(session.user, task)) {
    return { ok: false, error: 'Only the assignee, CEO, or a PM can post a task update' };
  }

  const now = new Date();
  await db.update(appTask).set({ lastStatusAt: now, updatedAt: now }).where(eq(appTask.id, taskId));

  if (task.projectId) {
    await db.insert(appProjectUpdate).values({
      orgId,
      projectId: task.projectId,
      title: 'Status update',
      body: trimmed,
      clientVisible: false,
      authorUserId: session.user.id,
    });
    await notifyProjectOwner({
      orgId,
      projectId: task.projectId,
      actorId: session.user.id,
      actorName: session.user.name,
      taskTitle: task.title,
      note: trimmed,
    });
    revalidatePath(`/projects/${task.projectId}`);
  }
  revalidatePath('/my-tasks');
  return { ok: true };
}

/** Flag/unflag a task as blocked (a card overlay, not a column). */
export async function setTaskBlocked(
  taskId: string,
  blocked: boolean,
  reason?: string,
): Promise<ActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(INTERNAL_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No org' };

  const [task] = await db
    .select({ id: appTask.id, projectId: appTask.projectId, assigneeId: appTask.assigneeId })
    .from(appTask)
    .where(and(eq(appTask.id, taskId), eq(appTask.orgId, orgId)))
    .limit(1);
  if (!task) return { ok: false, error: 'Task not found' };
  if (!canActOnTask(session.user, task)) {
    return { ok: false, error: 'Only the assignee, CEO, or a PM can block this task' };
  }

  await db
    .update(appTask)
    .set({
      isBlocked: blocked,
      blockedReason: blocked ? reason?.trim() || null : null,
      lastStatusAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(appTask.id, taskId));

  if (task.projectId) revalidatePath(`/projects/${task.projectId}`);
  revalidatePath('/my-tasks');
  return { ok: true };
}

/**
 * Batched "Nudge stale": pings each assignee ONCE about their project tasks
 * that are overdue or have had no status update in `staleDays`, honoring a
 * per-task 24h cooldown. CEO/PM only — the anti-spam default over per-card pings.
 */
export async function nudgeStale(
  projectId: string,
  staleDays = 3,
): Promise<{ ok: true; recipients: number; tasks: number } | { ok: false; error: string }> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(MANAGER_ROLES);
  } catch {
    return { ok: false, error: 'Only the CEO or a PM can nudge' };
  }
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No org' };

  const [project] = await db
    .select({ id: appProject.id, name: appProject.name })
    .from(appProject)
    .where(and(eq(appProject.id, projectId), eq(appProject.orgId, orgId)))
    .limit(1);
  if (!project) return { ok: false, error: 'Project not found' };

  const now = Date.now();
  const staleCutoff = now - staleDays * 86_400_000;
  const cooldownCutoff = now - 86_400_000; // 24h

  const rows = await db
    .select({
      id: appTask.id,
      title: appTask.title,
      assigneeId: appTask.assigneeId,
      dueDate: appTask.dueDate,
      lastStatusAt: appTask.lastStatusAt,
      lastNudgedAt: appTask.lastNudgedAt,
      createdAt: appTask.createdAt,
    })
    .from(appTask)
    .where(
      and(
        eq(appTask.orgId, orgId),
        eq(appTask.projectId, projectId),
        isNotNull(appTask.assigneeId),
        inArray(appTask.status, ['open', 'in_progress', 'in_review', 'pending_approval']),
      ),
    );

  const stale = rows.filter((t) => {
    if (t.lastNudgedAt && t.lastNudgedAt.getTime() > cooldownCutoff) return false;
    const overdue = t.dueDate != null && t.dueDate.getTime() < now;
    const lastTouch = (t.lastStatusAt ?? t.createdAt).getTime();
    return overdue || lastTouch < staleCutoff;
  });
  if (stale.length === 0) return { ok: true, recipients: 0, tasks: 0 };

  const byAssignee = new Map<string, typeof stale>();
  for (const t of stale) {
    const list = byAssignee.get(t.assigneeId as string) ?? [];
    list.push(t);
    byAssignee.set(t.assigneeId as string, list);
  }

  const stamp = new Date();
  for (const [assigneeId, list] of byAssignee) {
    const titles = list
      .slice(0, 3)
      .map((t) => t.title)
      .join(', ');
    await notifyUsers([assigneeId], {
      type: 'status_request',
      title: `${list.length} task${list.length === 1 ? '' : 's'} need a status update`,
      body: `On ${project.name}: ${titles}${list.length > 3 ? '…' : ''}`,
      url: `/projects/${project.id}`,
    });
    await db
      .update(appTask)
      .set({ lastNudgedAt: stamp })
      .where(
        inArray(
          appTask.id,
          list.map((t) => t.id),
        ),
      );
  }

  revalidatePath(`/projects/${project.id}`);
  return { ok: true, recipients: byAssignee.size, tasks: stale.length };
}

// ─────────────────────────────────────────────────────────────────────────────
// Slice 1 — within-column reorder (fractional position from the board).
// ─────────────────────────────────────────────────────────────────────────────

export async function reorderTask(taskId: string, position: number): Promise<ActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(INTERNAL_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No org' };
  if (!Number.isFinite(position)) return { ok: false, error: 'Invalid position' };

  const [task] = await db
    .select({ id: appTask.id, projectId: appTask.projectId, assigneeId: appTask.assigneeId })
    .from(appTask)
    .where(and(eq(appTask.id, taskId), eq(appTask.orgId, orgId)))
    .limit(1);
  if (!task) return { ok: false, error: 'Task not found' };
  if (!canActOnTask(session.user, task)) {
    return { ok: false, error: 'Only the assignee, CEO, or a PM can reorder this task' };
  }

  await db.update(appTask).set({ position, updatedAt: new Date() }).where(eq(appTask.id, taskId));
  if (task.projectId) revalidatePath(`/projects/${task.projectId}`);
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// Slice 4 — task dependencies (taskId is blocked by dependsOnTaskId).
// ─────────────────────────────────────────────────────────────────────────────

export async function addTaskDependency(
  taskId: string,
  dependsOnTaskId: string,
): Promise<ActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(INTERNAL_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No org' };
  if (taskId === dependsOnTaskId) return { ok: false, error: 'A task cannot depend on itself' };

  // Both tasks must belong to the same project in the caller's org. Dependencies
  // across projects make planning and completion semantics ambiguous.
  const owned = await db
    .select({ id: appTask.id, projectId: appTask.projectId, assigneeId: appTask.assigneeId })
    .from(appTask)
    .where(and(inArray(appTask.id, [taskId, dependsOnTaskId]), eq(appTask.orgId, orgId)));
  if (owned.length !== 2) return { ok: false, error: 'Task not found' };
  const task = owned.find((item) => item.id === taskId);
  const dependency = owned.find((item) => item.id === dependsOnTaskId);
  if (!task || !canActOnTask(session.user, task)) {
    return { ok: false, error: 'Only the assignee, CEO, or a PM can change this dependency' };
  }
  if (!task?.projectId || task.projectId !== dependency?.projectId) {
    return { ok: false, error: 'Task dependencies must be within one project' };
  }
  const projectId = task.projectId;

  // Serialize edits to one project. The graph check and insert must share the
  // same lock or two simultaneous requests can each introduce half a cycle.
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${projectId}))`);
    const edges = await tx
      .select({
        taskId: appTaskDependency.taskId,
        dependsOnTaskId: appTaskDependency.dependsOnTaskId,
      })
      .from(appTaskDependency)
      .innerJoin(appTask, eq(appTaskDependency.taskId, appTask.id))
      .where(and(eq(appTask.projectId, projectId), eq(appTask.orgId, orgId)));
    if (wouldCreateTaskDependencyCycle(taskId, dependsOnTaskId, edges)) {
      throw new Error('That would create a circular dependency');
    }
    await tx.insert(appTaskDependency).values({ taskId, dependsOnTaskId }).onConflictDoNothing();
  });

  if (projectId) revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}

export async function removeTaskDependency(
  taskId: string,
  dependsOnTaskId: string,
): Promise<ActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(INTERNAL_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No org' };

  const [task] = await db
    .select({ id: appTask.id, projectId: appTask.projectId, assigneeId: appTask.assigneeId })
    .from(appTask)
    .where(and(eq(appTask.id, taskId), eq(appTask.orgId, orgId)))
    .limit(1);
  if (!task) return { ok: false, error: 'Task not found' };
  if (!canActOnTask(session.user, task)) {
    return { ok: false, error: 'Only the assignee, CEO, or a PM can change this dependency' };
  }

  await db
    .delete(appTaskDependency)
    .where(
      and(
        eq(appTaskDependency.taskId, taskId),
        eq(appTaskDependency.dependsOnTaskId, dependsOnTaskId),
      ),
    );
  if (task.projectId) revalidatePath(`/projects/${task.projectId}`);
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// Assign/clear a task's milestone from the milestone manager (CEO/PM only,
// parity with updateTaskDetails). Pass null to remove it from a milestone.
// ─────────────────────────────────────────────────────────────────────────────

export async function setTaskMilestone(
  taskId: string,
  milestoneId: string | null,
): Promise<ActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(MANAGER_ROLES);
  } catch {
    return { ok: false, error: 'Only the CEO or a PM can change a task’s milestone' };
  }
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No org' };

  const [task] = await db
    .select({ id: appTask.id, projectId: appTask.projectId })
    .from(appTask)
    .where(and(eq(appTask.id, taskId), eq(appTask.orgId, orgId)))
    .limit(1);
  if (!task) return { ok: false, error: 'Task not found' };

  if (milestoneId) {
    if (!task.projectId) return { ok: false, error: 'Task has no project for this milestone' };
    const [m] = await db
      .select({ id: appProjectMilestone.id })
      .from(appProjectMilestone)
      .where(
        and(
          eq(appProjectMilestone.id, milestoneId),
          eq(appProjectMilestone.projectId, task.projectId),
        ),
      )
      .limit(1);
    if (!m) return { ok: false, error: 'Milestone not on this project' };
  }

  await db
    .update(appTask)
    .set({ milestoneId: milestoneId || null, updatedAt: new Date() })
    .where(eq(appTask.id, taskId));
  if (task.projectId) revalidatePath(`/projects/${task.projectId}`);
  return { ok: true };
}
