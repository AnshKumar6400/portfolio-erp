import { CATALOG_BY_CODE, type CatalogEntry, HSN_SAC_CATALOG } from './catalog';

/** Exact code match. */
export function lookupByCode(code: string): CatalogEntry | null {
  return CATALOG_BY_CODE.get(code.trim()) ?? null;
}

/** Case-insensitive substring search across code + label + description. */
export function searchCatalog(query: string, limit = 20): CatalogEntry[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const matches: CatalogEntry[] = [];
  for (const entry of HSN_SAC_CATALOG) {
    if (
      entry.code.includes(q) ||
      entry.label.toLowerCase().includes(q) ||
      entry.description.toLowerCase().includes(q)
    ) {
      matches.push(entry);
      if (matches.length >= limit) break;
    }
  }
  return matches;
}

/** Default GST rate for a code — falls back to 18 if unknown (most-common rate). */
export function defaultRateForCode(code: string): number {
  return lookupByCode(code)?.defaultRate ?? 18;
}
