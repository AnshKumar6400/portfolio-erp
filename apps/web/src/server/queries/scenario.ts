import 'server-only';

import { appForecastAssumption } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  DRIVERS,
  type DriverValues,
  SCENARIOS,
  type Scenario,
  type ScenarioKpis,
  type ScenarioModel,
  type TornadoRow,
  computeKpis,
} from '@/lib/scenario-model';
import { eq } from 'drizzle-orm';

/**
 * FP&A Phase 4 — driver-based scenario model + unit economics + break-even.
 *
 * Reads the CEO's stored Base/Best/Worst driver assumptions (migration 0023),
 * falls back to seeded defaults, and computes per-scenario KPIs (revenue,
 * contribution, break-even, revenue/employee), a probability-weighted expected
 * value, and a tornado sensitivity. The maths lives in `lib/scenario-model` so
 * it is shared with the client section without dragging the server tree along.
 *
 * These are clearly-labelled ASSUMPTIONS, not actuals — a forward what-if layer.
 * Resilient: the table (0023) may be unapplied — reads degrade to the seeded
 * defaults rather than crashing.
 */

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;

async function safe<T>(q: PromiseLike<T[]>, fallback: T[]): Promise<T[]> {
  try {
    return await q;
  } catch {
    return fallback;
  }
}

export async function getScenarioModel(): Promise<ScenarioModel> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';

  const rows = await safe(
    db
      .select({
        driver: appForecastAssumption.driver,
        scenario: appForecastAssumption.scenario,
        value: appForecastAssumption.value,
      })
      .from(appForecastAssumption)
      .where(eq(appForecastAssumption.orgId, orgId)),
    [],
  );

  const stored = new Map<string, number>();
  for (const r of rows) stored.set(`${r.driver}:${r.scenario}`, num(r.value));

  // Resolve each (driver, scenario) to stored value or its seeded default.
  const values: Record<string, Record<Scenario, number>> = {};
  for (const d of DRIVERS) {
    values[d.key] = { base: 0, best: 0, worst: 0 };
    for (const s of SCENARIOS) {
      const cell = values[d.key];
      if (cell) cell[s] = stored.get(`${d.key}:${s}`) ?? d.defaults[s];
    }
  }

  // One driver-values map per scenario.
  const byScenario: Record<Scenario, DriverValues> = { base: {}, best: {}, worst: {} };
  for (const s of SCENARIOS) {
    for (const d of DRIVERS) byScenario[s][d.key] = values[d.key]?.[s] ?? 0;
  }

  const kpis: Record<Scenario, ScenarioKpis> = {
    base: computeKpis('base', byScenario.base),
    best: computeKpis('best', byScenario.best),
    worst: computeKpis('worst', byScenario.worst),
  };

  const probabilities: Record<Scenario, number> = {
    base: values.probability?.base ?? 0,
    best: values.probability?.best ?? 0,
    worst: values.probability?.worst ?? 0,
  };
  const probSum = probabilities.base + probabilities.best + probabilities.worst;
  const weights: Record<Scenario, number> =
    probSum > 0
      ? {
          base: probabilities.base / probSum,
          best: probabilities.best / probSum,
          worst: probabilities.worst / probSum,
        }
      : { base: 1 / 3, best: 1 / 3, worst: 1 / 3 };

  const expected = {
    revenue: SCENARIOS.reduce((s, sc) => s + weights[sc] * kpis[sc].revenue, 0),
    operatingProfit: SCENARIOS.reduce((s, sc) => s + weights[sc] * kpis[sc].operatingProfit, 0),
  };

  // Tornado: hold every driver at Base, swing one driver from Worst→Best, and
  // measure the change in operating profit. Rank by absolute swing.
  const tornado: TornadoRow[] = DRIVERS.filter((d) => !d.isProbability)
    .map((d) => {
      const low = computeKpis('base', {
        ...byScenario.base,
        [d.key]: values[d.key]?.worst ?? 0,
      }).operatingProfit;
      const high = computeKpis('base', {
        ...byScenario.base,
        [d.key]: values[d.key]?.best ?? 0,
      }).operatingProfit;
      return { key: d.key, label: d.label, low, high, swing: Math.abs(high - low) };
    })
    .sort((a, b) => b.swing - a.swing);

  return {
    values,
    probabilities,
    weights,
    kpis,
    expected,
    tornado,
    assumptionsSet: rows.length > 0,
  };
}
