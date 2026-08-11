'use server';

import { appBudget } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { ADMIN_ROLES } from '@/lib/roles';
import { BUDGET_CATEGORIES } from '@/server/queries/budget';
import { revalidatePath } from 'next/cache';

const BUDGET_ROLES = ADMIN_ROLES;

/** Only the entered (non-derived) categories may be budgeted. */
const EDITABLE = new Set(BUDGET_CATEGORIES.filter((c) => c.editable).map((c) => c.key));
const FY_RE = /^\d{4}-\d{2}$/;

/**
 * Set the annual budget for one (fiscal year, category). Upsert keyed by
 * (org, fy, period='annual', category). Finance-gated. Powers the
 * Budget-vs-Actual variance view on /finance.
 */
export async function setBudget(fy: string, category: string, amount: number): Promise<void> {
  const session = await requireRole(BUDGET_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');
  if (!FY_RE.test(fy)) throw new Error('Invalid fiscal year');
  if (!EDITABLE.has(category)) throw new Error('Invalid budget category');

  const value = Number(amount);
  if (!Number.isFinite(value) || value < 0) throw new Error('Budget must be zero or more');

  await db
    .insert(appBudget)
    .values({ orgId, fy, period: 'annual', category, amount: String(value) })
    .onConflictDoUpdate({
      target: [appBudget.orgId, appBudget.fy, appBudget.period, appBudget.category],
      set: { amount: String(value), updatedAt: new Date() },
    });

  revalidatePath('/finance');
}
