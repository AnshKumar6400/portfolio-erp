import 'server-only';

import {
  appContact,
  appDeliverable,
  appOrganization,
  appProject,
  appProjectMilestone,
  appProjectUpdate,
  appTask,
  type projectStatus,
} from '@/db/schema';
import { db } from '@/lib/db';
import { and, asc, count, desc, eq, ilike, isNotNull, or, sql } from 'drizzle-orm';

/** Per-milestone task roll-up (slice 2): total + done counts for a project. */
async function milestoneTaskCounts(
  projectId: string,
): Promise<Map<string, { total: number; done: number }>> {
  const map = new Map<string, { total: number; done: number }>();
  try {
    const rows = await db
      .select({
        milestoneId: appTask.milestoneId,
        total: sql<number>`count(*)::int`,
        done: sql<number>`count(*) filter (where ${appTask.status} = 'done')::int`,
      })
      .from(appTask)
      .where(and(eq(appTask.projectId, projectId), isNotNull(appTask.milestoneId)))
      .groupBy(appTask.milestoneId);
    for (const r of rows) {
      if (r.milestoneId) map.set(r.milestoneId, { total: Number(r.total), done: Number(r.done) });
    }
  } catch {
    /* pre-0017 / no tasks — empty roll-up */
  }
  return map;
}

export interface ProjectListRow {
  id: string;
  code: string;
  name: string;
  status: string;
  type: string;
  percentComplete: number;
  clientVisible: boolean;
  organizationId: string | null;
  organizationName: string | null;
  updatedAt: Date;
}

export interface ProjectListOptions {
  search?: string;
  status?: (typeof projectStatus.enumValues)[number];
  page?: number;
  pageSize?: number;
}

export interface ProjectListResult {
  rows: ProjectListRow[];
  total: number;
}

/** Internal project list, scoped to the active org and paged for large portfolios. */
export async function listProjects(
  orgId: string,
  { search, status, page = 1, pageSize = 25 }: ProjectListOptions = {},
): Promise<ProjectListResult> {
  const normalizedSearch = search?.trim();
  const filters = [eq(appProject.orgId, orgId)];
  if (normalizedSearch) {
    const pattern = `%${normalizedSearch.replaceAll('%', '\\%').replaceAll('_', '\\_')}%`;
    const searchFilter = or(ilike(appProject.name, pattern), ilike(appProject.code, pattern));
    if (searchFilter) filters.push(searchFilter);
  }
  if (status) filters.push(eq(appProject.status, status));
  const where = and(...filters);
  const safePage = Math.max(1, Math.floor(page));
  const safePageSize = Math.min(100, Math.max(1, Math.floor(pageSize)));

  const [countResult] = await db.select({ total: count() }).from(appProject).where(where);
  const rows = await db
    .select({
      id: appProject.id,
      code: appProject.code,
      name: appProject.name,
      status: appProject.status,
      type: appProject.type,
      percentComplete: appProject.percentComplete,
      clientVisible: appProject.clientVisible,
      organizationId: appProject.organizationId,
      organizationName: appOrganization.tradeName,
      organizationLegal: appOrganization.legalName,
      updatedAt: appProject.updatedAt,
    })
    .from(appProject)
    .leftJoin(appOrganization, eq(appProject.organizationId, appOrganization.id))
    .where(where)
    .orderBy(desc(appProject.updatedAt))
    .limit(safePageSize)
    .offset((safePage - 1) * safePageSize);

  return {
    total: Number(countResult?.total ?? 0),
    rows: rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      status: r.status,
      type: r.type,
      percentComplete: r.percentComplete,
      clientVisible: r.clientVisible,
      organizationId: r.organizationId,
      organizationName: r.organizationName ?? r.organizationLegal ?? null,
      updatedAt: r.updatedAt,
    })),
  };
}

export interface MilestoneRow {
  id: string;
  name: string;
  description: string | null;
  status: string;
  sortOrder: number;
  clientVisible: boolean;
  dueDate: Date | null;
  /** Original committed due date (migration 0020) — for an honest slip display. */
  baselineDueDate: Date | null;
  completedAt: Date | null;
  billingAmount: string;
  /** Task roll-up (slice 2): linked task counts. */
  taskTotal: number;
  taskDone: number;
}

export interface DeliverableRow {
  id: string;
  title: string;
  kind: string;
  fileName: string;
  fileSize: number | null;
  status: string;
  clientVisible: boolean;
  milestoneId: string | null;
  createdAt: Date;
}

export interface ProjectUpdateRow {
  id: string;
  title: string;
  body: string | null;
  clientVisible: boolean;
  milestoneId: string | null;
  createdAt: Date;
}

export interface ProjectDetail {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: string;
  type: string;
  billingMode: string;
  percentComplete: number;
  clientVisible: boolean;
  organizationId: string | null;
  organizationName: string | null;
  /** Primary contact of the linked client org — where milestone emails go. */
  recipientName: string | null;
  recipientEmail: string | null;
  milestones: MilestoneRow[];
  deliverables: DeliverableRow[];
  updates: ProjectUpdateRow[];
}

/** Full internal project detail (milestones + deliverables + updates). */
export async function getProjectDetail(
  projectId: string,
  orgId: string,
): Promise<ProjectDetail | null> {
  const [project] = await db
    .select({
      id: appProject.id,
      code: appProject.code,
      name: appProject.name,
      description: appProject.description,
      status: appProject.status,
      type: appProject.type,
      billingMode: appProject.billingMode,
      percentComplete: appProject.percentComplete,
      clientVisible: appProject.clientVisible,
      organizationId: appProject.organizationId,
      organizationName: appOrganization.tradeName,
      organizationLegal: appOrganization.legalName,
    })
    .from(appProject)
    .leftJoin(appOrganization, eq(appProject.organizationId, appOrganization.id))
    .where(and(eq(appProject.id, projectId), eq(appProject.orgId, orgId)))
    .limit(1);

  if (!project) return null;

  // Primary contact of the linked client org — the address milestone emails and
  // the progress link are sent to.
  let recipientName: string | null = null;
  let recipientEmail: string | null = null;
  if (project.organizationId) {
    const [contact] = await db
      .select({ name: appContact.name, email: appContact.email })
      .from(appContact)
      .where(
        and(
          eq(appContact.organizationId, project.organizationId),
          eq(appContact.isPrimary, true),
          eq(appContact.isActive, true),
        ),
      )
      .limit(1);
    recipientName = contact?.name ?? null;
    recipientEmail = contact?.email ?? null;
  }

  const milestones = await db
    .select()
    .from(appProjectMilestone)
    .where(eq(appProjectMilestone.projectId, projectId))
    .orderBy(asc(appProjectMilestone.sortOrder), asc(appProjectMilestone.createdAt));
  const mCounts = await milestoneTaskCounts(projectId);

  const deliverables = await db
    .select()
    .from(appDeliverable)
    .where(eq(appDeliverable.projectId, projectId))
    .orderBy(desc(appDeliverable.createdAt));

  const updates = await db
    .select()
    .from(appProjectUpdate)
    .where(eq(appProjectUpdate.projectId, projectId))
    .orderBy(desc(appProjectUpdate.createdAt));

  return {
    id: project.id,
    code: project.code,
    name: project.name,
    description: project.description,
    status: project.status,
    type: project.type,
    billingMode: project.billingMode,
    percentComplete: project.percentComplete,
    clientVisible: project.clientVisible,
    organizationId: project.organizationId,
    organizationName: project.organizationName ?? project.organizationLegal ?? null,
    recipientName,
    recipientEmail,
    milestones: milestones.map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description,
      status: m.status,
      sortOrder: m.sortOrder,
      clientVisible: m.clientVisible,
      dueDate: m.dueDate,
      baselineDueDate: m.baselineDueDate,
      completedAt: m.completedAt,
      billingAmount: m.billingAmount,
      taskTotal: mCounts.get(m.id)?.total ?? 0,
      taskDone: mCounts.get(m.id)?.done ?? 0,
    })),
    deliverables: deliverables.map((d) => ({
      id: d.id,
      title: d.title,
      kind: d.kind,
      fileName: d.fileName,
      fileSize: d.fileSize,
      status: d.status,
      clientVisible: d.clientVisible,
      milestoneId: d.milestoneId,
      createdAt: d.createdAt,
    })),
    updates: updates.map((u) => ({
      id: u.id,
      title: u.title,
      body: u.body,
      clientVisible: u.clientVisible,
      milestoneId: u.milestoneId,
      createdAt: u.createdAt,
    })),
  };
}

export interface ClientProjectView {
  id: string;
  name: string;
  description: string | null;
  status: string;
  percentComplete: number;
  milestones: MilestoneRow[];
  deliverables: DeliverableRow[];
  updates: ProjectUpdateRow[];
}

/**
 * Single published project by id (no org/contact scoping beyond orgId) — backs
 * the public, token-authenticated share link. Returns null unless the project
 * exists and is clientVisible. Only client-visible children are included.
 */
export async function getClientProjectById(
  projectId: string,
  orgId: string,
): Promise<ClientProjectView | null> {
  const [p] = await db
    .select()
    .from(appProject)
    .where(
      and(
        eq(appProject.id, projectId),
        eq(appProject.orgId, orgId),
        eq(appProject.clientVisible, true),
      ),
    )
    .limit(1);
  if (!p) return null;

  const milestones = await db
    .select()
    .from(appProjectMilestone)
    .where(
      and(eq(appProjectMilestone.projectId, p.id), eq(appProjectMilestone.clientVisible, true)),
    )
    .orderBy(asc(appProjectMilestone.sortOrder), asc(appProjectMilestone.createdAt));
  const mCounts = await milestoneTaskCounts(p.id);

  const deliverables = await db
    .select()
    .from(appDeliverable)
    .where(
      and(
        eq(appDeliverable.projectId, p.id),
        eq(appDeliverable.clientVisible, true),
        eq(appDeliverable.status, 'published'),
      ),
    )
    .orderBy(desc(appDeliverable.createdAt));

  const updates = await db
    .select()
    .from(appProjectUpdate)
    .where(and(eq(appProjectUpdate.projectId, p.id), eq(appProjectUpdate.clientVisible, true)))
    .orderBy(desc(appProjectUpdate.createdAt));

  return {
    id: p.id,
    name: p.name,
    description: p.description,
    status: p.status,
    percentComplete: p.percentComplete,
    milestones: milestones.map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description,
      status: m.status,
      sortOrder: m.sortOrder,
      clientVisible: m.clientVisible,
      dueDate: m.dueDate,
      baselineDueDate: m.baselineDueDate,
      completedAt: m.completedAt,
      billingAmount: m.billingAmount,
      taskTotal: mCounts.get(m.id)?.total ?? 0,
      taskDone: mCounts.get(m.id)?.done ?? 0,
    })),
    deliverables: deliverables.map((d) => ({
      id: d.id,
      title: d.title,
      kind: d.kind,
      fileName: d.fileName,
      fileSize: d.fileSize,
      status: d.status,
      clientVisible: d.clientVisible,
      milestoneId: d.milestoneId,
      createdAt: d.createdAt,
    })),
    updates: updates.map((u) => ({
      id: u.id,
      title: u.title,
      body: u.body,
      clientVisible: u.clientVisible,
      milestoneId: u.milestoneId,
      createdAt: u.createdAt,
    })),
  };
}

/**
 * Client-portal view: only published (clientVisible) projects for the given
 * customer organization, with only client-visible milestones/deliverables/updates.
 */
export async function getClientProjects(
  organizationId: string,
  orgId: string,
): Promise<ClientProjectView[]> {
  const projects = await db
    .select()
    .from(appProject)
    .where(
      and(
        eq(appProject.orgId, orgId),
        eq(appProject.organizationId, organizationId),
        eq(appProject.clientVisible, true),
      ),
    )
    .orderBy(desc(appProject.updatedAt));

  const views: ClientProjectView[] = [];
  for (const p of projects) {
    const milestones = await db
      .select()
      .from(appProjectMilestone)
      .where(
        and(eq(appProjectMilestone.projectId, p.id), eq(appProjectMilestone.clientVisible, true)),
      )
      .orderBy(asc(appProjectMilestone.sortOrder), asc(appProjectMilestone.createdAt));
    const mCounts = await milestoneTaskCounts(p.id);

    const deliverables = await db
      .select()
      .from(appDeliverable)
      .where(
        and(
          eq(appDeliverable.projectId, p.id),
          eq(appDeliverable.clientVisible, true),
          eq(appDeliverable.status, 'published'),
        ),
      )
      .orderBy(desc(appDeliverable.createdAt));

    const updates = await db
      .select()
      .from(appProjectUpdate)
      .where(and(eq(appProjectUpdate.projectId, p.id), eq(appProjectUpdate.clientVisible, true)))
      .orderBy(desc(appProjectUpdate.createdAt));

    views.push({
      id: p.id,
      name: p.name,
      description: p.description,
      status: p.status,
      percentComplete: p.percentComplete,
      milestones: milestones.map((m) => ({
        id: m.id,
        name: m.name,
        description: m.description,
        status: m.status,
        sortOrder: m.sortOrder,
        clientVisible: m.clientVisible,
        dueDate: m.dueDate,
        baselineDueDate: m.baselineDueDate,
        completedAt: m.completedAt,
        billingAmount: m.billingAmount,
        taskTotal: mCounts.get(m.id)?.total ?? 0,
        taskDone: mCounts.get(m.id)?.done ?? 0,
      })),
      deliverables: deliverables.map((d) => ({
        id: d.id,
        title: d.title,
        kind: d.kind,
        fileName: d.fileName,
        fileSize: d.fileSize,
        status: d.status,
        clientVisible: d.clientVisible,
        milestoneId: d.milestoneId,
        createdAt: d.createdAt,
      })),
      updates: updates.map((u) => ({
        id: u.id,
        title: u.title,
        body: u.body,
        clientVisible: u.clientVisible,
        milestoneId: u.milestoneId,
        createdAt: u.createdAt,
      })),
    });
  }

  return views;
}
