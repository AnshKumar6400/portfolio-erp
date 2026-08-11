import 'server-only';

import {
  appBankStatement,
  appCustomerPayment,
  appExpense,
  appOrganization,
  appSalesDoc,
  appVendorBill,
} from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, desc, eq, gte, isNotNull, notInArray, sql } from 'drizzle-orm';

/**
 * 13-week direct-method cash-flow forecast + runway.
 *
 * Built entirely from existing data — NO new tables:
 *  - opening cash  ← latest bank statement closing balance (per account)
 *  - inflows       ← open submitted invoices (netted by linked customer
 *                    payments), bucketed by expected collection date
 *                    (invoice date + customer payment terms)
 *  - outflows      ← open vendor bills (total − paid) by due date, plus a
 *                    trailing expense run-rate as recurring weekly opex
 *  - runway        ← first week the running balance crosses zero
 *
 * Overdue receivables/payables collapse into week 0 (expected imminently).
 * Projections, not actuals — clearly labelled as such in the UI. Resilient:
 * any failure degrades to an empty forecast rather than crashing the page.
 */

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;

export type CashSource = 'bank' | 'none';

export interface ForecastWeek {
  index: number;
  /** e.g. "23 Jun" — start of the week. */
  label: string;
  weekStart: string;
  inflow: number;
  outflow: number;
  net: number;
  balance: number;
}

export interface CashForecast {
  generatedAt: string;
  weeks: number;
  openingCash: number;
  cashSource: CashSource;
  weeklyOpex: number;
  series: ForecastWeek[];
  totalInflow: number;
  totalOutflow: number;
  endingBalance: number;
  lowestBalance: number;
  lowestWeekIndex: number;
  /** First week index the running balance goes negative; null = stays positive. */
  runwayWeeks: number | null;
}

function emptyForecast(weeks: number): CashForecast {
  return {
    generatedAt: new Date().toISOString(),
    weeks,
    openingCash: 0,
    cashSource: 'none',
    weeklyOpex: 0,
    series: [],
    totalInflow: 0,
    totalOutflow: 0,
    endingBalance: 0,
    lowestBalance: 0,
    lowestWeekIndex: 0,
    runwayWeeks: null,
  };
}

export async function getCashForecast(weeks = 13): Promise<CashForecast> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  try {
    const now = new Date();
    const horizonStart = now.getTime();

    const [bankRows, arRows, payRows, apRows, expense90] = await Promise.all([
      db
        .select({
          accountName: appBankStatement.accountName,
          closingBalance: appBankStatement.closingBalance,
        })
        .from(appBankStatement)
        .where(eq(appBankStatement.orgId, orgId))
        .orderBy(desc(appBankStatement.statementDate)),
      db
        .select({
          id: appSalesDoc.id,
          docDate: appSalesDoc.docDate,
          total: appSalesDoc.total,
          terms: appOrganization.paymentTermsDays,
        })
        .from(appSalesDoc)
        .innerJoin(appOrganization, eq(appSalesDoc.organizationId, appOrganization.id))
        .where(
          and(
            eq(appSalesDoc.orgId, orgId),
            eq(appSalesDoc.type, 'tax_invoice'),
            eq(appSalesDoc.status, 'submitted'),
          ),
        ),
      db
        .select({
          salesDocId: appCustomerPayment.salesDocId,
          paid: sql<string>`coalesce(sum(${appCustomerPayment.amount}), 0)`,
        })
        .from(appCustomerPayment)
        .where(and(eq(appCustomerPayment.orgId, orgId), isNotNull(appCustomerPayment.salesDocId)))
        .groupBy(appCustomerPayment.salesDocId),
      db
        .select({
          dueDate: appVendorBill.dueDate,
          total: appVendorBill.total,
          paidAmount: appVendorBill.paidAmount,
        })
        .from(appVendorBill)
        .where(
          and(
            eq(appVendorBill.orgId, orgId),
            notInArray(appVendorBill.status, ['paid', 'cancelled']),
          ),
        ),
      db
        .select({ v: sql<string>`coalesce(sum(${appExpense.amount}), 0)` })
        .from(appExpense)
        .where(
          and(
            eq(appExpense.orgId, orgId),
            notInArray(appExpense.status, ['rejected']),
            gte(appExpense.createdAt, new Date(horizonStart - 90 * DAY_MS)),
          ),
        ),
    ]);

    // Opening cash — latest closing balance per account.
    const latestPerAccount = new Map<string, number>();
    for (const r of bankRows) {
      if (!latestPerAccount.has(r.accountName))
        latestPerAccount.set(r.accountName, num(r.closingBalance));
    }
    const openingCash = [...latestPerAccount.values()].reduce((s, v) => s + v, 0);
    const cashSource: CashSource = bankRows.length > 0 ? 'bank' : 'none';

    // Recurring weekly opex from a trailing-90-day expense run-rate.
    const weeklyOpex = num(expense90[0]?.v) / 13;

    const paidByInvoice = new Map<string, number>(
      payRows.filter((p) => p.salesDocId).map((p) => [p.salesDocId as string, num(p.paid)]),
    );

    const inflow = new Array<number>(weeks).fill(0);
    const outflow = new Array<number>(weeks).fill(0);

    // Bucket helper — overdue collapses to week 0; beyond horizon is dropped.
    const bucket = (when: Date): number | null => {
      const w = Math.floor((when.getTime() - horizonStart) / WEEK_MS);
      if (w < 0) return 0;
      return w < weeks ? w : null;
    };

    // Inflows — open receivables by expected collection date.
    for (const r of arRows) {
      const outstanding = num(r.total) - (paidByInvoice.get(r.id) ?? 0);
      if (outstanding <= 0) continue;
      const expected = new Date(new Date(r.docDate).getTime() + (r.terms ?? 30) * DAY_MS);
      const w = bucket(expected);
      if (w !== null) inflow[w] = (inflow[w] ?? 0) + outstanding;
    }

    // Outflows — open payables by due date.
    for (const r of apRows) {
      const outstanding = num(r.total) - num(r.paidAmount);
      if (outstanding <= 0) continue;
      const w = bucket(new Date(r.dueDate));
      if (w !== null) outflow[w] = (outflow[w] ?? 0) + outstanding;
    }

    // Assemble the running balance, adding recurring opex each week.
    const series: ForecastWeek[] = [];
    let balance = openingCash;
    let lowestBalance = openingCash;
    let lowestWeekIndex = 0;
    let runwayWeeks: number | null = null;
    let totalInflow = 0;
    let totalOutflow = 0;

    for (let i = 0; i < weeks; i++) {
      const wIn = inflow[i] ?? 0;
      const wOut = (outflow[i] ?? 0) + weeklyOpex;
      const net = wIn - wOut;
      balance += net;
      totalInflow += wIn;
      totalOutflow += wOut;
      if (balance < lowestBalance) {
        lowestBalance = balance;
        lowestWeekIndex = i;
      }
      if (runwayWeeks === null && balance < 0) runwayWeeks = i;
      const weekStart = new Date(horizonStart + i * WEEK_MS);
      series.push({
        index: i,
        label: weekStart.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        weekStart: weekStart.toISOString(),
        inflow: wIn,
        outflow: wOut,
        net,
        balance,
      });
    }

    return {
      generatedAt: now.toISOString(),
      weeks,
      openingCash,
      cashSource,
      weeklyOpex,
      series,
      totalInflow,
      totalOutflow,
      endingBalance: balance,
      lowestBalance,
      lowestWeekIndex,
      runwayWeeks,
    };
  } catch {
    return emptyForecast(weeks);
  }
}
