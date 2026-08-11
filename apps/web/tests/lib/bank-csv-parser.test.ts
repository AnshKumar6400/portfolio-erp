import { parseKotakCsv } from '@/lib/bank-csv-parser';
import { describe, expect, it } from 'vitest';

const HEADER = 'Date,Description,Debit,Credit,Balance';

describe('parseKotakCsv', () => {
  it('parses a valid 3-row Kotak CSV', () => {
    const csv = [
      HEADER,
      '01-04-2026,Opening txn,0,1000.00,1000.00',
      '02-04-2026,UPI OUT,500.00,0,500.00',
      '03/04/2026,NEFT IN,0,250.00,750.00',
    ].join('\n');

    const r = parseKotakCsv(csv);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [l0, l1, l2] = r.lines;
    expect(r.lines).toHaveLength(3);
    expect(l0?.creditAmount).toBe(1000);
    expect(l1?.debitAmount).toBe(500);
    expect(l2?.creditAmount).toBe(250);
    expect(l2?.balance).toBe(750);
    expect(r.closingBalance).toBe(750);
    expect(l0?.position).toBe(1);
    expect(l2?.position).toBe(3);
  });

  it('parses Indian comma-formatted amounts', () => {
    const csv = [HEADER, `01-04-2026,Big credit,,"1,23,456.78","1,23,456.78"`].join('\n');

    const r = parseKotakCsv(csv);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [l0] = r.lines;
    expect(l0?.creditAmount).toBeCloseTo(123456.78, 2);
    expect(l0?.balance).toBeCloseTo(123456.78, 2);
  });

  it('returns error when no data rows present (header only)', () => {
    const r = parseKotakCsv(HEADER);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/no data/i);
  });

  it('returns error when CSV is empty', () => {
    const r = parseKotakCsv('');
    expect(r.ok).toBe(false);
  });

  it('returns error on invalid date', () => {
    const csv = [HEADER, 'not-a-date,Bad row,0,100,100'].join('\n');
    const r = parseKotakCsv(csv);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/invalid date/i);
    expect(r.error).toContain('not-a-date');
  });

  it('first line credit sets creditAmount and zero debit', () => {
    const csv = [HEADER, '01-04-2026,Initial deposit,,5000.00,5000.00'].join('\n');
    const r = parseKotakCsv(csv);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [l0] = r.lines;
    expect(l0?.creditAmount).toBe(5000);
    expect(l0?.debitAmount).toBe(0);
  });

  it('supports DD/MM/YYYY date format', () => {
    const csv = [HEADER, '15/04/2026,Slash dated,0,100,100'].join('\n');
    const r = parseKotakCsv(csv);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [l0] = r.lines;
    expect(l0?.txnDate.getUTCFullYear()).toBe(2026);
    expect(l0?.txnDate.getUTCMonth()).toBe(3);
    expect(l0?.txnDate.getUTCDate()).toBe(15);
  });

  it('skips empty rows between data', () => {
    const csv = [HEADER, '01-04-2026,A,0,100,100', '', '02-04-2026,B,0,50,150'].join('\n');
    const r = parseKotakCsv(csv);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lines).toHaveLength(2);
  });
});

/**
 * The real Kotak "Account Statement" CSV export: a metadata preamble, a 9-column
 * header, a single Amount column qualified by a Dr/Cr flag, a Value Date column,
 * newest-first rows, and a trailing Closing Balance + disclaimer block. All values
 * below are synthetic — no real account data.
 */
describe('parseKotakCsv — Kotak Account Statement (9-column) format', () => {
  const STATEMENT = [
    '"","","Account Statement"',
    '"YOUR COMPANY PRIVATE LIMITED"',
    '".","","","","Account No.","0000000000"',
    '".","","","","Period","From 01/04/2026 To 03/04/2026"',
    '"","","","","IFSC","KKBK0000000"',
    '',
    '"Sl. No.","Transaction Date","Value Date","Description","Chq /Ref No.","Amount","Dr / Cr","Balance","Dr / Cr"',
    '"1","03-04-2026 10:00:00","03-04-2026","UPI/PAYEE/xxx/note","UPI-1","1,500.00","DR","1,50,000.00","CR"',
    '"2","02-04-2026 09:00:00","02-04-2026","NEFT IN SOME PAYER","NEFT-1","1,50,000.00","CR","1,51,500.00","CR"',
    '"3","01-04-2026 08:00:00","01-04-2026","CHRG: SOME FEE","","500.00","DR","1,500.00","CR"',
    '"Closing Balance","as on 03/04/2026 INR 1,50,000.00"',
    '"Important Note:"',
    '"The transaction date refers to when transactions were posted."',
  ].join('\n');

  it('parses the 9-column layout, skipping the metadata + trailing blocks', () => {
    const r = parseKotakCsv(STATEMENT);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lines).toHaveLength(3);
  });

  it('derives debit/credit from the single Amount column + Dr/Cr flag', () => {
    const r = parseKotakCsv(STATEMENT);
    if (!r.ok) throw new Error(r.error);
    const [l0, l1, l2] = r.lines;
    expect(l0?.debitAmount).toBeCloseTo(1500, 2);
    expect(l0?.creditAmount).toBe(0);
    expect(l1?.creditAmount).toBeCloseTo(150000, 2);
    expect(l1?.debitAmount).toBe(0);
    expect(l2?.debitAmount).toBeCloseTo(500, 2);
    expect(l0?.balance).toBeCloseTo(150000, 2);
  });

  it('uses the Value Date column for txnDate', () => {
    const r = parseKotakCsv(STATEMENT);
    if (!r.ok) throw new Error(r.error);
    const [l0] = r.lines;
    expect(l0?.txnDate.getUTCFullYear()).toBe(2026);
    expect(l0?.txnDate.getUTCMonth()).toBe(3); // April (0-based)
    expect(l0?.txnDate.getUTCDate()).toBe(3);
  });

  it('computes opening/closing correctly despite newest-first ordering', () => {
    const r = parseKotakCsv(STATEMENT);
    if (!r.ok) throw new Error(r.error);
    // Chronological: opening 2000 → -500 → +150000 → -1500 = closing 150000.
    expect(r.openingBalance).toBeCloseTo(2000, 2);
    expect(r.closingBalance).toBeCloseTo(150000, 2);
  });

  it('preserves source row order and positions', () => {
    const r = parseKotakCsv(STATEMENT);
    if (!r.ok) throw new Error(r.error);
    expect(r.lines.map((l) => l.position)).toEqual([1, 2, 3]);
    expect(r.lines[0]?.description).toContain('UPI/PAYEE');
  });

  it('captures the Chq/Ref No. column (null when empty)', () => {
    const r = parseKotakCsv(STATEMENT);
    if (!r.ok) throw new Error(r.error);
    expect(r.lines[0]?.reference).toBe('UPI-1');
    expect(r.lines[1]?.reference).toBe('NEFT-1');
    expect(r.lines[2]?.reference).toBeNull(); // the CHRG row has an empty Chq/Ref No.
  });

  it('treats a DR balance flag as a negative (overdrawn) balance', () => {
    const csv = [
      '"Sl. No.","Value Date","Description","Amount","Dr / Cr","Balance","Dr / Cr"',
      '"1","01-04-2026","Overdraft draw","5,000.00","DR","1,000.00","DR"',
    ].join('\n');
    const r = parseKotakCsv(csv);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lines[0]?.balance).toBeCloseTo(-1000, 2);
  });
});
