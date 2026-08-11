import { ACCOUNTS, ACCOUNT_CODES, getAccount } from '@/lib/chart-of-accounts';
import {
  type JournalEntry,
  billEntry,
  entryDebits,
  expenseEntry,
  fixedAssetEntries,
  invoiceEntry,
  isBalanced,
  manualEntry,
  openingEntry,
  paymentEntry,
  receiptEntry,
} from '@/lib/posting-rules';
import { describe, expect, it } from 'vitest';

describe('chart of accounts', () => {
  it('every posting-rule account code exists in the chart', () => {
    for (const code of Object.values(ACCOUNT_CODES)) {
      expect(getAccount(code), `account ${code} missing`).toBeDefined();
    }
  });

  it('codes are unique', () => {
    const codes = ACCOUNTS.map((a) => a.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe('posting rules — every entry balances', () => {
  it('sales invoice posts AR = revenue + output GST', () => {
    const e = invoiceEntry({
      id: 'i1',
      ref: 'INV-1',
      date: '2026-04-10',
      subtotal: 100_000,
      gst: 18_000,
    });
    expect(isBalanced(e)).toBe(true);
    expect(entryDebits(e)).toBe(118_000);
    const ar = e.lines.find((l) => l.account === ACCOUNT_CODES.AR);
    expect(ar?.debit).toBe(118_000);
  });

  it('customer receipt moves AR to cash', () => {
    const e = receiptEntry({
      id: 'r1',
      ref: 'RCPT-1',
      date: '2026-04-12',
      amount: 50_000,
      party: 'Acme',
    });
    expect(isBalanced(e)).toBe(true);
    expect(e.lines.find((l) => l.account === ACCOUNT_CODES.CASH)?.debit).toBe(50_000);
    expect(e.lines.find((l) => l.account === ACCOUNT_CODES.AR)?.credit).toBe(50_000);
  });

  it('vendor bill posts expense + ITC against payable', () => {
    const e = billEntry({
      id: 'b1',
      ref: 'BILL-1',
      date: '2026-04-15',
      subtotal: 20_000,
      gst: 3_600,
      party: 'Supplier',
    });
    expect(isBalanced(e)).toBe(true);
    expect(e.lines.find((l) => l.account === ACCOUNT_CODES.AP)?.credit).toBe(23_600);
  });

  it('vendor payment splits TDS off the bank credit', () => {
    const e = paymentEntry({
      id: 'p1',
      ref: 'PAY-1',
      date: '2026-04-20',
      gross: 23_600,
      tds: 472,
      party: 'Supplier',
    });
    expect(isBalanced(e)).toBe(true);
    expect(e.lines.find((l) => l.account === ACCOUNT_CODES.CASH)?.credit).toBe(23_128);
    expect(e.lines.find((l) => l.account === ACCOUNT_CODES.TDS_PAYABLE)?.credit).toBe(472);
  });

  it('ITC-eligible expense strips GST to the credit account', () => {
    const e = expenseEntry({
      id: 'e1',
      ref: 'EXP-1',
      date: '2026-04-22',
      amount: 1_180,
      gst: 180,
      itcEligible: true,
      pettyCash: true,
      party: 'Cab',
    });
    expect(isBalanced(e)).toBe(true);
    expect(e.lines.find((l) => l.account === ACCOUNT_CODES.EMPLOYEE_EXP)?.debit).toBe(1_000);
    expect(e.lines.find((l) => l.account === ACCOUNT_CODES.ITC)?.debit).toBe(180);
    expect(e.lines.find((l) => l.account === ACCOUNT_CODES.CASH)?.credit).toBe(1_180);
  });

  it('blocked-credit expense keeps GST in the expense', () => {
    const e = expenseEntry({
      id: 'e2',
      ref: 'EXP-2',
      date: '2026-04-23',
      amount: 1_180,
      gst: 180,
      itcEligible: false,
      pettyCash: false,
      party: 'Meal',
    });
    expect(isBalanced(e)).toBe(true);
    expect(e.lines.find((l) => l.account === ACCOUNT_CODES.EMPLOYEE_EXP)?.debit).toBe(1_180);
    expect(e.lines.find((l) => l.account === ACCOUNT_CODES.REIMB_PAYABLE)?.credit).toBe(1_180);
  });

  it('fixed-asset entries all balance and net to the right block', () => {
    const entries = fixedAssetEntries({
      date: '2026-04-01',
      grossBlock: 500_000,
      accumulatedDep: 120_000,
      fyDepreciation: 40_000,
    });
    expect(entries.length).toBe(3);
    for (const e of entries) expect(isBalanced(e)).toBe(true);
    const accum = entries
      .flatMap((e) => e.lines)
      .filter((l) => l.account === ACCOUNT_CODES.ACCUM_DEP);
    const accumCredit = accum.reduce((s, l) => s + l.credit, 0);
    expect(accumCredit).toBe(120_000);
  });

  it('opening balances plug any residual into opening equity', () => {
    const e = openingEntry('2026-04-01', [
      { account: ACCOUNT_CODES.CASH, debit: 200_000, credit: 0 },
      { account: ACCOUNT_CODES.AR, debit: 50_000, credit: 0 },
    ]);
    expect(e).not.toBeNull();
    if (e) {
      expect(isBalanced(e)).toBe(true);
      const eq = e.lines.find((l) => l.account === ACCOUNT_CODES.OPENING_EQUITY);
      expect(eq?.credit).toBe(250_000);
    }
  });

  it('a manual journal round-trips its lines', () => {
    const e = manualEntry({
      id: 'j1',
      date: '2026-05-01',
      narration: 'Accrue rent',
      lines: [
        { account: ACCOUNT_CODES.PURCHASES, debit: 30_000, credit: 0 },
        { account: ACCOUNT_CODES.OTHER_LIABILITY, debit: 0, credit: 30_000 },
      ],
    });
    expect(isBalanced(e)).toBe(true);
  });
});

describe('assembled trial balance ties', () => {
  it('total debits equal total credits across a mixed set of postings', () => {
    const entries: JournalEntry[] = [
      invoiceEntry({ id: 'i1', ref: 'INV-1', date: '2026-04-10', subtotal: 100_000, gst: 18_000 }),
      receiptEntry({ id: 'r1', ref: 'RCPT-1', date: '2026-04-12', amount: 60_000, party: 'Acme' }),
      billEntry({
        id: 'b1',
        ref: 'BILL-1',
        date: '2026-04-15',
        subtotal: 20_000,
        gst: 3_600,
        party: 'Supplier',
      }),
      paymentEntry({
        id: 'p1',
        ref: 'PAY-1',
        date: '2026-04-20',
        gross: 23_600,
        tds: 472,
        party: 'Supplier',
      }),
      expenseEntry({
        id: 'e1',
        ref: 'EXP-1',
        date: '2026-04-22',
        amount: 1_180,
        gst: 180,
        itcEligible: true,
        pettyCash: true,
        party: 'Cab',
      }),
      ...fixedAssetEntries({
        date: '2026-04-01',
        grossBlock: 500_000,
        accumulatedDep: 120_000,
        fyDepreciation: 40_000,
      }),
    ];

    const balances = new Map<string, number>();
    for (const e of entries) {
      expect(isBalanced(e)).toBe(true);
      for (const l of e.lines) {
        balances.set(l.account, (balances.get(l.account) ?? 0) + l.debit - l.credit);
      }
    }

    let totalDebit = 0;
    let totalCredit = 0;
    for (const net of balances.values()) {
      if (net >= 0) totalDebit += net;
      else totalCredit += -net;
    }
    expect(Math.round((totalDebit - totalCredit) * 100) / 100).toBe(0);
    expect(entryDebits(entries[0] as JournalEntry)).toBeGreaterThan(0);
  });
});
