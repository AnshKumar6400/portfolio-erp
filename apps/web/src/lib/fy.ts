/**
 * Indian fiscal-year helpers (Apr 1 – Mar 31). Pure + isomorphic so both the
 * server queries and the client FY switcher can share them.
 *
 * FY string format is "YYYY-YY" (e.g. "2026-27" = 1 Apr 2026 – 31 Mar 2027),
 * matching `app_sales_doc.fy` and `currentFy()` in document-sequence.ts.
 */

/** Fiscal year string ("YYYY-YY") for a given date. FY starts 1 April. */
export function currentFy(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}-${(startYear + 1).toString().slice(2)}`;
}

/** Start year (April) of an FY string. "2026-27" -> 2026. */
function startYearOf(fy: string): number {
  const y = Number.parseInt(fy.slice(0, 4), 10);
  return Number.isFinite(y) ? y : new Date().getFullYear();
}

/** Inclusive [start, end] Date range for an FY: 1 Apr 00:00 – 31 Mar 23:59:59.999. */
export function fyDateRange(fy: string): { start: Date; end: Date } {
  const sy = startYearOf(fy);
  return {
    start: new Date(sy, 3, 1, 0, 0, 0, 0),
    end: new Date(sy + 1, 2, 31, 23, 59, 59, 999),
  };
}

/** Human label, e.g. "FY 2026-27". */
export function fyLabel(fy: string): string {
  return `FY ${fy}`;
}

/** Previous FY string. "2026-27" -> "2025-26". */
export function prevFy(fy: string): string {
  const sy = startYearOf(fy) - 1;
  return `${sy}-${(sy + 1).toString().slice(2)}`;
}

/** The `count` most recent FY strings, newest first (default: current FY back). */
export function recentFys(count = 4, base: Date = new Date()): string[] {
  const out: string[] = [];
  let fy = currentFy(base);
  for (let i = 0; i < count; i++) {
    out.push(fy);
    fy = prevFy(fy);
  }
  return out;
}

/**
 * The 12 month buckets of an FY in order (Apr → Mar), each as a short label
 * ("Apr") plus the YYYY-MM key used to match SQL `to_char(...,'YYYY-MM')`.
 */
export function fyMonths(fy: string): Array<{ label: string; key: string }> {
  const sy = startYearOf(fy);
  const out: Array<{ label: string; key: string }> = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(sy, 3 + i, 1);
    out.push({
      label: d.toLocaleDateString('en-IN', { month: 'short' }),
      key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
    });
  }
  return out;
}
