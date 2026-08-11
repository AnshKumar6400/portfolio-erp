import 'server-only';

import {
  appCustomerPayment,
  appExpense,
  appJournalEntry,
  appJournalLine,
  appOpeningBalance,
  appOrganization,
  appPayment,
  appSalesDoc,
  appVendorBill,
} from '@/db/schema';
import { auth } from '@/lib/auth';
import {
  ACCOUNTS,
  ACCOUNT_CODES,
  type Account,
  type AccountType,
  getAccount,
} from '@/lib/chart-of-accounts';
import { db } from '@/lib/db';
import { fyDateRange } from '@/lib/fy';
import {
  type JournalEntry,
  billEntry,
  expenseEntry,
  fixedAssetEntries,
  invoiceEntry,
  manualEntry,
  openingEntry,
  paymentEntry,
  receiptEntry,
} from '@/lib/posting-rules';
import { getFixedAssets } from '@/server/queries/fixed-assets';
import { and, asc, eq, gte, lte, notInArray, sql } from 'drizzle-orm';

/**
 * Posted general ledger — assembles real double-entry postings from the live
 * subledgers (sales, purchases, cash, expenses, fixed assets, opening balances)
 * plus any manual journals, via the pure posting-rules engine. Account balances
 * roll up from actual balanced postings, so the trial balance ties without an
 * equity plug.
 */

const TAX_INVOICE = { type: 'tax_invoice', status: 'submitted' } as const;

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const fmtDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Ignore malformed historical dates instead of crashing the whole ledger. */
const iso = (v: Date | string): string | null => {
  const date = v instanceof Date ? v : new Date(v);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

async function safe<T>(q: PromiseLike<T[]>, fallback: T[]): Promise<T[]> {
  try {
    return await q;
  } catch {
    return fallback;
  }
}

/** Heuristically map an opening-balance account name to a chart-of-account code. */
function mapOpeningAccount(name: string): string {
  const n = name.toLowerCase();
  if (/cash|bank/.test(n)) return ACCOUNT_CODES.CASH;
  if (/receivable|debtor|sundry debtor/.test(n)) return ACCOUNT_CODES.AR;
  if (/payable|creditor|sundry creditor/.test(n)) return ACCOUNT_CODES.AP;
  if (/inventory|stock|material/.test(n)) return ACCOUNT_CODES.INVENTORY;
  if (/input|itc/.test(n)) return ACCOUNT_CODES.ITC;
  if (/output gst|gst payable|tax payable/.test(n)) return ACCOUNT_CODES.GST_OUTPUT;
  if (/tds/.test(n)) return ACCOUNT_CODES.TDS_PAYABLE;
  if (/fixed|plant|machinery|equipment|furniture|vehicle|building|computer/.test(n))
    return ACCOUNT_CODES.FIXED_ASSETS;
  if (/depreciation/.test(n)) return ACCOUNT_CODES.ACCUM_DEP;
  if (/capital|equity|reserve|retained|partner|proprietor/.test(n)) return ACCOUNT_CODES.EQUITY;
  if (/loan|borrowing|od|overdraft/.test(n)) return ACCOUNT_CODES.OTHER_LIABILITY;
  if (/sales|revenue|income/.test(n)) return ACCOUNT_CODES.REVENUE;
  return ACCOUNT_CODES.OPENING_EQUITY;
}

/** Load expenses as posting-rule docs, degrading if migration 0027 is absent. */
async function loadExpenses(orgId: string, start: Date, end: Date) {
  const orgName = (legal: string | null, trade: string | null, fallback: string | null) =>
    trade || legal || fallback || 'Expense';
  try {
    const expenseDate = sql`coalesce(${appExpense.expenseDate}, ${appExpense.createdAt})`;
    const rows = await db
      .select({
        id: appExpense.id,
        date: sql<string>`${expenseDate}`,
        amount: appExpense.amount,
        gst: appExpense.gstAmount,
        itcEligible: appExpense.itcEligible,
        kind: appExpense.kind,
        merchant: appExpense.merchant,
        description: appExpense.description,
        category: appExpense.category,
      })
      .from(appExpense)
      .where(
        and(
          eq(appExpense.orgId, orgId),
          notInArray(appExpense.status, ['rejected']),
          gte(expenseDate, start),
          lte(expenseDate, end),
        ),
      );
    return rows.flatMap((r) => {
      const date = iso(r.date);
      return date
        ? [
            {
              id: r.id,
              ref: r.category || 'Expense',
              date,
              amount: num(r.amount),
              gst: num(r.gst),
              itcEligible: Boolean(r.itcEligible),
              pettyCash: r.kind === 'petty_cash',
              party: orgName(null, r.merchant, r.description),
            },
          ]
        : [];
    });
  } catch {
    try {
      const rows = await db
        .select({
          id: appExpense.id,
          date: appExpense.createdAt,
          amount: appExpense.amount,
          description: appExpense.description,
        })
        .from(appExpense)
        .where(
          and(
            eq(appExpense.orgId, orgId),
            notInArray(appExpense.status, ['rejected']),
            gte(appExpense.createdAt, start),
            lte(appExpense.createdAt, end),
          ),
        );
      return rows.flatMap((r) => {
        const date = iso(r.date);
        return date
          ? [
              {
                id: r.id,
                ref: 'Expense',
                date,
                amount: num(r.amount),
                gst: 0,
                itcEligible: false,
                pettyCash: false,
                party: r.description || 'Expense',
              },
            ]
          : [];
      });
    } catch {
      return [];
    }
  }
}

/** Build the full set of balanced journal entries for the fiscal year. */
async function buildEntries(fy: string): Promise<JournalEntry[]> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const { start, end } = fyDateRange(fy);
  const startDate = fmtDate(start);
  const endDate = fmtDate(end);

  const [
    invoiceRows,
    receiptRows,
    billRows,
    paymentRows,
    openingRows,
    journalRows,
    expenses,
    assets,
  ] = await Promise.all([
    safe(
      db
        .select({
          id: appSalesDoc.id,
          ref: appSalesDoc.docNumber,
          date: appSalesDoc.docDate,
          subtotal: appSalesDoc.subtotal,
          cgst: appSalesDoc.cgst,
          sgst: appSalesDoc.sgst,
          igst: appSalesDoc.igst,
        })
        .from(appSalesDoc)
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
    ),
    safe(
      db
        .select({
          id: appCustomerPayment.id,
          ref: appCustomerPayment.razorpayPaymentId,
          date: appCustomerPayment.paymentDate,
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
    ),
    safe(
      db
        .select({
          id: appVendorBill.id,
          ref: appVendorBill.billNumber,
          date: appVendorBill.billDate,
          subtotal: appVendorBill.subtotal,
          cgst: appVendorBill.cgst,
          sgst: appVendorBill.sgst,
          igst: appVendorBill.igst,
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
    ),
    safe(
      db
        .select({
          id: appPayment.id,
          ref: appPayment.referenceNumber,
          mode: appPayment.paymentMode,
          date: appPayment.paymentDate,
          gross: appPayment.grossAmount,
          net: appPayment.netAmount,
          tds: appPayment.tdsAmount,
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
    ),
    safe(
      db
        .select({
          accountCode: appOpeningBalance.accountCode,
          accountName: appOpeningBalance.accountName,
          drCr: appOpeningBalance.drCr,
          amount: appOpeningBalance.amount,
        })
        .from(appOpeningBalance)
        .where(eq(appOpeningBalance.orgId, orgId)),
      [],
    ),
    safe(
      db
        .select({
          entryId: appJournalEntry.id,
          entryDate: appJournalEntry.entryDate,
          narration: appJournalEntry.narration,
          account: appJournalLine.accountCode,
          debit: appJournalLine.debit,
          credit: appJournalLine.credit,
        })
        .from(appJournalEntry)
        .innerJoin(appJournalLine, eq(appJournalLine.entryId, appJournalEntry.id))
        .where(
          and(
            eq(appJournalEntry.orgId, orgId),
            gte(appJournalEntry.entryDate, startDate),
            lte(appJournalEntry.entryDate, endDate),
          ),
        )
        .orderBy(asc(appJournalEntry.entryDate)),
      [],
    ),
    loadExpenses(orgId, start, end),
    getFixedAssets(fy),
  ]);

  const entries: JournalEntry[] = [];

  for (const r of invoiceRows) {
    const date = iso(r.date);
    if (!date) continue;
    entries.push(
      invoiceEntry({
        id: r.id,
        ref: r.ref,
        date,
        subtotal: num(r.subtotal),
        gst: num(r.cgst) + num(r.sgst) + num(r.igst),
      }),
    );
  }
  for (const r of receiptRows) {
    const date = iso(r.date);
    if (!date) continue;
    entries.push(
      receiptEntry({
        id: r.id,
        ref: r.ref || 'Receipt',
        date,
        amount: num(r.amount),
        party: r.tradeName || r.legalName,
      }),
    );
  }
  for (const r of billRows) {
    const date = iso(r.date);
    if (!date) continue;
    entries.push(
      billEntry({
        id: r.id,
        ref: r.ref,
        date,
        subtotal: num(r.subtotal),
        gst: num(r.cgst) + num(r.sgst) + num(r.igst),
        party: r.tradeName || r.legalName,
      }),
    );
  }
  for (const r of paymentRows) {
    const date = iso(r.date);
    if (!date) continue;
    const gross = num(r.gross) || num(r.net) + num(r.tds);
    entries.push(
      paymentEntry({
        id: r.id,
        ref: r.ref || r.mode,
        date,
        gross,
        tds: num(r.tds),
        party: r.tradeName || r.legalName || 'Supplier',
      }),
    );
  }
  for (const e of expenses) {
    entries.push(expenseEntry(e));
  }

  // Opening balances → one balanced opening entry.
  if (openingRows.length > 0) {
    const mapped = openingRows.map((o) => {
      // Prefer the stored chart-of-account code; fall back to the name heuristic.
      const code = getAccount(o.accountCode) ? o.accountCode : mapOpeningAccount(o.accountName);
      const amount = num(o.amount);
      return o.drCr === 'DR'
        ? { account: code, debit: amount, credit: 0 }
        : { account: code, debit: 0, credit: amount };
    });
    const opening = openingEntry(`${fyDateRange(fy).start.getFullYear()}-04-01`, mapped);
    if (opening) entries.push(opening);
  }

  // Manual journals → group lines by entry.
  const byEntry = new Map<string, { date: string; narration: string; lines: typeof journalRows }>();
  for (const row of journalRows) {
    const date = iso(row.entryDate);
    if (!date) continue;
    const g = byEntry.get(row.entryId);
    if (g) g.lines.push(row);
    else
      byEntry.set(row.entryId, {
        date,
        narration: row.narration || '',
        lines: [row],
      });
  }
  for (const [id, g] of byEntry) {
    entries.push(
      manualEntry({
        id,
        date: g.date,
        narration: g.narration,
        lines: g.lines.map((l) => ({
          account: l.account,
          debit: num(l.debit),
          credit: num(l.credit),
        })),
      }),
    );
  }

  // Fixed assets (gross block, accumulated & current-year depreciation).
  for (const e of fixedAssetEntries({
    date: `${start.getFullYear()}-04-01`,
    grossBlock: assets.summary.grossBlock,
    accumulatedDep: assets.summary.accumulatedDep,
    fyDepreciation: assets.summary.fyDepreciation,
  })) {
    entries.push(e);
  }

  return entries;
}

export interface LedgerAccountRow {
  code: string;
  name: string;
  type: AccountType;
  group: string;
  debit: number;
  credit: number;
  /** Signed balance on the account's normal side (positive = normal). */
  balance: number;
  postings: number;
}

export interface TbLine {
  code: string;
  name: string;
  type: AccountType;
  debit: number;
  credit: number;
}

export interface PostedLedger {
  fy: string;
  generatedAt: string;
  accounts: LedgerAccountRow[];
  trialBalance: { rows: TbLine[]; totalDebit: number; totalCredit: number; balanced: boolean };
  totalsByType: Record<AccountType, number>;
  entryCount: number;
  postingCount: number;
  hasManual: boolean;
}

function aggregate(entries: JournalEntry[]) {
  const dr = new Map<string, number>();
  const cr = new Map<string, number>();
  const count = new Map<string, number>();
  let postingCount = 0;
  for (const e of entries) {
    for (const l of e.lines) {
      dr.set(l.account, (dr.get(l.account) ?? 0) + l.debit);
      cr.set(l.account, (cr.get(l.account) ?? 0) + l.credit);
      count.set(l.account, (count.get(l.account) ?? 0) + 1);
      postingCount += 1;
    }
  }
  return { dr, cr, count, postingCount };
}

export async function getPostedLedger(fy: string): Promise<PostedLedger> {
  await auth();
  const entries = await buildEntries(fy);
  const { dr, cr, count, postingCount } = aggregate(entries);

  const accounts: LedgerAccountRow[] = [];
  const tbRows: TbLine[] = [];
  const totalsByType: Record<AccountType, number> = {
    asset: 0,
    liability: 0,
    equity: 0,
    income: 0,
    expense: 0,
  };
  let totalDebit = 0;
  let totalCredit = 0;

  for (const acc of ACCOUNTS) {
    const debit = r2(dr.get(acc.code) ?? 0);
    const credit = r2(cr.get(acc.code) ?? 0);
    const postings = count.get(acc.code) ?? 0;
    if (postings === 0 && debit === 0 && credit === 0) continue;

    const net = r2(debit - credit);
    const balance = acc.normalSide === 'debit' ? net : r2(-net);
    accounts.push({
      code: acc.code,
      name: acc.name,
      type: acc.type,
      group: acc.group,
      debit,
      credit,
      balance,
      postings,
    });
    totalsByType[acc.type] = r2(totalsByType[acc.type] + balance);

    if (net >= 0) {
      tbRows.push({ code: acc.code, name: acc.name, type: acc.type, debit: net, credit: 0 });
      totalDebit += net;
    } else {
      tbRows.push({ code: acc.code, name: acc.name, type: acc.type, debit: 0, credit: -net });
      totalCredit += -net;
    }
  }

  totalDebit = r2(totalDebit);
  totalCredit = r2(totalCredit);

  return {
    fy,
    generatedAt: new Date().toISOString(),
    accounts,
    trialBalance: {
      rows: tbRows,
      totalDebit,
      totalCredit,
      balanced: Math.abs(totalDebit - totalCredit) < 0.5,
    },
    totalsByType,
    entryCount: entries.length,
    postingCount,
    hasManual: entries.some((e) => e.source === 'manual'),
  };
}

export interface AccountPosting {
  date: string;
  source: string;
  ref: string;
  narration: string;
  href: string | null;
  debit: number;
  credit: number;
  running: number;
}

export interface AccountLedger {
  fy: string;
  account: Account;
  openingNote: string;
  postings: AccountPosting[];
  totalDebit: number;
  totalCredit: number;
  closing: number;
  truncated: boolean;
  shown: number;
}

const MAX_POSTINGS = 400;

export async function getAccountLedger(fy: string, code: string): Promise<AccountLedger | null> {
  await auth();
  const account = getAccount(code);
  if (!account) return null;

  const entries = await buildEntries(fy);
  const debitNormal = account.normalSide === 'debit';

  const raw: Array<Omit<AccountPosting, 'running'>> = [];
  for (const e of entries) {
    for (const l of e.lines) {
      if (l.account !== code) continue;
      raw.push({
        date: e.date,
        source: e.source,
        ref: e.ref,
        narration: e.narration,
        href: e.href,
        debit: r2(l.debit),
        credit: r2(l.credit),
      });
    }
  }

  raw.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  let running = 0;
  let totalDebit = 0;
  let totalCredit = 0;
  const postings: AccountPosting[] = raw.map((p) => {
    running = r2(running + (debitNormal ? p.debit - p.credit : p.credit - p.debit));
    totalDebit = r2(totalDebit + p.debit);
    totalCredit = r2(totalCredit + p.credit);
    return { ...p, running };
  });

  // Newest first for display; running already reflects chronological order.
  postings.reverse();
  const truncated = postings.length > MAX_POSTINGS;
  const shown = postings.slice(0, MAX_POSTINGS);

  return {
    fy,
    account,
    openingNote: `Running balance on the ${account.normalSide} side`,
    postings: shown,
    totalDebit,
    totalCredit,
    closing: running,
    truncated,
    shown: shown.length,
  };
}
