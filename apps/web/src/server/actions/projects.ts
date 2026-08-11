'use server';

import {
  appContact,
  appOrganization,
  appProject,
  appProjectMilestone,
  appProjectUpdate,
  appTask,
  users,
} from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { escapeHtml } from '@/lib/escape-html';
import { logger } from '@/lib/logger';
import { notifyUsers } from '@/lib/notify';
import { generateProjectShareToken } from '@/lib/project-share-token';
import { MANAGER_ROLES } from '@/lib/roles';
import { and, asc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

const WRITE_ROLES = MANAGER_ROLES;
const MILESTONE_STATUSES = ['planned', 'in_progress', 'completed', 'blocked'] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

function revalidateProject(projectId: string) {
  revalidatePath('/projects');
  revalidatePath(`/projects/${projectId}`);
  revalidatePath('/portal/customer/projects');
}

async function requireOrg() {
  const session = await requireRole(WRITE_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');
  return { session, orgId };
}

// ── Projects ─────────────────────────────────────────────────────────────────

const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(255),
  type: z.enum(['design', 'ems', 'consulting']),
  billingMode: z.enum(['fixed_fee', 'time_and_material', 'milestone']),
  organizationId: z.string().uuid().optional(),
  description: z.string().trim().max(4000).optional(),
});

async function nextProjectCode(orgId: string): Promise<string> {
  const year = new Date().getFullYear();
  const existing = await db
    .select({ id: appProject.id })
    .from(appProject)
    .where(eq(appProject.orgId, orgId));
  let seq = existing.length + 1;
  // `code` is globally unique — bump on the rare collision.
  for (let i = 0; i < 50; i++) {
    const code = `PRJ-${year}-${String(seq).padStart(3, '0')}`;
    const [clash] = await db
      .select({ id: appProject.id })
      .from(appProject)
      .where(eq(appProject.code, code))
      .limit(1);
    if (!clash) return code;
    seq++;
  }
  return `PRJ-${year}-${Date.now().toString(36)}`;
}

export async function createProject(input: z.infer<typeof createProjectSchema>) {
  const { session, orgId } = await requireOrg();
  const data = createProjectSchema.parse(input);

  const code = await nextProjectCode(orgId);
  const [row] = await db
    .insert(appProject)
    .values({
      orgId,
      code,
      name: data.name,
      type: data.type,
      billingMode: data.billingMode,
      organizationId: data.organizationId ?? null,
      description: data.description ?? null,
      status: 'draft',
      ownerUserId: session.user.id,
    })
    .returning({ id: appProject.id });

  if (!row) throw new Error('Failed to create project');
  revalidateProject(row.id);
  return { ok: true as const, id: row.id };
}

const updateProjectSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(255).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  organizationId: z.string().uuid().nullable().optional(),
  status: z.enum(['draft', 'active', 'on_hold', 'completed', 'cancelled']).optional(),
  clientVisible: z.boolean().optional(),
});

export async function updateProject(input: z.infer<typeof updateProjectSchema>) {
  const { orgId } = await requireOrg();
  const data = updateProjectSchema.parse(input);

  const existing = await assertProject(data.id, orgId);

  // Detect the draft → published transition so we can email the client the link.
  const justPublished = data.clientVisible === true && !existing.clientVisible;

  await db
    .update(appProject)
    .set({
      ...(data.name !== undefined && { name: data.name }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.organizationId !== undefined && { organizationId: data.organizationId }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.clientVisible !== undefined && { clientVisible: data.clientVisible }),
      updatedAt: new Date(),
    })
    .where(and(eq(appProject.id, data.id), eq(appProject.orgId, orgId)));

  if (justPublished) {
    const project: ProjectRow = {
      ...existing,
      ...(data.name !== undefined && { name: data.name }),
      ...(data.organizationId !== undefined && { organizationId: data.organizationId }),
      clientVisible: true,
    };
    await notifyProjectPublished(project).catch((err) =>
      logger.error('notifyProjectPublished failed', { projectId: project.id, error: err }),
    );
  }

  revalidateProject(data.id);
  return { ok: true as const };
}

// ── Milestones ───────────────────────────────────────────────────────────────

const addMilestoneSchema = z.object({
  projectId: z.string().uuid(),
  name: z.string().trim().min(2).max(255),
  description: z.string().trim().max(2000).optional(),
  dueDate: z.coerce.date().optional(),
  billingAmount: z.coerce.number().min(0).optional(),
  clientVisible: z.boolean().optional(),
});

export async function addMilestone(input: z.infer<typeof addMilestoneSchema>) {
  const { orgId } = await requireOrg();
  const data = addMilestoneSchema.parse(input);

  const project = await assertProject(data.projectId, orgId);

  const siblings = await db
    .select({ id: appProjectMilestone.id })
    .from(appProjectMilestone)
    .where(eq(appProjectMilestone.projectId, project.id));

  await db.insert(appProjectMilestone).values({
    projectId: project.id,
    name: data.name,
    description: data.description ?? null,
    dueDate: data.dueDate ?? null,
    billingAmount: String(data.billingAmount ?? 0),
    sortOrder: siblings.length,
    clientVisible: data.clientVisible ?? true,
    status: 'planned',
  });

  await recomputePercent(project.id);
  revalidateProject(project.id);
  return { ok: true as const };
}

const rescheduleSchema = z.object({
  milestoneId: z.string().uuid(),
  dueDate: z.coerce.date(),
});

/**
 * Move a milestone's due date, preserving the original committed date as the
 * baseline on the first reschedule so the portal/Gantt can show an honest slip.
 */
export async function rescheduleMilestone(input: z.infer<typeof rescheduleSchema>) {
  const { orgId } = await requireOrg();
  const data = rescheduleSchema.parse(input);

  const [milestone] = await db
    .select()
    .from(appProjectMilestone)
    .where(eq(appProjectMilestone.id, data.milestoneId))
    .limit(1);
  if (!milestone) throw new Error('Milestone not found');

  const project = await assertProject(milestone.projectId, orgId);

  // Capture the baseline once: prefer an existing baseline, else the current due
  // date (the original commitment). Null until a date was first committed.
  const baseline = milestone.baselineDueDate ?? milestone.dueDate ?? null;

  await db
    .update(appProjectMilestone)
    .set({ dueDate: data.dueDate, baselineDueDate: baseline })
    .where(eq(appProjectMilestone.id, data.milestoneId));

  // Notify client if this is a client-visible milestone on a published project
  if (milestone.clientVisible && project.clientVisible) {
    await notifyMilestoneRescheduled(
      project,
      milestone.name,
      data.dueDate,
      milestone.dueDate ?? null,
    ).catch((err) =>
      logger.error('notifyMilestoneRescheduled failed', {
        milestoneId: data.milestoneId,
        error: err,
      }),
    );
  }

  revalidateProject(project.id);
  return { ok: true as const };
}

const transitionSchema = z.object({
  milestoneId: z.string().uuid(),
  status: z.enum(MILESTONE_STATUSES),
});

export async function transitionMilestone(input: z.infer<typeof transitionSchema>) {
  const { orgId } = await requireOrg();
  const data = transitionSchema.parse(input);

  const [milestone] = await db
    .select()
    .from(appProjectMilestone)
    .where(eq(appProjectMilestone.id, data.milestoneId))
    .limit(1);
  if (!milestone) throw new Error('Milestone not found');

  const project = await assertProject(milestone.projectId, orgId);

  const justCompleted = data.status === 'completed' && milestone.status !== 'completed';

  await db
    .update(appProjectMilestone)
    .set({
      status: data.status,
      completedAt: data.status === 'completed' ? new Date() : null,
    })
    .where(eq(appProjectMilestone.id, data.milestoneId));

  await recomputePercent(project.id);

  // Notify the client only when a *client-visible* milestone on a *published*
  // project is freshly completed.
  if (justCompleted && milestone.clientVisible && project.clientVisible) {
    await notifyMilestoneReached(project, milestone.name).catch((err) =>
      logger.error('notifyMilestoneReached failed', { projectId: project.id, error: err }),
    );
  }

  revalidateProject(project.id);
  return { ok: true as const };
}

const removeMilestoneSchema = z.object({ milestoneId: z.string().uuid() });

/**
 * Delete a milestone (e.g. one added by mistake). Tasks linked to it are
 * detached (their FK is restrict, unlike deliverables/updates which set-null via
 * their own FK), then the row is removed and the project's % is recomputed.
 */
export async function removeMilestone(input: z.infer<typeof removeMilestoneSchema>) {
  const { orgId } = await requireOrg();
  const { milestoneId } = removeMilestoneSchema.parse(input);

  const [milestone] = await db
    .select()
    .from(appProjectMilestone)
    .where(eq(appProjectMilestone.id, milestoneId))
    .limit(1);
  if (!milestone) throw new Error('Milestone not found');

  const project = await assertProject(milestone.projectId, orgId);

  await db.transaction(async (tx) => {
    await tx.update(appTask).set({ milestoneId: null }).where(eq(appTask.milestoneId, milestoneId));
    await tx.delete(appProjectMilestone).where(eq(appProjectMilestone.id, milestoneId));
  });

  await recomputePercent(project.id);
  revalidateProject(project.id);
  return { ok: true as const };
}

// ── Project updates (timeline notes) ─────────────────────────────────────────

const updateNoteSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().trim().min(2).max(255),
  body: z.string().trim().max(4000).optional(),
  milestoneId: z.string().uuid().optional(),
  clientVisible: z.boolean().optional(),
});

export async function postProjectUpdate(input: z.infer<typeof updateNoteSchema>) {
  const { session, orgId } = await requireOrg();
  const data = updateNoteSchema.parse(input);
  const project = await assertProject(data.projectId, orgId);

  if (data.milestoneId) {
    await assertMilestoneBelongsToProject(data.milestoneId, project.id);
  }

  await db.insert(appProjectUpdate).values({
    orgId,
    projectId: project.id,
    milestoneId: data.milestoneId ?? null,
    title: data.title,
    body: data.body ?? null,
    clientVisible: data.clientVisible ?? true,
    authorUserId: session.user.id,
  });

  revalidateProject(project.id);
  return { ok: true as const };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

async function assertProject(projectId: string, orgId: string) {
  const [project] = await db
    .select()
    .from(appProject)
    .where(and(eq(appProject.id, projectId), eq(appProject.orgId, orgId)))
    .limit(1);
  if (!project) throw new Error('Project not found');
  return project;
}

async function assertMilestoneBelongsToProject(milestoneId: string, projectId: string) {
  const [milestone] = await db
    .select({ id: appProjectMilestone.id })
    .from(appProjectMilestone)
    .where(
      and(eq(appProjectMilestone.id, milestoneId), eq(appProjectMilestone.projectId, projectId)),
    )
    .limit(1);
  if (!milestone) throw new Error('Milestone not found for this project');
  return milestone;
}

/** Recompute headline % from milestone completion (completed / total). */
async function recomputePercent(projectId: string) {
  const milestones = await db
    .select({ status: appProjectMilestone.status })
    .from(appProjectMilestone)
    .where(eq(appProjectMilestone.projectId, projectId))
    .orderBy(asc(appProjectMilestone.sortOrder));

  const total = milestones.length;
  const done = milestones.filter((m) => m.status === 'completed').length;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  await db
    .update(appProject)
    .set({ percentComplete: percent, updatedAt: new Date() })
    .where(eq(appProject.id, projectId));
}

type ProjectRow = typeof appProject.$inferSelect;

/** Look up the client org's primary contact + build the public share URL. */
async function resolveClientShare(project: ProjectRow) {
  if (!project.organizationId) return null;

  const [contact] = await db
    .select({ email: appContact.email, name: appContact.name })
    .from(appContact)
    .where(
      and(
        eq(appContact.organizationId, project.organizationId),
        eq(appContact.isPrimary, true),
        eq(appContact.isActive, true),
      ),
    )
    .limit(1);
  if (!contact?.email) return null;

  const [org] = await db
    .select({ legalName: appOrganization.legalName, tradeName: appOrganization.tradeName })
    .from(appOrganization)
    .where(eq(appOrganization.id, project.organizationId))
    .limit(1);

  const appUrl = env.NEXT_PUBLIC_APP_URL ?? '';
  const viewUrl = /^https?:\/\//i.test(appUrl)
    ? `${appUrl}/share/${generateProjectShareToken(project.id, project.orgId)}`
    : undefined;

  return {
    email: contact.email,
    clientName: org?.tradeName ?? org?.legalName ?? 'there',
    viewUrl,
  };
}

/** Email the client a progress link when a project is first published. */
async function notifyProjectPublished(project: ProjectRow) {
  const share = await resolveClientShare(project);
  if (!share) return;

  const user = await db.query.users.findFirst({ where: eq(users.email, share.email) });
  if (user) {
    await notifyUsers([user.id], {
      type: 'project',
      title: `${project.name}: now shared with you`,
      body: 'You can follow live progress, milestones and deliverables in your portal.',
      url: '/portal/customer/projects',
    });
  }

  const { sendProjectShareEmail } = await import('@/lib/mailer');
  const result = await sendProjectShareEmail({
    to: share.email,
    customerName: share.clientName,
    projectName: project.name,
    percentComplete: project.percentComplete,
    viewUrl: share.viewUrl,
    orgEmail: 'accounts@rapidcircuitry.com',
  });
  if (!result.ok)
    logger.error('project share email failed', { projectId: project.id, error: result.error });
}

async function notifyMilestoneRescheduled(
  project: ProjectRow,
  milestoneName: string,
  newDate: Date,
  oldDate: Date | null,
) {
  if (!project.organizationId || !project.clientVisible) return;

  const [contact] = await db
    .select({ email: appContact.email, name: appContact.name })
    .from(appContact)
    .where(
      and(
        eq(appContact.organizationId, project.organizationId),
        eq(appContact.isPrimary, true),
        eq(appContact.isActive, true),
      ),
    )
    .limit(1);

  if (!contact?.email) return;

  const [org] = await db
    .select({ legalName: appOrganization.legalName, tradeName: appOrganization.tradeName })
    .from(appOrganization)
    .where(eq(appOrganization.id, project.organizationId))
    .limit(1);

  const clientName = org?.tradeName ?? org?.legalName ?? 'there';
  const newDateStr = newDate.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const oldDateStr = oldDate
    ? oldDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : null;

  const user = await db.query.users.findFirst({ where: eq(users.email, contact.email) });
  if (user) {
    await notifyUsers([user.id], {
      type: 'milestone',
      title: `${project.name}: milestone rescheduled`,
      body: `"${milestoneName}" is now due ${newDateStr}${oldDateStr ? ` (was ${oldDateStr})` : ''}.`,
      url: '/portal/customer/projects',
    });
  }

  const appUrl = env.NEXT_PUBLIC_APP_URL ?? '';
  const html = `
    <div style="font-family:-apple-system,Segoe UI,sans-serif;color:#0f172a;max-width:600px;margin:0 auto">
      <p style="font-size:15px">Hi ${escapeHtml(clientName)},</p>
      <p style="font-size:14px;color:#475569">A milestone on your project <strong>${escapeHtml(project.name)}</strong> has been rescheduled:</p>
      <div style="margin:16px 0;padding:12px 16px;background:#f8fafc;border-radius:8px;border-left:3px solid #10B981">
        <p style="margin:0;font-weight:600">${escapeHtml(milestoneName)}</p>
        <p style="margin:4px 0 0;font-size:13px;color:#64748b">
          New date: <strong style="color:#0f172a">${escapeHtml(newDateStr)}</strong>
          ${oldDateStr ? `&nbsp;·&nbsp;Was: ${escapeHtml(oldDateStr)}` : ''}
        </p>
      </div>
      ${
        appUrl
          ? `<p><a href="${escapeHtml(appUrl)}/portal/customer/projects" style="background:#10B981;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;font-size:14px">View project</a></p>`
          : ''
      }
      <p style="margin-top:24px;font-size:12px;color:#94a3b8">Rapid Circuitry project update.</p>
    </div>`;

  const { sendRawEmail } = await import('@/lib/mailer');
  await sendRawEmail({
    to: contact.email,
    subject: `Project update: "${milestoneName}" rescheduled to ${newDateStr}`,
    html,
  }).catch((err) => logger.error('reschedule email failed', { error: err }));
}

async function notifyMilestoneReached(project: ProjectRow, milestoneName: string) {
  if (!project.organizationId) return;

  const [contact] = await db
    .select({ email: appContact.email, name: appContact.name })
    .from(appContact)
    .where(
      and(
        eq(appContact.organizationId, project.organizationId),
        eq(appContact.isPrimary, true),
        eq(appContact.isActive, true),
      ),
    )
    .limit(1);

  const [org] = await db
    .select({ legalName: appOrganization.legalName, tradeName: appOrganization.tradeName })
    .from(appOrganization)
    .where(eq(appOrganization.id, project.organizationId))
    .limit(1);

  // Re-read the freshly recomputed percent — the project row passed in was
  // loaded before recomputePercent() ran, so its percentComplete is stale.
  const [fresh] = await db
    .select({ percentComplete: appProject.percentComplete })
    .from(appProject)
    .where(eq(appProject.id, project.id))
    .limit(1);
  const percentComplete = fresh?.percentComplete ?? project.percentComplete;

  const clientName = org?.tradeName ?? org?.legalName ?? 'there';

  // Public, no-login progress link (only from a trusted http(s) origin).
  const appUrl = env.NEXT_PUBLIC_APP_URL ?? '';
  const viewUrl = /^https?:\/\//i.test(appUrl)
    ? `${appUrl}/share/${generateProjectShareToken(project.id, project.orgId)}`
    : undefined;

  // In-app + push to the client's user account (if they have one).
  if (contact?.email) {
    const user = await db.query.users.findFirst({ where: eq(users.email, contact.email) });
    if (user) {
      await notifyUsers([user.id], {
        type: 'milestone',
        title: `${project.name}: milestone reached`,
        body: `"${milestoneName}" is complete — ${percentComplete}% done.`,
        url: '/portal/customer/projects',
      });
    }
  }

  // Email the primary contact regardless of whether they have a portal login —
  // the branded template matches the quotation/proforma emails.
  if (contact?.email) {
    const { sendMilestoneEmail } = await import('@/lib/mailer');
    const result = await sendMilestoneEmail({
      to: contact.email,
      customerName: clientName,
      projectName: project.name,
      milestoneName,
      percentComplete,
      viewUrl,
      orgEmail: 'accounts@rapidcircuitry.com',
    });
    if (!result.ok)
      logger.error('milestone email failed', { projectId: project.id, error: result.error });
  }
}
