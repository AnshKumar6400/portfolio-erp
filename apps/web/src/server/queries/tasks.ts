import 'server-only';
import {
  appApproval,
  appOrganization,
  appProject,
  appTask,
  appTaskDependency,
  users,
} from '@/db/schema';
import { db } from '@/lib/db';
import { and, asc, desc, eq, gte, isNotNull, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

export type TaskRow = typeof appTask.$inferSelect;

// Second alias on the users table for the assignee join (createdBy uses `users`).
const assigneeUser = alias(users, 'assignee_user');

export interface TaskWithMeta extends TaskRow {
  createdByName: string | null;
  completedByName: string | null;
  orgName: string | null;
  assigneeName: string | null;
  /** Count of this task's blockers still open (slice 4); set by project query. */
  blockedByOpen?: number;
}

export async function listTasks(organizationId: string, orgId: string): Promise<TaskWithMeta[]> {
  const rows = await db
    .select({
      task: appTask,
      createdByName: users.name,
      orgName: appOrganization.legalName,
      assigneeName: assigneeUser.name,
    })
    .from(appTask)
    .leftJoin(users, eq(appTask.createdBy, users.id))
    .leftJoin(appOrganization, eq(appTask.organizationId, appOrganization.id))
    .leftJoin(assigneeUser, eq(appTask.assigneeId, assigneeUser.id))
    .where(and(eq(appTask.organizationId, organizationId), eq(appTask.orgId, orgId)))
    .orderBy(desc(appTask.createdAt));

  return rows.map((r) => ({
    ...r.task,
    createdByName: r.createdByName ?? null,
    completedByName: null,
    orgName: r.orgName ?? null,
    assigneeName: r.assigneeName ?? null,
  }));
}

/** Tasks belonging to a single project (the work items under that project). */
export async function listTasksByProject(
  projectId: string,
  orgId: string,
): Promise<TaskWithMeta[]> {
  const rows = await db
    .select({
      task: appTask,
      createdByName: users.name,
      orgName: appOrganization.legalName,
      assigneeName: assigneeUser.name,
      blockedByOpen: sql<number>`(
        SELECT COUNT(*)::int FROM app_task_dependency d
        JOIN app_task bt ON bt.id = d.depends_on_task_id
        WHERE d.task_id = ${appTask.id} AND bt.status NOT IN ('done', 'rejected')
      )`,
    })
    .from(appTask)
    .leftJoin(users, eq(appTask.createdBy, users.id))
    .leftJoin(appOrganization, eq(appTask.organizationId, appOrganization.id))
    .leftJoin(assigneeUser, eq(appTask.assigneeId, assigneeUser.id))
    .where(and(eq(appTask.projectId, projectId), eq(appTask.orgId, orgId)))
    // position first (kanban within-column order), then newest.
    .orderBy(asc(appTask.position), desc(appTask.createdAt));

  return rows.map((r) => ({
    ...r.task,
    createdByName: r.createdByName ?? null,
    completedByName: null,
    orgName: r.orgName ?? null,
    assigneeName: r.assigneeName ?? null,
    blockedByOpen: Number(r.blockedByOpen ?? 0),
  }));
}

/** Project tasks usable as dependency candidates (id + title + status). */
export async function listTaskDepCandidates(
  projectId: string,
  orgId: string,
): Promise<{ id: string; title: string; status: string }[]> {
  return db
    .select({ id: appTask.id, title: appTask.title, status: appTask.status })
    .from(appTask)
    .where(and(eq(appTask.projectId, projectId), eq(appTask.orgId, orgId)))
    .orderBy(asc(appTask.title));
}

/** Dependency edges for a project's tasks: taskId → blocker task ids. */
export async function listTaskDependencies(
  projectId: string,
  orgId: string,
): Promise<Record<string, string[]>> {
  const rows = await db
    .select({
      taskId: appTaskDependency.taskId,
      dependsOnTaskId: appTaskDependency.dependsOnTaskId,
    })
    .from(appTaskDependency)
    .innerJoin(appTask, eq(appTask.id, appTaskDependency.taskId))
    .where(and(eq(appTask.projectId, projectId), eq(appTask.orgId, orgId)));
  const map: Record<string, string[]> = {};
  for (const r of rows) {
    const list = map[r.taskId] ?? [];
    list.push(r.dependsOnTaskId);
    map[r.taskId] = list;
  }
  return map;
}

export interface OrgEmployee {
  id: string;
  name: string | null;
  email: string;
  role: string;
}

/** Active internal employees of an org (excludes external client/vendor roles). */
export async function getOrgEmployees(orgId: string): Promise<OrgEmployee[]> {
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role })
    .from(users)
    .where(and(eq(users.orgId, orgId), eq(users.isActive, true)))
    .orderBy(asc(users.name));
  return rows.filter((r) => r.role !== 'client' && r.role !== 'vendor');
}

// Extends TaskWithMeta so My Tasks rows are reusable by the Kanban board.
export interface MyTaskRow extends TaskWithMeta {
  projectName: string | null;
  projectCode: string | null;
}

/** Cross-project "My Tasks": a user's open assigned work, soonest-due first. */
export async function listMyTasks(userId: string, orgId: string): Promise<MyTaskRow[]> {
  const rows = await db
    .select({
      task: appTask,
      projectName: appProject.name,
      projectCode: appProject.code,
      assigneeName: assigneeUser.name,
    })
    .from(appTask)
    .leftJoin(appProject, eq(appTask.projectId, appProject.id))
    .leftJoin(assigneeUser, eq(appTask.assigneeId, assigneeUser.id))
    .where(
      and(
        eq(appTask.orgId, orgId),
        eq(appTask.assigneeId, userId),
        ne(appTask.status, 'done'),
        ne(appTask.status, 'rejected'),
      ),
    )
    // NULLs-last on due date so dated tasks surface first, then by recency.
    .orderBy(sql`${appTask.dueDate} asc nulls last`, desc(appTask.createdAt));

  return rows.map((r) => ({
    ...r.task,
    createdByName: null,
    completedByName: null,
    orgName: null,
    assigneeName: r.assigneeName ?? null,
    projectName: r.projectName ?? null,
    projectCode: r.projectCode ?? null,
  }));
}

export interface CompletedActivityRow {
  id: string;
  title: string;
  completedAt: Date;
  completedByName: string | null;
  projectId: string | null;
  projectName: string | null;
  projectCode: string | null;
}

/**
 * Recently completed tasks across all projects (for the global Activity page),
 * newest first. `completedBy` is whoever marked it done.
 */
export async function listCompletedActivity(
  orgId: string,
  days = 30,
): Promise<CompletedActivityRow[]> {
  const since = new Date(Date.now() - days * 86_400_000);
  const completedByUser = alias(users, 'completed_by_user');
  const rows = await db
    .select({
      id: appTask.id,
      title: appTask.title,
      completedAt: appTask.completedAt,
      completedByName: completedByUser.name,
      projectId: appTask.projectId,
      projectName: appProject.name,
      projectCode: appProject.code,
    })
    .from(appTask)
    .leftJoin(completedByUser, eq(appTask.completedBy, completedByUser.id))
    .leftJoin(appProject, eq(appTask.projectId, appProject.id))
    .where(
      and(
        eq(appTask.orgId, orgId),
        eq(appTask.status, 'done'),
        isNotNull(appTask.completedAt),
        gte(appTask.completedAt, since),
      ),
    )
    .orderBy(desc(appTask.completedAt));

  return rows
    .filter((r): r is typeof r & { completedAt: Date } => r.completedAt != null)
    .map((r) => ({
      id: r.id,
      title: r.title,
      completedAt: r.completedAt,
      completedByName: r.completedByName ?? null,
      projectId: r.projectId,
      projectName: r.projectName ?? null,
      projectCode: r.projectCode ?? null,
    }));
}

export async function getTask(id: string, orgId: string): Promise<TaskRow | null> {
  const [row] = await db
    .select()
    .from(appTask)
    .where(and(eq(appTask.id, id), eq(appTask.orgId, orgId)))
    .limit(1);
  return row ?? null;
}

export interface PendingTaskApproval {
  approvalId: string;
  taskId: string;
  taskTitle: string;
  /** Null for internal project work without a client organization. */
  orgName: string | null;
  requestedByName: string | null;
  requestedByEmail: string | null;
  createdAt: Date;
}

export async function listPendingTaskApprovals(orgId: string): Promise<PendingTaskApproval[]> {
  const rows = await db
    .select({
      approvalId: appApproval.id,
      taskId: appTask.id,
      taskTitle: appTask.title,
      orgName: appOrganization.legalName,
      requestedByName: users.name,
      requestedByEmail: users.email,
      createdAt: appApproval.createdAt,
    })
    .from(appApproval)
    .innerJoin(appTask, sql`${appApproval.entityId} = ${appTask.id}::text`)
    // Internal project tasks intentionally have no client organization. Keep
    // their approvals visible to the CEO rather than losing them to an inner join.
    .leftJoin(appOrganization, eq(appTask.organizationId, appOrganization.id))
    .innerJoin(users, eq(appApproval.requestedBy, users.id))
    .where(
      and(
        eq(appApproval.entityType, 'task'),
        eq(appApproval.decision, 'pending'),
        eq(appTask.orgId, orgId),
      ),
    )
    .orderBy(desc(appApproval.createdAt));

  return rows as PendingTaskApproval[];
}
