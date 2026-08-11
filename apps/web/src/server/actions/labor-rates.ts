'use server';

import { appLaborRate } from '@/db/schema';
import type { AppRole } from '@/lib/auth';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { ADMIN_ROLES } from '@/lib/roles';
import { revalidatePath } from 'next/cache';

const RATE_ROLES = ADMIN_ROLES;
const ALLOWED_RATE_ROLES = new Set<AppRole>(ADMIN_ROLES);

/**
 * Set the hourly labour cost rate for a role (used to value time entries in
 * project/customer profitability). Upsert keyed by (org, role). Finance-gated.
 */
export async function setLaborRate(role: AppRole, costRate: number): Promise<void> {
  const session = await requireRole(RATE_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');
  if (!ALLOWED_RATE_ROLES.has(role)) throw new Error('Invalid role');

  const rate = Number(costRate);
  if (!Number.isFinite(rate) || rate < 0) throw new Error('Rate must be zero or more');

  await db
    .insert(appLaborRate)
    .values({ orgId, role, costRate: String(rate) })
    .onConflictDoUpdate({
      target: [appLaborRate.orgId, appLaborRate.role],
      set: { costRate: String(rate), updatedAt: new Date() },
    });

  revalidatePath('/finance');
}
