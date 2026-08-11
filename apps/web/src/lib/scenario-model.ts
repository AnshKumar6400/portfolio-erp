/**
 * FP&A Phase 4 — pure, isomorphic scenario-model definitions and maths.
 *
 * No DB, no `server-only`: shared by the server query (which reads stored
 * assumptions and computes the model) and the client section (which renders the
 * editor and KPI cards). Keeping the drivers + the pure `computeKpis` here means
 * importing them into a client component never drags the server tree along.
 */

export type Scenario = 'base' | 'best' | 'worst';
export const SCENARIOS: Scenario[] = ['base', 'best', 'worst'];

export type DriverUnit = 'FTE' | 'hrs' | '%' | '₹/hr' | '₹' | '%wt';

export interface DriverDef {
  key: string;
  label: string;
  unit: DriverUnit;
  /** Seeded starting assumptions until the CEO edits them. */
  defaults: Record<Scenario, number>;
  /** probability is a weight, not a model input → excluded from the tornado. */
  isProbability?: boolean;
}

/** The drivers, in display order. Defaults are sensible SME starting points. */
export const DRIVERS: DriverDef[] = [
  {
    key: 'headcount',
    label: 'Billable headcount',
    unit: 'FTE',
    defaults: { base: 12, best: 15, worst: 9 },
  },
  {
    key: 'hours_per_fte',
    label: 'Available hours / FTE',
    unit: 'hrs',
    defaults: { base: 1800, best: 1900, worst: 1700 },
  },
  {
    key: 'utilization',
    label: 'Utilization',
    unit: '%',
    defaults: { base: 70, best: 80, worst: 55 },
  },
  {
    key: 'bill_rate',
    label: 'Blended bill rate',
    unit: '₹/hr',
    defaults: { base: 1500, best: 1800, worst: 1200 },
  },
  {
    key: 'variable_cost_pct',
    label: 'Variable cost',
    unit: '%',
    defaults: { base: 35, best: 28, worst: 45 },
  },
  {
    key: 'fixed_costs',
    label: 'Fixed costs / yr',
    unit: '₹',
    defaults: { base: 9_000_000, best: 8_500_000, worst: 10_000_000 },
  },
  {
    key: 'probability',
    label: 'Scenario likelihood',
    unit: '%wt',
    defaults: { base: 60, best: 20, worst: 20 },
    isProbability: true,
  },
];

/** Driver values for a single scenario, keyed by driver. */
export type DriverValues = Record<string, number>;

export interface ScenarioKpis {
  scenario: Scenario;
  revenue: number;
  variableCost: number;
  contribution: number;
  cmRatioPct: number;
  fixedCosts: number;
  operatingProfit: number;
  marginPct: number;
  breakEvenRevenue: number | null;
  revenuePerEmployee: number;
  headcount: number;
}

export interface TornadoRow {
  key: string;
  label: string;
  low: number;
  high: number;
  swing: number;
}

export interface ScenarioModel {
  /** Editable values per driver per scenario, for the assumptions table. */
  values: Record<string, Record<Scenario, number>>;
  probabilities: Record<Scenario, number>;
  weights: Record<Scenario, number>;
  kpis: Record<Scenario, ScenarioKpis>;
  expected: { revenue: number; operatingProfit: number };
  tornado: TornadoRow[];
  assumptionsSet: boolean;
}

/** Pure model: one scenario's driver values → KPIs. */
export function computeKpis(scenario: Scenario, v: DriverValues): ScenarioKpis {
  const headcount = v.headcount ?? 0;
  const revenue =
    headcount * (v.hours_per_fte ?? 0) * ((v.utilization ?? 0) / 100) * (v.bill_rate ?? 0);
  const varPct = (v.variable_cost_pct ?? 0) / 100;
  const variableCost = revenue * varPct;
  const contribution = revenue - variableCost;
  const cmRatio = 1 - varPct;
  const fixedCosts = v.fixed_costs ?? 0;
  const operatingProfit = contribution - fixedCosts;
  const breakEvenRevenue = cmRatio > 0 ? fixedCosts / cmRatio : null;
  return {
    scenario,
    revenue,
    variableCost,
    contribution,
    cmRatioPct: Math.round(cmRatio * 1000) / 10,
    fixedCosts,
    operatingProfit,
    marginPct: revenue > 0 ? Math.round((operatingProfit / revenue) * 1000) / 10 : 0,
    breakEvenRevenue,
    revenuePerEmployee: headcount > 0 ? revenue / headcount : 0,
    headcount,
  };
}
