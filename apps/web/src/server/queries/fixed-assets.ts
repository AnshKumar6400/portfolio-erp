import 'server-only';

import { appFixedAsset } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { type DepMethod, computeDepreciation, getAssetCategory } from '@/lib/depreciation';
import { fyDateRange } from '@/lib/fy';
import { desc, eq } from 'drizzle-orm';

/**
 * Fixed-asset register reads with Schedule II depreciation computed per asset.
 * Resilient: if migration 0028 isn't applied the select throws and we degrade
 * to an empty register / zeroed summary.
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

export interface AssetRow {
  id: string;
  name: string;
  category: string;
  categoryLabel: string;
  cost: number;
  salvageValue: number;
  usefulLifeYears: number;
  method: DepMethod;
  acquisitionDate: string;
  disposed: boolean;
  disposalDate: string | null;
  disposalValue: number | null;
  notes: string | null;
  accumulated: number;
  nbv: number;
  fyDepreciation: number;
}

export interface FixedAssetSummary {
  fy: string;
  grossBlock: number;
  accumulatedDep: number;
  netBlock: number;
  fyDepreciation: number;
  assetCount: number;
  byCategory: Array<{ label: string; netBlock: number; fyDepreciation: number }>;
}

export interface FixedAssetRegister {
  assets: AssetRow[];
  summary: FixedAssetSummary;
}

export async function getFixedAssets(fy: string): Promise<FixedAssetRegister> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const { start, end } = fyDateRange(fy);
  const asOf = new Date();

  const rows = await safe(
    db
      .select()
      .from(appFixedAsset)
      .where(eq(appFixedAsset.orgId, orgId))
      .orderBy(desc(appFixedAsset.acquisitionDate)),
    [],
  );

  const assets: AssetRow[] = rows.map((r) => {
    const method = (r.method === 'slm' ? 'slm' : 'wdv') as DepMethod;
    const dep = computeDepreciation(
      {
        cost: num(r.cost),
        salvageValue: num(r.salvageValue),
        usefulLifeYears: num(r.usefulLifeYears),
        method,
        acquisitionDate: r.acquisitionDate,
        disposed: r.disposed,
        disposalDate: r.disposalDate,
      },
      { asOf, fyStart: start, fyEnd: end },
    );
    return {
      id: r.id,
      name: r.name,
      category: r.category,
      categoryLabel: getAssetCategory(r.category)?.label ?? r.category,
      cost: num(r.cost),
      salvageValue: num(r.salvageValue),
      usefulLifeYears: num(r.usefulLifeYears),
      method,
      acquisitionDate: r.acquisitionDate,
      disposed: r.disposed,
      disposalDate: r.disposalDate,
      disposalValue: r.disposalValue == null ? null : num(r.disposalValue),
      notes: r.notes,
      accumulated: Math.round(dep.accumulated * 100) / 100,
      nbv: Math.round(dep.nbv * 100) / 100,
      fyDepreciation: Math.round(dep.fyDepreciation * 100) / 100,
    };
  });

  const live = assets.filter((a) => !a.disposed);
  const cat = new Map<string, { netBlock: number; fyDepreciation: number }>();
  for (const a of live) {
    const c = cat.get(a.categoryLabel) ?? { netBlock: 0, fyDepreciation: 0 };
    c.netBlock += a.nbv;
    c.fyDepreciation += a.fyDepreciation;
    cat.set(a.categoryLabel, c);
  }

  const summary: FixedAssetSummary = {
    fy,
    grossBlock: live.reduce((s, a) => s + a.cost, 0),
    accumulatedDep: live.reduce((s, a) => s + a.accumulated, 0),
    netBlock: live.reduce((s, a) => s + a.nbv, 0),
    // Depreciation for the FY includes assets disposed during it.
    fyDepreciation: assets.reduce((s, a) => s + a.fyDepreciation, 0),
    assetCount: live.length,
    byCategory: [...cat.entries()]
      .map(([label, v]) => ({ label, ...v }))
      .sort((a, b) => b.netBlock - a.netBlock),
  };

  return { assets, summary };
}
