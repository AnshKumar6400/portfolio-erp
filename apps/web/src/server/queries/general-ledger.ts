import 'server-only';

import {
  appCustomerPayment,
  appExpense,
  appOrganization,
  appPayment,
  appSalesDoc,
  appVendorBill,
} from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { fyDateRange } from '@/lib/fy';
import { and, eq, gte, lte, notInArray, sql } from 'drizzle-orm';

/**
 * General ledger / day book — a unified chronological transaction journal for a
 * fiscal year, derived live from the sales, purchase, cash and expense ledgers.
 *
 * Honest conventions:
 *  - Tax invoices and vendor bills are recorded on an **accrual** basis (income
 *    earned / expense incurred) and carry no cash movement here.
 *  - Customer receipts and vendor payments are **actual cash** movements
 *    (money in / money out).
 *  - Expenses are treated as cash-out on an accrual footing (incurred spend).
 *
 * This is a transaction journal, not a posted double-entry general ledger with
 * running account balances.
 */

const TAX_INVOICE = { type: 'tax_invoice', status: 'submitted' } as const;
const MAX_ROWS = 250;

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

export type LedgerKind = 'invoice' | 'receipt' | 'bill' | 'payment' | 'expense';

const LEDGER_KINDS: readonly LedgerKind[] = ['invoice', 'receipt', 'bill', 'payment', 'expense'];

function isLedgerKind(value: string | null | undefined): value is LedgerKind {
  return value != null && (LEDGER_KINDS as readonly string[]).includes(value);
}

export interface LedgerEntry {
  id: string;
  date: string;
  kind: LedgerKind;
  ref: string;
  party: string;
  amount: number;
  inflow: number;
  outflow: number;
  accrual: 'in' | 'out' | null;
  href: string | null;
}

export interface GeneralLedger {
  fy: string;
  generatedAt: string;
  summary: {
    byKind: Record<LedgerKind, { count: number; total: number }>;
    moneyIn: number;
    moneyOut: number;
    netCash: number;
    entryCount: number;
  };
  entries: LedgerEntry[];
  kind: LedgerKind | null;
  truncated: boolean;
  shown: number;
}

export async function getGeneralLedger(fy: string, kind?: string): Promise<GeneralLedger> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const { start, end } = fyDateRange(fy);

  // 1 ── Tax invoices (accrual income, not cash) ──────────────────────────────
  const invoicesP = safe(
    db
      .select({
        id: appSalesDoc.id,
        date: appSalesDoc.docDate,
        ref: appSalesDoc.docNumber,
        total: appSalesDoc.total,
        legalName: appOrganization.legalName,
        tradeName: appOrganization.tradeName,
      })
      .from(appSalesDoc)
      .innerJoin(appOrganization, eq(appSalesDoc.organizationId, appOrganization.id))
      .where(
        and(
          eq(appSalesDoc.orgId, orgId),
          eq(appSalesDoc.type, TAX_INVOICE.type),
          eq(appSalesDoc.status, TAX_INVOICE.status),
          gte(appSalesDoc.docDate, start),
          lte(appSalesDoc.docDate, end),
        ),
      ),
    [],
  );

  // 2 ── Customer receipts (cash in) ──────────────────────────────────────────
  const receiptsP = safe(
    db
      .select({
        id: appCustomerPayment.id,
        date: appCustomerPayment.paymentDate,
        ref: appCustomerPayment.razorpayPaymentId,
        amount: appCustomerPayment.amount,
        legalName: appOrganization.legalName,
        tradeName: appOrganization.tradeName,
      })
      .from(appCustomerPayment)
      .innerJoin(appOrganization, eq(appCustomerPayment.organizationId, appOrganization.id))
      .where(
        and(
          eq(appCustomerPayment.orgId, orgId),
          gte(appCustomerPayment.paymentDate, start),
          lte(appCustomerPayment.paymentDate, end),
        ),
      ),
    [],
  );

  // 3 ── Vendor bills (accrual expense, not cash) ─────────────────────────────
  const billsP = safe(
    db
      .select({
        id: appVendorBill.id,
        date: appVendorBill.billDate,
        ref: appVendorBill.billNumber,
        total: appVendorBill.total,
        legalName: appOrganization.legalName,
        tradeName: appOrganization.tradeName,
      })
      .from(appVendorBill)
      .innerJoin(appOrganization, eq(appVendorBill.organizationId, appOrganization.id))
      .where(
        and(
          eq(appVendorBill.orgId, orgId),
          notInArray(appVendorBill.status, ['cancelled']),
          gte(appVendorBill.billDate, start),
          lte(appVendorBill.billDate, end),
        ),
      ),
    [],
  );

  // 4 ── Vendor payments (cash out) — organisation is nullable, left join ──────
  const paymentsP = safe(
    db
      .select({
        id: appPayment.id,
        date: appPayment.paymentDate,
        referenceNumber: appPayment.referenceNumber,
        paymentMode: appPayment.paymentMode,
        netAmount: appPayment.netAmount,
        legalName: appOrganization.legalName,
        tradeName: appOrganization.tradeName,
      })
      .from(appPayment)
      .leftJoin(appOrganization, eq(appPayment.organizationId, appOrganization.id))
      .where(
        and(
          eq(appPayment.orgId, orgId),
          gte(appPayment.paymentDate, start),
          lte(appPayment.paymentDate, end),
        ),
      ),
    [],
  );

  // 5 ── Expenses (cash out, accrual footing) ─────────────────────────────────
  // Wrapped in safe() — category/expenseDate/merchant arrive in migration 0027
  // and may be absent in some envs; description always exists as a fallback.
  const expenseDate = sql`coalesce(${appExpense.expenseDate}, ${appExpense.createdAt})`;
  const expensesP = safe(
    db
      .select({
        id: appExpense.id,
        date: sql<string>`${expenseDate}`,
        category: appExpense.category,
        merchant: appExpense.merchant,
        description: appExpense.description,
        amount: appExpense.amount,
      })
      .from(appExpense)
      .where(
        and(
          eq(appExpense.orgId, orgId),
          notInArray(appExpense.status, ['rejected']),
          gte(expenseDate, start),
          lte(expenseDate, end),
        ),
      ),
    [],
  );

  const [invoiceRows, receiptRows, billRows, paymentRows, expenseRows] = await Promise.all([
    invoicesP,
    receiptsP,
    billsP,
    paymentsP,
    expensesP,
  ]);

  // Historical imports can contain malformed dates. A single bad ledger row
  // must not make the entire finance page unavailable.
  const toIso = (value: Date | string): string | null => {
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  };

  const entries: LedgerEntry[] = [];

  for (const row of invoiceRows) {
    const date = toIso(row.date);
    if (!date) continue;
    const amount = num(row.total);
    entries.push({
      id: row.id,
      date,
      kind: 'invoice',
      ref: row.ref,
      party: row.tradeName || row.legalName,
      amount,
      inflow: 0,
      outflow: 0,
      accrual: 'in',
      href: `/sales/invoices/${row.id}`,
    });
  }

  for (const row of receiptRows) {
    const date = toIso(row.date);
    if (!date) continue;
    const amount = num(row.amount);
    entries.push({
      id: row.id,
      date,
      kind: 'receipt',
      ref: row.ref || 'Receipt',
      party: row.tradeName || row.legalName,
      amount,
      inflow: amount,
      outflow: 0,
      accrual: null,
      href: null,
    });
  }

  for (const row of billRows) {
    const date = toIso(row.date);
    if (!date) continue;
    const amount = num(row.total);
    entries.push({
      id: row.id,
      date,
      kind: 'bill',
      ref: row.ref,
      party: row.tradeName || row.legalName,
      amount,
      inflow: 0,
      outflow: 0,
      accrual: 'out',
      href: `/vendor-bills/${row.id}`,
    });
  }

  for (const row of paymentRows) {
    const date = toIso(row.date);
    if (!date) continue;
    const amount = num(row.netAmount);
    entries.push({
      id: row.id,
      date,
      kind: 'payment',
      ref: row.referenceNumber || row.paymentMode,
      party: row.tradeName || row.legalName || '—',
      amount,
      inflow: 0,
      outflow: amount,
      accrual: null,
      href: null,
    });
  }

  for (const row of expenseRows) {
    const date = toIso(row.date);
    if (!date) continue;
    const amount = num(row.amount);
    entries.push({
      id: row.id,
      date,
      kind: 'expense',
      ref: row.category || 'Expense',
      party: row.merchant || row.description || '—',
      amount,
      inflow: 0,
      outflow: amount,
      accrual: 'out',
      href: null,
    });
  }

  // ── Summary over the FULL set (before any kind filter) ──────────────────────
  const byKind: Record<LedgerKind, { count: number; total: number }> = {
    invoice: { count: 0, total: 0 },
    receipt: { count: 0, total: 0 },
    bill: { count: 0, total: 0 },
    payment: { count: 0, total: 0 },
    expense: { count: 0, total: 0 },
  };
  let moneyIn = 0;
  let moneyOut = 0;

  for (const entry of entries) {
    const bucket = byKind[entry.kind];
    bucket.count += 1;
    bucket.total += entry.amount;
    moneyIn += entry.inflow;
    moneyOut += entry.outflow;
  }

  for (const k of LEDGER_KINDS) {
    byKind[k].total = r2(byKind[k].total);
  }

  const summary = {
    byKind,
    moneyIn: r2(moneyIn),
    moneyOut: r2(moneyOut),
    netCash: r2(moneyIn - moneyOut),
    entryCount: entries.length,
  };

  // ── Sort newest first (stable tie-break by insertion order) ─────────────────
  const indexed = entries.map((entry, i) => ({ entry, i }));
  indexed.sort((a, b) => {
    const diff = new Date(b.entry.date).getTime() - new Date(a.entry.date).getTime();
    return diff !== 0 ? diff : a.i - b.i;
  });
  let sorted = indexed.map(({ entry }) => ({
    ...entry,
    amount: r2(entry.amount),
    inflow: r2(entry.inflow),
    outflow: r2(entry.outflow),
  }));

  // ── Optional per-kind filter (summary stays over the full set) ──────────────
  const activeKind = isLedgerKind(kind) ? kind : null;
  if (activeKind) {
    sorted = sorted.filter((entry) => entry.kind === activeKind);
  }

  const totalAfterFilter = sorted.length;
  const truncated = totalAfterFilter > MAX_ROWS;
  const visible = sorted.slice(0, MAX_ROWS);

  return {
    fy,
    generatedAt: new Date().toISOString(),
    summary,
    entries: visible,
    kind: activeKind,
    truncated,
    shown: visible.length,
  };
}
