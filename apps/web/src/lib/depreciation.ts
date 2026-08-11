/**
 * Fixed-asset depreciation — pure, isomorphic. Schedule II (Companies Act 2013)
 * useful lives + WDV / SLM maths, shared by the create form and the server
 * query so there is one source of truth.
 *
 * WDV (written-down value) uses a 5% residual floor (Schedule II) so a zero
 * salvage value doesn't write the asset off entirely in year one.
 */

export type DepMethod = 'wdv' | 'slm';

export interface AssetCategory {
  key: string;
  label: string;
  /** Schedule II useful life (years). */
  lifeYears: number;
  /** Conventional default method for this class. */
  method: DepMethod;
}

/** Schedule II useful lives for an EMS/PCB/IoT firm's typical asset classes. */
export const ASSET_CATEGORIES: AssetCategory[] = [
  { key: 'plant_machinery', label: 'Plant & machinery', lifeYears: 15, method: 'wdv' },
  {
    key: 'lab_test_equipment',
    label: 'Lab / test & measuring equipment',
    lifeYears: 10,
    method: 'wdv',
  },
  { key: 'computers', label: 'Computers & laptops', lifeYears: 3, method: 'wdv' },
  { key: 'servers_network', label: 'Servers & networking', lifeYears: 6, method: 'wdv' },
  { key: 'office_equipment', label: 'Office equipment', lifeYears: 5, method: 'wdv' },
  { key: 'furniture', label: 'Furniture & fittings', lifeYears: 10, method: 'wdv' },
  { key: 'electrical', label: 'Electrical installations', lifeYears: 10, method: 'wdv' },
  { key: 'vehicles', label: 'Motor vehicles', lifeYears: 8, method: 'wdv' },
  { key: 'software', label: 'Software / intangibles', lifeYears: 5, method: 'slm' },
  { key: 'building', label: 'Factory building', lifeYears: 30, method: 'slm' },
];

const BY_KEY = new Map(ASSET_CATEGORIES.map((c) => [c.key, c]));
export const getAssetCategory = (key: string | null | undefined): AssetCategory | undefined =>
  key ? BY_KEY.get(key) : undefined;

const YEAR_MS = 365.25 * 86_400_000;

export interface AssetInput {
  cost: number;
  salvageValue: number;
  usefulLifeYears: number;
  method: DepMethod;
  acquisitionDate: string; // YYYY-MM-DD
  disposed?: boolean;
  disposalDate?: string | null;
}

export interface DepreciationResult {
  /** Whole-life depreciation taken up to `asOf` (or disposal). */
  accumulated: number;
  /** Net book value = cost − accumulated. */
  nbv: number;
  /** Depreciation falling inside [fyStart, fyEnd]. */
  fyDepreciation: number;
  /** Effective annual WDV rate (0 for SLM). */
  wdvRate: number;
}

function yearsBetween(fromISO: string, to: Date): number {
  const from = new Date(fromISO).getTime();
  return Math.max(0, (to.getTime() - from) / YEAR_MS);
}

/** Accumulated depreciation from acquisition up to `at` (capped at disposal). */
function accumulatedAt(a: AssetInput, at: Date): number {
  const cost = a.cost;
  if (cost <= 0) return 0;
  const life = a.usefulLifeYears > 0 ? a.usefulLifeYears : 1;

  // Cap the clock at disposal.
  let effective = at;
  if (a.disposed && a.disposalDate) {
    const d = new Date(a.disposalDate);
    if (d < at) effective = d;
  }
  const age = yearsBetween(a.acquisitionDate, effective);
  if (age <= 0) return 0;

  if (a.method === 'slm') {
    const base = Math.max(0, cost - a.salvageValue);
    return Math.min(base, (base * age) / life);
  }
  // WDV with 5% residual floor.
  const residual = Math.max(a.salvageValue, cost * 0.05);
  const rate = 1 - (residual / cost) ** (1 / life);
  const nbv = Math.max(residual, cost * (1 - rate) ** age);
  return cost - nbv;
}

export function computeDepreciation(
  a: AssetInput,
  opts: { asOf: Date; fyStart: Date; fyEnd: Date },
): DepreciationResult {
  const accumulated = accumulatedAt(a, opts.asOf);
  const nbv = Math.max(0, a.cost - accumulated);
  const fyDepreciation = Math.max(0, accumulatedAt(a, opts.fyEnd) - accumulatedAt(a, opts.fyStart));
  const wdvRate =
    a.method === 'wdv' && a.cost > 0
      ? 1 -
        (Math.max(a.salvageValue, a.cost * 0.05) / a.cost) ** (1 / Math.max(a.usefulLifeYears, 1))
      : 0;
  return { accumulated, nbv, fyDepreciation, wdvRate };
}
