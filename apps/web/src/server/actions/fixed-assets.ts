'use server';

import { appFixedAsset } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { type DepMethod, getAssetCategory } from '@/lib/depreciation';
import { ADMIN_ROLES } from '@/lib/roles';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

const ASSET_ROLES = ADMIN_ROLES;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface CreateAssetInput {
  name: string;
  category: string;
  acquisitionDate: string;
  cost: number;
  salvageValue?: number;
  usefulLifeYears: number;
  method: DepMethod;
  notes?: string;
}

export async function createFixedAsset(input: CreateAssetInput): Promise<{ id: string }> {
  const session = await requireRole(ASSET_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');

  if (!input.name?.trim()) throw new Error('Name is required');
  if (!getAssetCategory(input.category)) throw new Error('Pick a valid asset category');
  if (!DATE_RE.test(input.acquisitionDate)) throw new Error('Acquisition date is required');

  const cost = Number(input.cost);
  if (!Number.isFinite(cost) || cost <= 0) throw new Error('Cost must be greater than zero');
  const salvage = Number(input.salvageValue ?? 0);
  if (!Number.isFinite(salvage) || salvage < 0) throw new Error('Invalid salvage value');
  if (salvage >= cost) throw new Error('Salvage value must be less than cost');
  const life = Number(input.usefulLifeYears);
  if (!Number.isFinite(life) || life <= 0) throw new Error('Useful life must be greater than zero');
  const method: DepMethod = input.method === 'slm' ? 'slm' : 'wdv';

  const [row] = await db
    .insert(appFixedAsset)
    .values({
      orgId,
      name: input.name.trim(),
      category: input.category,
      acquisitionDate: input.acquisitionDate,
      cost: String(cost),
      salvageValue: String(salvage),
      usefulLifeYears: String(life),
      method,
      notes: input.notes?.trim() || null,
    })
    .returning({ id: appFixedAsset.id });

  revalidatePath('/finance/assets');
  if (!row) throw new Error('Could not save asset');
  return { id: row.id };
}

/** Mark an asset disposed (sold/scrapped) — stops further depreciation. */
export async function disposeFixedAsset(
  id: string,
  disposalDate: string,
  disposalValue?: number,
): Promise<void> {
  const session = await requireRole(ASSET_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');
  if (!DATE_RE.test(disposalDate)) throw new Error('Disposal date is required');
  const value = disposalValue == null ? null : Number(disposalValue);
  if (value != null && (!Number.isFinite(value) || value < 0))
    throw new Error('Invalid disposal value');

  // Scope to the caller's org and only act on a live (not-yet-disposed) asset.
  await db
    .update(appFixedAsset)
    .set({
      disposed: true,
      disposalDate,
      disposalValue: value == null ? null : String(value),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(appFixedAsset.id, id),
        eq(appFixedAsset.orgId, orgId),
        eq(appFixedAsset.disposed, false),
      ),
    );
  revalidatePath('/finance/assets');
}
