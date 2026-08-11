/**
 * Posting-rules engine — pure, isomorphic. Turns each subledger document into a
 * **balanced** double-entry journal entry. Because every builder emits equal
 * debits and credits, the assembled trial balance ties from real postings (no
 * equity plug). Shared by the posted general-ledger query and unit tests.
 *
 * Accounting conventions (kept honest; documented in the GL UI):
 *  - Sales invoices: Dr Accounts Receivable (ex-GST + GST) / Cr Revenue (ex-GST)
 *    / Cr Output GST. Receivable is taken as subtotal + GST so the entry always
 *    balances regardless of any stored rounding in `total`.
 *  - Customer receipts: Dr Cash & Bank / Cr Accounts Receivable.
 *  - Vendor bills: Dr Purchases (ex-GST) / Dr Input GST (ITC) / Cr Accounts
 *    Payable (ex-GST + GST). Inventory is not posted here — purchases are
 *    expensed directly (the stock module values inventory separately).
 *  - Vendor payments: Dr Accounts Payable (gross) / Cr Cash (gross − TDS) /
 *    Cr TDS Payable. TDS withheld at payment lands in TDS Payable.
 *  - Expenses: Dr Employee/Reimbursable Expense (net of claimable ITC) /
 *    Dr Input GST (claimable ITC) / Cr Cash (petty cash) or Reimbursements
 *    Payable (out-of-pocket).
 *  - Fixed assets: brought onto the books against Opening Balance Equity (the
 *    original cash outlay is captured under payments); depreciation charges the
 *    P&L and accumulates in the contra-asset.
 *  - Opening balances: each mapped line posted as Dr/Cr, with any residual
 *    parked in Opening Balance Equity so the opening set balances.
 */

import { ACCOUNT_CODES } from './chart-of-accounts';

export type PostingSource =
  | 'invoice'
  | 'receipt'
  | 'bill'
  | 'payment'
  | 'expense'
  | 'depreciation'
  | 'opening'
  | 'manual';

export interface JournalLine {
  account: string;
  debit: number;
  credit: number;
}

export interface JournalEntry {
  source: PostingSource;
  date: string;
  ref: string;
  narration: string;
  href: string | null;
  lines: JournalLine[];
}

export const round2 = (n: number): number => Math.round(n * 100) / 100;

/** A debit line (always non-negative). */
export const dr = (account: string, amount: number): JournalLine => ({
  account,
  debit: round2(Math.abs(amount)),
  credit: 0,
});

/** A credit line (always non-negative). */
export const cr = (account: string, amount: number): JournalLine => ({
  account,
  debit: 0,
  credit: round2(Math.abs(amount)),
});

/** Drop lines that round to zero — they carry no information. */
const nonZero = (lines: JournalLine[]): JournalLine[] =>
  lines.filter((l) => l.debit > 0.005 || l.credit > 0.005);

export const entryDebits = (e: JournalEntry): number =>
  round2(e.lines.reduce((s, l) => s + l.debit, 0));
export const entryCredits = (e: JournalEntry): number =>
  round2(e.lines.reduce((s, l) => s + l.credit, 0));

/** An entry is balanced when its debits equal its credits (to the paisa). */
export const isBalanced = (e: JournalEntry): boolean =>
  Math.abs(entryDebits(e) - entryCredits(e)) < 0.01;

// ── Subledger document inputs ─────────────────────────────────────────────────

export interface InvoiceDoc {
  id: string;
  ref: string;
  date: string;
  subtotal: number;
  gst: number;
}
export interface ReceiptDoc {
  id: string;
  ref: string;
  date: string;
  amount: number;
  party: string;
}
export interface BillDoc {
  id: string;
  ref: string;
  date: string;
  subtotal: number;
  gst: number;
  party: string;
}
export interface PaymentDoc {
  id: string;
  ref: string;
  date: string;
  gross: number;
  tds: number;
  party: string;
}
export interface ExpenseDoc {
  id: string;
  ref: string;
  date: string;
  amount: number;
  gst: number;
  itcEligible: boolean;
  pettyCash: boolean;
  party: string;
}
export interface FixedAssetTotals {
  date: string;
  grossBlock: number;
  accumulatedDep: number;
  fyDepreciation: number;
}

// ── Builders (each returns a balanced entry) ──────────────────────────────────

export function invoiceEntry(d: InvoiceDoc): JournalEntry {
  const receivable = round2(d.subtotal + d.gst);
  return {
    source: 'invoice',
    date: d.date,
    ref: d.ref,
    narration: `Tax invoice ${d.ref}`,
    href: `/sales/invoices/${d.id}`,
    lines: nonZero([
      dr(ACCOUNT_CODES.AR, receivable),
      cr(ACCOUNT_CODES.REVENUE, d.subtotal),
      cr(ACCOUNT_CODES.GST_OUTPUT, d.gst),
    ]),
  };
}

export function receiptEntry(d: ReceiptDoc): JournalEntry {
  return {
    source: 'receipt',
    date: d.date,
    ref: d.ref,
    narration: `Receipt from ${d.party}`,
    href: null,
    lines: nonZero([dr(ACCOUNT_CODES.CASH, d.amount), cr(ACCOUNT_CODES.AR, d.amount)]),
  };
}

export function billEntry(d: BillDoc): JournalEntry {
  const payable = round2(d.subtotal + d.gst);
  return {
    source: 'bill',
    date: d.date,
    ref: d.ref,
    narration: `Vendor bill ${d.ref} — ${d.party}`,
    href: `/vendor-bills/${d.id}`,
    lines: nonZero([
      dr(ACCOUNT_CODES.PURCHASES, d.subtotal),
      dr(ACCOUNT_CODES.ITC, d.gst),
      cr(ACCOUNT_CODES.AP, payable),
    ]),
  };
}

export function paymentEntry(d: PaymentDoc): JournalEntry {
  const bank = round2(d.gross - d.tds);
  return {
    source: 'payment',
    date: d.date,
    ref: d.ref,
    narration: `Payment to ${d.party}`,
    href: null,
    lines: nonZero([
      dr(ACCOUNT_CODES.AP, d.gross),
      cr(ACCOUNT_CODES.CASH, bank),
      cr(ACCOUNT_CODES.TDS_PAYABLE, d.tds),
    ]),
  };
}

export function expenseEntry(d: ExpenseDoc): JournalEntry {
  const itc = d.itcEligible ? d.gst : 0;
  const net = round2(d.amount - itc);
  const counter = d.pettyCash ? ACCOUNT_CODES.CASH : ACCOUNT_CODES.REIMB_PAYABLE;
  return {
    source: 'expense',
    date: d.date,
    ref: d.ref,
    narration: d.pettyCash ? `Petty cash — ${d.party}` : `Reimbursable expense — ${d.party}`,
    href: null,
    lines: nonZero([
      dr(ACCOUNT_CODES.EMPLOYEE_EXP, net),
      dr(ACCOUNT_CODES.ITC, itc),
      cr(counter, d.amount),
    ]),
  };
}

/**
 * Fixed assets, as up-to-three balanced entries:
 *  1. bring gross block onto the books against opening equity,
 *  2. park prior-year accumulated depreciation in opening equity,
 *  3. charge the current FY's depreciation to the P&L.
 */
export function fixedAssetEntries(d: FixedAssetTotals): JournalEntry[] {
  const priorDep = round2(d.accumulatedDep - d.fyDepreciation);
  const entries: JournalEntry[] = [];
  if (d.grossBlock > 0.005) {
    entries.push({
      source: 'depreciation',
      date: d.date,
      ref: 'Fixed assets',
      narration: 'Capitalised assets brought onto the ledger',
      href: '/finance/assets',
      lines: nonZero([
        dr(ACCOUNT_CODES.FIXED_ASSETS, d.grossBlock),
        cr(ACCOUNT_CODES.OPENING_EQUITY, d.grossBlock),
      ]),
    });
  }
  if (priorDep > 0.005) {
    entries.push({
      source: 'depreciation',
      date: d.date,
      ref: 'Accumulated depreciation',
      narration: 'Depreciation charged in prior years',
      href: '/finance/assets',
      lines: nonZero([
        dr(ACCOUNT_CODES.OPENING_EQUITY, priorDep),
        cr(ACCOUNT_CODES.ACCUM_DEP, priorDep),
      ]),
    });
  }
  if (d.fyDepreciation > 0.005) {
    entries.push({
      source: 'depreciation',
      date: d.date,
      ref: 'Depreciation',
      narration: 'Depreciation for the year (Schedule II)',
      href: '/finance/assets',
      lines: nonZero([
        dr(ACCOUNT_CODES.DEPRECIATION, d.fyDepreciation),
        cr(ACCOUNT_CODES.ACCUM_DEP, d.fyDepreciation),
      ]),
    });
  }
  return entries;
}

/**
 * Opening-balance entry: post each already-mapped line, then add a single
 * Opening Balance Equity line for any residual so the opening set balances.
 */
export function openingEntry(
  date: string,
  mapped: Array<{ account: string; debit: number; credit: number }>,
): JournalEntry | null {
  const lines = nonZero(
    mapped.map((m) => ({ account: m.account, debit: round2(m.debit), credit: round2(m.credit) })),
  );
  if (lines.length === 0) return null;
  const debit = round2(lines.reduce((s, l) => s + l.debit, 0));
  const credit = round2(lines.reduce((s, l) => s + l.credit, 0));
  const residual = round2(debit - credit);
  if (Math.abs(residual) > 0.005) {
    lines.push(
      residual > 0
        ? cr(ACCOUNT_CODES.OPENING_EQUITY, residual)
        : dr(ACCOUNT_CODES.OPENING_EQUITY, -residual),
    );
  }
  return {
    source: 'opening',
    date,
    ref: 'Opening balances',
    narration: 'Opening balances carried forward',
    href: '/settings/opening-balances',
    lines,
  };
}

/** A manual journal already stored as balanced lines. */
export function manualEntry(input: {
  id: string;
  date: string;
  narration: string;
  lines: JournalLine[];
}): JournalEntry {
  return {
    source: 'manual',
    date: input.date,
    ref: 'Journal',
    narration: input.narration || 'Manual journal entry',
    href: null,
    lines: nonZero(input.lines),
  };
}
