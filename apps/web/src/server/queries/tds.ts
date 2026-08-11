import 'server-only';

import { appOrganization, appPayment } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { fyDateRange, fyMonths } from '@/lib/fy';
import { and, desc, eq, gt, gte, lte, sql } from 'drizzle-orm';

/**
 * TDS (Tax Deducted at Source) tracking — the tax we WITHHOLD when paying
 * vendors and must deposit with the government. India-specific.
 *
 * Honest conventions:
 *  - A TDS deduction = a vendor payment (`app_payment`) where `tds_amount > 0`
 *    under one of the active sections (194C/J/Q/I/H/O). `gross_amount` is the
 *    base on which tax was withheld; `net_amount` is what the vendor received.
 *  - Deductee (the supplier we paid) resolves via `organization_id` (nullable).
 *  - Effective rate is derived from withheld ÷ base, not the stored rate, so the
 *    by-section view reflects what was actually deducted.
 *  - Deposit cadence: the deducted tax is payable by the 7th of the following
 *    month, except March deductions which are due by 30 April; Form 26Q is filed
 *    quarterly. These are indicative — thresholds & rates vary by section.
 *
 * This is a management view to gauge deposit readiness, not a filed return.
 */

/** The six active TDS sections we deduct under (excludes the 'none' sentinel). */
export type TdsSection = '194C' | '194J' | '194Q' | '194I' | '194H' | '194O';

const SECTION_DESCRIPTIONS: Record<TdsSection, string> = {
  '194C': 'Payments to contractors',
  '194J': 'Professional / technical fees',
  '194Q': 'Purchase of goods',
  '194I': 'Rent',
  '194H': 'Commission or brokerage',
  '194O': 'E-commerce participant',
};

const ACTIVE_SECTIONS: readonly TdsSection[] = ['194C', '194J', '194Q', '194I', '194H', '194O'];

function isActiveSection(s: string): s is TdsSection {
  return (ACTIVE_SECTIONS as readonly string[]).includes(s);
}

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;
const r2 = (n: number): number => Math.round(n * 100) / 100;

async function safe<T>(q: PromiseLike<T[]>, fallback: T[]): Promise<T[]> {
  try {
    return await q;
  } catch {
    return fallback;
  }
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/**
 * Human deposit-due string for a YYYY-MM month key. TDS is payable by the 7th
 * of the next month; March (FY-end) deductions are due by 30 April.
 */
function depositDue(monthKey: string): string {
  const monthStr = monthKey.split('-')[1];
  const month = Number.parseInt(monthStr ?? '', 10);
  if (!Number.isFinite(month) || month < 1 || month > 12) return '—';
  if (month === 3) return 'Apr 30';
  const nextMonth = month === 12 ? 1 : month + 1;
  const label = MONTH_SHORT[nextMonth - 1] ?? '';
  return `${label} 7`;
}

export interface TdsSectionRow {
  code: TdsSection;
  label: string;
  description: string;
  base: number;
  tds: number;
  count: number;
  rate: number;
}

export interface TdsMonthRow {
  key: string;
  label: string;
  tds: number;
  count: number;
  depositBy: string;
  isCurrentMonth: boolean;
}

export interface TdsDeducteeRow {
  name: string;
  tds: number;
  base: number;
  count: number;
}

export interface TdsDetailRow {
  id: string;
  date: string;
  party: string;
  section: string;
  rate: number;
  gross: number;
  tds: number;
  ref: string | null;
}

export interface TdsSummary {
  fy: string;
  generatedAt: string;
  totalTds: number;
  deductionCount: number;
  sectionsUsed: number;
  currentMonthDue: number;
  sections: TdsSectionRow[];
  months: TdsMonthRow[];
  deductees: TdsDeducteeRow[];
  recent: TdsDetailRow[];
}

function partyName(legalName: string | null, tradeName: string | null): string {
  return tradeName || legalName || '—';
}

export async function getTdsSummary(fy: string): Promise<TdsSummary> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const { start, end } = fyDateRange(fy);

  const inRange = and(
    eq(appPayment.orgId, orgId),
    gt(appPayment.tdsAmount, '0'),
    gte(appPayment.paymentDate, start),
    lte(appPayment.paymentDate, end),
  );

  // ── By section ──────────────────────────────────────────────────────────────
  const bySectionP = safe(
    db
      .select({
        section: appPayment.tdsSection,
        tds: sql<string>`coalesce(sum(${appPayment.tdsAmount}), 0)`,
        base: sql<string>`coalesce(sum(${appPayment.grossAmount}), 0)`,
        count: sql<string>`count(*)`,
      })
      .from(appPayment)
      .where(inRange)
      .groupBy(appPayment.tdsSection),
    [],
  );

  // ── By month ────────────────────────────────────────────────────────────────
  const m = sql<string>`to_char(${appPayment.paymentDate}, 'YYYY-MM')`;
  const byMonthP = safe(
    db
      .select({
        m,
        tds: sql<string>`coalesce(sum(${appPayment.tdsAmount}), 0)`,
        count: sql<string>`count(*)`,
      })
      .from(appPayment)
      .where(inRange)
      .groupBy(m),
    [],
  );

  // ── By deductee ─────────────────────────────────────────────────────────────
  const byDeducteeP = safe(
    db
      .select({
        partyId: appPayment.organizationId,
        legalName: appOrganization.legalName,
        tradeName: appOrganization.tradeName,
        tds: sql<string>`coalesce(sum(${appPayment.tdsAmount}), 0)`,
        base: sql<string>`coalesce(sum(${appPayment.grossAmount}), 0)`,
        count: sql<string>`count(*)`,
      })
      .from(appPayment)
      .leftJoin(appOrganization, eq(appPayment.organizationId, appOrganization.id))
      .where(inRange)
      .groupBy(appPayment.organizationId, appOrganization.legalName, appOrganization.tradeName),
    [],
  );

  // ── Recent detail rows ──────────────────────────────────────────────────────
  const recentP = safe(
    db
      .select({
        id: appPayment.id,
        paymentDate: appPayment.paymentDate,
        ref: appPayment.referenceNumber,
        section: appPayment.tdsSection,
        rate: appPayment.tdsRate,
        gross: appPayment.grossAmount,
        tds: appPayment.tdsAmount,
        legalName: appOrganization.legalName,
        tradeName: appOrganization.tradeName,
      })
      .from(appPayment)
      .leftJoin(appOrganization, eq(appPayment.organizationId, appOrganization.id))
      .where(inRange)
      .orderBy(desc(appPayment.paymentDate))
      .limit(50),
    [],
  );

  const [sectionRows, monthRows, deducteeRows, recentRows] = await Promise.all([
    bySectionP,
    byMonthP,
    byDeducteeP,
    recentP,
  ]);

  // ── Sections (active only, with tds > 0) ────────────────────────────────────
  const sections: TdsSectionRow[] = [];
  let totalTds = 0;
  let deductionCount = 0;
  for (const row of sectionRows) {
    const tds = num(row.tds);
    const base = num(row.base);
    const count = Math.round(num(row.count));
    // Only count active sections with tds > 0 so the headline totals match the
    // sum of the section rows shown (an 'none'/inactive section is excluded).
    if (tds <= 0 || !isActiveSection(row.section)) continue;
    totalTds += tds;
    deductionCount += count;
    const code = row.section;
    sections.push({
      code,
      label: code,
      description: SECTION_DESCRIPTIONS[code],
      base: r2(base),
      tds: r2(tds),
      count,
      rate: base > 0 ? Math.round((tds / base) * 1000) / 10 : 0,
    });
  }
  sections.sort((a, b) => b.tds - a.tds);
  const sectionsUsed = sections.length;

  // ── Months (Apr → Mar) ──────────────────────────────────────────────────────
  const tdsByMonth = new Map<string, { tds: number; count: number }>();
  for (const row of monthRows) {
    tdsByMonth.set(row.m, { tds: num(row.tds), count: Math.round(num(row.count)) });
  }
  const currentKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  let currentMonthDue = 0;
  const months: TdsMonthRow[] = fyMonths(fy).map(({ key, label }) => {
    const bucket = tdsByMonth.get(key);
    const tds = r2(bucket?.tds ?? 0);
    const isCurrentMonth = key === currentKey;
    if (isCurrentMonth) currentMonthDue = tds;
    return {
      key,
      label,
      tds,
      count: bucket?.count ?? 0,
      depositBy: depositDue(key),
      isCurrentMonth,
    };
  });

  // ── Deductees (top 12 by tds) ───────────────────────────────────────────────
  const deductees: TdsDeducteeRow[] = deducteeRows
    .map((row) => ({
      name: partyName(row.legalName, row.tradeName),
      tds: r2(num(row.tds)),
      base: r2(num(row.base)),
      count: Math.round(num(row.count)),
    }))
    .filter((d) => d.tds > 0)
    .sort((a, b) => b.tds - a.tds)
    .slice(0, 12);

  // ── Recent detail rows ──────────────────────────────────────────────────────
  const recent: TdsDetailRow[] = recentRows.map((row) => ({
    id: row.id,
    date: row.paymentDate.toISOString(),
    party: partyName(row.legalName, row.tradeName),
    section: row.section,
    rate: num(row.rate),
    gross: r2(num(row.gross)),
    tds: r2(num(row.tds)),
    ref: row.ref,
  }));

  return {
    fy,
    generatedAt: new Date().toISOString(),
    totalTds: r2(totalTds),
    deductionCount,
    sectionsUsed,
    currentMonthDue: r2(currentMonthDue),
    sections,
    months,
    deductees,
    recent,
  };
}
