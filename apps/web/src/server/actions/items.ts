'use server';

import { appItem } from '@/db/schema';
import { auth, requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { INTERNAL_ROLES } from '@/lib/roles';
import { enqueueErpSync } from '@/server/erp-sync';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { type ItemInput, itemInputSchema } from './items.schema';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Slugify a display name to an uppercase item code, e.g. "PCB Design Service" → "PCB-DESIGN-SERVICE". */
function slugifyCode(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/**
 * Resolve a unique item code within the org.
 * If the candidate is taken, appends -2, -3, … until a free slot is found.
 * `excludeId` allows the current item to keep its own code on update.
 */
async function resolveUniqueCode(
  orgId: string,
  candidate: string,
  excludeId?: string,
): Promise<string> {
  let code = candidate.slice(0, 64);
  let suffix = 2;

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const rows = await db
      .select({ id: appItem.id })
      .from(appItem)
      .where(and(eq(appItem.orgId, orgId), eq(appItem.code, code)))
      .limit(1);

    const conflict = rows[0];
    if (!conflict || conflict.id === excludeId) return code;

    const base = candidate.slice(0, 61);
    code = `${base}-${suffix}`.slice(0, 64);
    suffix += 1;
  }
}

/** Resolve the single org record (single-tenant for now). */
async function getOrgId(): Promise<string> {
  const session = await auth();
  const orgId = session?.user?.orgId;
  if (!orgId) throw new Error('No company assigned to your account');
  return orgId;
}

// ---------------------------------------------------------------------------
// Server Actions
// ---------------------------------------------------------------------------

export async function createItem(input: ItemInput) {
  const session = await requireRole(INTERNAL_ROLES);
  const data = itemInputSchema.parse(input);

  try {
    const orgId = await getOrgId();

    const baseCode = data.code?.trim() ? slugifyCode(data.code.trim()) : slugifyCode(data.name);

    const code = await resolveUniqueCode(orgId, baseCode);

    const [row] = await db
      .insert(appItem)
      .values({
        orgId,
        code,
        name: data.name,
        type: data.type,
        hsnSac: data.hsnSac,
        defaultRate: data.defaultRate.toFixed(2),
        gstRate: data.gstRate.toFixed(2),
        businessUnit: data.businessUnit,
        description: data.description ?? null,
        createdBy: session.user.id,
      })
      .returning();

    if (!row) throw new Error('Insert returned no row');

    await enqueueErpSync({
      entityKind: 'item',
      entityId: row.id,
      payload: {
        code: row.code,
        name: row.name,
        type: row.type,
        hsnSac: row.hsnSac,
        defaultRate: row.defaultRate,
        gstRate: row.gstRate,
        businessUnit: row.businessUnit,
      },
      actorUserId: session.user.id,
    });

    revalidatePath('/(app)/items');
    logger.info('Item created', { actor: session.user.id, code: row.code });
    return { ok: true as const, data: row };
  } catch (err) {
    logger.error('createItem failed', { error: err });
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Unknown error',
    };
  }
}

export async function updateItem(id: string, input: ItemInput) {
  const session = await requireRole(INTERNAL_ROLES);
  const data = itemInputSchema.parse(input);

  try {
    const orgId = await getOrgId();

    const existing = await db
      .select({ id: appItem.id })
      .from(appItem)
      .where(and(eq(appItem.id, id), eq(appItem.orgId, orgId)))
      .limit(1);

    if (!existing[0]) throw new Error('Item not found');

    const baseCode = data.code?.trim() ? slugifyCode(data.code.trim()) : slugifyCode(data.name);

    const code = await resolveUniqueCode(orgId, baseCode, id);

    const [row] = await db
      .update(appItem)
      .set({
        code,
        name: data.name,
        type: data.type,
        hsnSac: data.hsnSac,
        defaultRate: data.defaultRate.toFixed(2),
        gstRate: data.gstRate.toFixed(2),
        businessUnit: data.businessUnit,
        description: data.description ?? null,
        updatedAt: new Date(),
      })
      .where(eq(appItem.id, id))
      .returning();

    if (!row) throw new Error('Update returned no row');

    await enqueueErpSync({
      entityKind: 'item',
      entityId: row.id,
      payload: {
        code: row.code,
        name: row.name,
        type: row.type,
        hsnSac: row.hsnSac,
        defaultRate: row.defaultRate,
        gstRate: row.gstRate,
        businessUnit: row.businessUnit,
      },
      actorUserId: session.user.id,
    });

    revalidatePath('/(app)/items');
    logger.info('Item updated', { actor: session.user.id, id, code: row.code });
    return { ok: true as const, data: row };
  } catch (err) {
    logger.error('updateItem failed', { error: err, id });
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Unknown error',
    };
  }
}

export async function deactivateItem(id: string) {
  const session = await requireRole(INTERNAL_ROLES);

  try {
    const orgId = await getOrgId();

    const [row] = await db
      .update(appItem)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(appItem.id, id), eq(appItem.orgId, orgId)))
      .returning();

    if (!row) throw new Error('Item not found');

    revalidatePath('/(app)/items');
    logger.info('Item deactivated', { actor: session.user.id, id });
    return { ok: true as const, data: row };
  } catch (err) {
    logger.error('deactivateItem failed', { error: err, id });
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Unknown error',
    };
  }
}
