'use server';

import { appForecastAssumption } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { ADMIN_ROLES } from '@/lib/roles';
import { DRIVERS, SCENARIOS, type Scenario } from '@/lib/scenario-model';
import { revalidatePath } from 'next/cache';

const ASSUMPTION_ROLES = ADMIN_ROLES;

const DRIVER_KEYS = new Set(DRIVERS.map((d) => d.key));
const SCENARIO_SET = new Set<string>(SCENARIOS);

/**
 * Set one driver value for one scenario in the forecast model. Upsert keyed by
 * (org, driver, scenario). Finance-gated. Powers the Base/Best/Worst scenario
 * model on /finance.
 */
export async function setAssumption(
  driver: string,
  scenario: string,
  value: number,
): Promise<void> {
  const session = await requireRole(ASSUMPTION_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');
  if (!DRIVER_KEYS.has(driver)) throw new Error('Invalid driver');
  if (!SCENARIO_SET.has(scenario)) throw new Error('Invalid scenario');

  const v = Number(value);
  if (!Number.isFinite(v) || v < 0) throw new Error('Value must be zero or more');

  await db
    .insert(appForecastAssumption)
    .values({ orgId, driver, scenario: scenario as Scenario, value: String(v) })
    .onConflictDoUpdate({
      target: [
        appForecastAssumption.orgId,
        appForecastAssumption.driver,
        appForecastAssumption.scenario,
      ],
      set: { value: String(v), updatedAt: new Date() },
    });

  revalidatePath('/finance');
}
