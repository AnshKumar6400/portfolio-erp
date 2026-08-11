'use server';

import { appDeliverable } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { deleteDeliverableFile } from '@/lib/deliverable-storage';
import { MANAGER_ROLES } from '@/lib/roles';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

const WRITE_ROLES = MANAGER_ROLES;

async function loadOwned(deliverableId: string) {
  const session = await requireRole(WRITE_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');
  const [row] = await db
    .select()
    .from(appDeliverable)
    .where(and(eq(appDeliverable.id, deliverableId), eq(appDeliverable.orgId, orgId)))
    .limit(1);
  if (!row) throw new Error('Deliverable not found');
  return row;
}

function revalidate(projectId: string) {
  revalidatePath(`/projects/${projectId}`);
  revalidatePath('/portal/customer/projects');
}

const idSchema = z.object({ id: z.string().uuid() });

export async function publishDeliverable(input: z.infer<typeof idSchema>) {
  const { id } = idSchema.parse(input);
  const row = await loadOwned(id);
  await db
    .update(appDeliverable)
    .set({ status: 'published', updatedAt: new Date() })
    .where(eq(appDeliverable.id, id));
  revalidate(row.projectId);
  return { ok: true as const };
}

export async function unpublishDeliverable(input: z.infer<typeof idSchema>) {
  const { id } = idSchema.parse(input);
  const row = await loadOwned(id);
  await db
    .update(appDeliverable)
    .set({ status: 'draft', updatedAt: new Date() })
    .where(eq(appDeliverable.id, id));
  revalidate(row.projectId);
  return { ok: true as const };
}

const visibilitySchema = z.object({ id: z.string().uuid(), clientVisible: z.boolean() });

export async function setDeliverableVisibility(input: z.infer<typeof visibilitySchema>) {
  const { id, clientVisible } = visibilitySchema.parse(input);
  const row = await loadOwned(id);
  await db
    .update(appDeliverable)
    .set({ clientVisible, updatedAt: new Date() })
    .where(eq(appDeliverable.id, id));
  revalidate(row.projectId);
  return { ok: true as const };
}

export async function deleteDeliverable(input: z.infer<typeof idSchema>) {
  const { id } = idSchema.parse(input);
  const row = await loadOwned(id);
  await db.delete(appDeliverable).where(eq(appDeliverable.id, id));
  await Promise.all([
    deleteDeliverableFile(row.storagePath),
    row.previewPath ? deleteDeliverableFile(row.previewPath) : Promise.resolve(),
  ]);
  revalidate(row.projectId);
  return { ok: true as const };
}
