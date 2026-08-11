/**
 * Pure helpers for inventory name normalization and grouping.
 * No DB, no I/O — unit-testable in isolation.
 */

export interface MpnRef {
  mpn: string;
  manufacturer: string | null;
  seenAt: string; // ISO timestamp
}

/** Match key for grouping: lowercase, trimmed, single-spaced. */
export function toNormalizedKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Conservative clean-up of a raw vendor description (LLM input / manual fallback). */
export function preCleanDescription(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 200);
}

/** Generate an ERP item code from a canonical name. Leaves room for a -NN suffix. */
export function slugifyCode(name: string): string {
  const base = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (base || 'ITEM').slice(0, 56);
}

/** Append a {mpn, manufacturer} reference unless that mpn is already present. */
export function mergeMpnRefs(
  existing: MpnRef[],
  incoming: { mpn?: string | null; manufacturer?: string | null },
  seenAt: string,
): MpnRef[] {
  const mpn = incoming.mpn?.trim();
  if (!mpn) return existing;
  if (existing.some((r) => r.mpn.toUpperCase() === mpn.toUpperCase())) return existing;
  return [...existing, { mpn, manufacturer: incoming.manufacturer?.trim() || null, seenAt }];
}

export interface ConfirmRowInput {
  canonicalName: string;
  qty: number;
  unitRate?: number;
  hsnSac?: string;
  mpn?: string;
  manufacturer?: string;
}

export interface MergedRow {
  key: string; // normalized key
  displayName: string; // first-seen canonical display name
  qty: number;
  unitRate?: number;
  hsnSac?: string;
  refs: { mpn?: string; manufacturer?: string }[];
}

/** Group confirm rows by normalized key, summing qty and collecting mfg# refs. */
export function mergeRowsByCanonical(rows: ConfirmRowInput[]): MergedRow[] {
  const byKey = new Map<string, MergedRow>();
  for (const row of rows) {
    const key = toNormalizedKey(row.canonicalName);
    if (!key) continue;
    const existing = byKey.get(key);
    if (existing) {
      existing.qty += row.qty;
      if (existing.unitRate === undefined && row.unitRate !== undefined)
        existing.unitRate = row.unitRate;
      if (!existing.hsnSac && row.hsnSac) existing.hsnSac = row.hsnSac;
      if (row.mpn || row.manufacturer)
        existing.refs.push({ mpn: row.mpn, manufacturer: row.manufacturer });
    } else {
      byKey.set(key, {
        key,
        displayName: row.canonicalName.trim(),
        qty: row.qty,
        unitRate: row.unitRate,
        hsnSac: row.hsnSac,
        refs: row.mpn || row.manufacturer ? [{ mpn: row.mpn, manufacturer: row.manufacturer }] : [],
      });
    }
  }
  return [...byKey.values()];
}
