/**
 * Unit tests for document-sequence helpers and allocator.
 *
 * Pure-function tests run with no DB dependency.
 * Integration-style tests mock the Drizzle transaction via vi.mock so the
 * allocator logic (INSERT vs UPDATE, seq increment, error wrapping) is fully
 * exercised without a real Postgres connection.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mock "server-only" so the import guard does not throw in test environment
// ---------------------------------------------------------------------------
vi.mock('server-only', () => ({}));

// ---------------------------------------------------------------------------
// Fake DB state shared across mock calls (simulates FOR UPDATE row locking)
// ---------------------------------------------------------------------------

interface FakeRow {
  next_seq: number;
  prefix: string;
  padding: number;
}

/** In-memory store keyed by "orgId|docType|fy". */
const fakeDb = new Map<string, FakeRow>();

/** Set to true to simulate a Postgres lock_timeout (error 55P03). */
let simulateLockTimeout = false;

/**
 * Minimal async mutex — ensures concurrent fakeTx calls are serialised,
 * mirroring the behaviour of SELECT FOR UPDATE in Postgres.
 */
class FakeMutex {
  private queue: Array<() => void> = [];
  private locked = false;

  async acquire(): Promise<void> {
    if (!this.locked) {
      this.locked = true;
      return;
    }
    await new Promise<void>((resolve) => this.queue.push(resolve));
  }

  release(): void {
    const next = this.queue.shift();
    if (next) {
      next();
    } else {
      this.locked = false;
    }
  }
}

const mutex = new FakeMutex();

/**
 * Fake Drizzle transaction that mirrors the real SELECT-FOR-UPDATE /
 * INSERT / UPDATE pattern in allocateDocumentNumber.
 *
 * It serialises concurrent calls through FakeMutex just as Postgres
 * serialises them through its row-level lock.
 */
async function fakeTx(
  callback: (tx: {
    execute: (q: unknown) => Promise<{ rows: FakeRow[] }>;
  }) => Promise<unknown>,
): Promise<unknown> {
  await mutex.acquire();
  try {
    const tx = {
      execute: vi.fn(async (query: unknown): Promise<{ rows: FakeRow[] }> => {
        // Drizzle's `sql` template returns an `SQL` instance whose payload is
        // an array of string chunks interleaved with `Param` objects. We
        // reconstruct the SQL text *and* harvest the embedded parameter values
        // by walking that structure — `String(query)` only returns
        // "[object Object]" because `SQL` does not implement `toString`.
        const queryObj =
          (query as { queryChunks?: unknown[] }).queryChunks !== undefined
            ? (query as { queryChunks: unknown[] })
            : null;

        let sqlText = '';
        const params: unknown[] = [];

        if (queryObj) {
          for (const chunk of queryObj.queryChunks) {
            // StringChunk objects: `{ value: ["..."] }`.
            const stringChunkValue =
              chunk &&
              typeof chunk === 'object' &&
              Array.isArray((chunk as { value?: unknown }).value)
                ? (chunk as { value: unknown[] }).value
                : null;

            if (stringChunkValue) {
              sqlText += stringChunkValue.join('');
              continue;
            }

            // Bound params are interleaved as plain primitives (string, number,
            // boolean, etc.) — Drizzle does not wrap them in a Param class.
            // Anything that is not a recognised StringChunk is therefore a value.
            params.push(chunk);
            sqlText += '?'; // placeholder for matcher visibility
          }
        } else {
          sqlText = String(query);
        }

        // SET LOCAL lock_timeout — always a no-op in tests.
        if (sqlText.includes('lock_timeout')) return { rows: [] };

        // Simulate Postgres 55P03 lock_not_available on SELECT FOR UPDATE.
        if (simulateLockTimeout && sqlText.includes('FOR UPDATE')) {
          throw Object.assign(new Error('canceling statement due to lock timeout'), {
            code: '55P03',
          });
        }

        // SELECT FOR UPDATE — params order matches the WHERE clause:
        //   [orgId, docType, fy, clientId, periodMonth]
        if (sqlText.includes('FOR UPDATE')) {
          const [pOrgId, pDocType, pFy, pClientId, pMonth] = params as [
            string | undefined,
            string | undefined,
            string | undefined,
            string | undefined,
            number | undefined,
          ];
          if (!pOrgId || !pDocType || !pFy) return { rows: [] };
          const key = `${pOrgId}|${pDocType}|${pFy}|${pClientId}|${pMonth}`;
          const row = fakeDb.get(key);
          return { rows: row ? [{ ...row }] : [] };
        }

        // INSERT — params order matches the VALUES list:
        //   [orgId, docType, fy, clientId, periodMonth, prefix, padding]
        // (next_seq=2 is hard-coded in the SQL, not parameterised.)
        if (sqlText.includes('INSERT INTO app_document_sequence')) {
          const [pOrgId, pDocType, pFy, pClientId, pMonth, pPrefix, pPadding] = params as [
            string | undefined,
            string | undefined,
            string | undefined,
            string | undefined,
            number | undefined,
            string | undefined,
            number | undefined,
          ];
          if (pOrgId && pDocType && pFy && pPrefix && pPadding !== undefined) {
            const key = `${pOrgId}|${pDocType}|${pFy}|${pClientId}|${pMonth}`;
            fakeDb.set(key, {
              prefix: pPrefix,
              next_seq: 2,
              padding: Number(pPadding),
            });
          }
          return { rows: [] };
        }

        // UPDATE — params order matches the WHERE clause:
        //   [orgId, docType, fy, clientId, periodMonth]
        if (sqlText.includes('UPDATE app_document_sequence')) {
          const [pOrgId, pDocType, pFy, pClientId, pMonth] = params as [
            string | undefined,
            string | undefined,
            string | undefined,
            string | undefined,
            number | undefined,
          ];
          if (pOrgId && pDocType && pFy) {
            const key = `${pOrgId}|${pDocType}|${pFy}|${pClientId}|${pMonth}`;
            const row = fakeDb.get(key);
            if (row) fakeDb.set(key, { ...row, next_seq: row.next_seq + 1 });
          }
          return { rows: [] };
        }

        return { rows: [] };
      }),
    };

    return await callback(tx);
  } finally {
    mutex.release();
  }
}

// ---------------------------------------------------------------------------
// Mock @/db so the allocator picks up our fake transaction
// ---------------------------------------------------------------------------
vi.mock('@/db', () => ({
  db: {
    transaction: vi.fn((cb: Parameters<typeof fakeTx>[0]) => fakeTx(cb)),
  },
}));

// ---------------------------------------------------------------------------
// Imports — after mocks are registered
// ---------------------------------------------------------------------------
import {
  DocumentSequenceError,
  type SalesDocType,
  allocateDocumentNumber,
  currentFy,
  deriveClientInitials,
  formatClientScopedNumber,
  formatDocNumber,
  fyShort,
  monthAbbr,
} from '@/server/document-sequence';
import { allocateArgsSchema } from '@/server/schemas/document-sequence';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function orgId(n: number): string {
  return `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
}

// ===========================================================================
// 1. Pure function — currentFy
// ===========================================================================

describe('currentFy — Indian fiscal year computation', () => {
  it('1 Apr 2026 → opens FY 2026-27', () => {
    expect(currentFy(new Date(2026, 3, 1))).toBe('2026-27');
  });

  it('31 Mar 2026 → still FY 2025-26', () => {
    expect(currentFy(new Date(2026, 2, 31))).toBe('2025-26');
  });

  it('1 Apr 2027 → opens FY 2027-28', () => {
    expect(currentFy(new Date(2027, 3, 1))).toBe('2027-28');
  });

  it('1 Jan 2027 (mid-year) → FY 2026-27', () => {
    expect(currentFy(new Date(2027, 0, 1))).toBe('2026-27');
  });

  it('31 Mar 2025 → FY 2024-25', () => {
    expect(currentFy(new Date(2025, 2, 31))).toBe('2024-25');
  });

  it('1 Apr 2025 → opens FY 2025-26', () => {
    expect(currentFy(new Date(2025, 3, 1))).toBe('2025-26');
  });
});

// ===========================================================================
// 2. Pure function — formatDocNumber
// ===========================================================================

describe('formatDocNumber — document number formatting', () => {
  it('seq=1, padding=4 → 0001', () => {
    expect(formatDocNumber('RC', '2026-27', 1, 4)).toBe('RC/2026-27/0001');
  });

  it('seq=42, padding=4 → 0042', () => {
    expect(formatDocNumber('PI', '2026-27', 42, 4)).toBe('PI/2026-27/0042');
  });

  it('seq=9999, padding=4 → 9999 (no truncation)', () => {
    expect(formatDocNumber('QT', '2026-27', 9999, 4)).toBe('QT/2026-27/9999');
  });

  it('seq=10000, padding=4 → naturally overflows to 5 digits', () => {
    expect(formatDocNumber('RC', '2026-27', 10000, 4)).toBe('RC/2026-27/10000');
  });

  it('seq=1, padding=6 → 000001', () => {
    expect(formatDocNumber('EX', '2026-27', 1, 6)).toBe('EX/2026-27/000001');
  });

  it('3-char prefix RCT formats correctly', () => {
    expect(formatDocNumber('RCT', '2026-27', 1, 4)).toBe('RCT/2026-27/0001');
  });

  it('cross-FY: fy segment changes correctly', () => {
    expect(formatDocNumber('RC', '2027-28', 1, 4)).toBe('RC/2027-28/0001');
  });
});

// ===========================================================================
// 2b. Pure functions — client-scoped numbering helpers
// ===========================================================================

describe('fyShort — 2-digit fiscal-year start', () => {
  it('Apr 2026 → "26"', () => expect(fyShort(new Date(2026, 3, 1))).toBe('26'));
  it('Feb 2027 (same FY) → "26"', () => expect(fyShort(new Date(2027, 1, 10))).toBe('26'));
  it('Mar 2026 → "25"', () => expect(fyShort(new Date(2026, 2, 31))).toBe('25'));
});

describe('monthAbbr — 3-letter month', () => {
  it('June → "Jun"', () => expect(monthAbbr(new Date(2026, 5, 15))).toBe('Jun'));
  it('January → "Jan"', () => expect(monthAbbr(new Date(2026, 0, 1))).toBe('Jan'));
  it('December → "Dec"', () => expect(monthAbbr(new Date(2026, 11, 31))).toBe('Dec'));
});

describe('deriveClientInitials — 2 uppercase letters', () => {
  it('two words → first letters', () => expect(deriveClientInitials('Unique Builders')).toBe('UB'));
  it('single word → first two letters', () => expect(deriveClientInitials('Acme')).toBe('AC'));
  it('strips non-letters', () => expect(deriveClientInitials('3M India')).toBe('MI'));
  it('three words → first two', () =>
    expect(deriveClientInitials('Tata Consultancy Services')).toBe('TC'));
  it('empty → "XX"', () => expect(deriveClientInitials('')).toBe('XX'));
  it('single letter → padded with X', () => expect(deriveClientInitials('A')).toBe('AX'));
  it('always exactly 2 chars', () => {
    for (const n of ['', 'A', 'Acme', 'Unique Builders', '3M', 'X Y Z corp']) {
      expect(deriveClientInitials(n)).toHaveLength(2);
    }
  });
});

describe('formatClientScopedNumber — full format + 16-char limit', () => {
  it('produces RC/UB/26/Jun/001', () => {
    expect(formatClientScopedNumber('RC', 'UB', '26', 'Jun', 1, 3)).toBe('RC/UB/26/Jun/001');
  });
  it('stays within the CGST 16-char limit for all sales prefixes', () => {
    for (const prefix of ['QT', 'PI', 'RC', 'CN', 'DN']) {
      const n = formatClientScopedNumber(prefix, 'UB', '26', 'Sep', 999, 3);
      expect(n.length).toBeLessThanOrEqual(16);
    }
  });
});

// ===========================================================================
// 3. Zod schema — allocateArgsSchema
// ===========================================================================

describe('allocateArgsSchema — input validation', () => {
  it("accepts valid args without 'on'", () => {
    const r = allocateArgsSchema.safeParse({
      orgId: orgId(1),
      docType: 'tax_invoice',
    });
    expect(r.success).toBe(true);
  });

  it("accepts valid args with a Date 'on'", () => {
    const r = allocateArgsSchema.safeParse({
      orgId: orgId(1),
      docType: 'quotation',
      on: new Date(2026, 3, 1),
    });
    expect(r.success).toBe(true);
  });

  it('rejects non-UUID orgId', () => {
    const r = allocateArgsSchema.safeParse({
      orgId: 'not-a-uuid',
      docType: 'tax_invoice',
    });
    expect(r.success).toBe(false);
  });

  it('rejects unknown docType', () => {
    const r = allocateArgsSchema.safeParse({
      orgId: orgId(1),
      docType: 'mystery_type',
    });
    expect(r.success).toBe(false);
  });
});

// ===========================================================================
// 4. Integration — allocateDocumentNumber with mocked DB
// ===========================================================================

describe('allocateDocumentNumber — mocked DB integration', () => {
  beforeEach(() => {
    fakeDb.clear();
    simulateLockTimeout = false;
  });

  it('allocates seq=1 when no row exists (INSERT path)', async () => {
    const result = await allocateDocumentNumber({
      orgId: orgId(1),
      docType: 'tax_invoice',
      on: new Date(2026, 3, 1),
    });

    expect(result.seq).toBe(1);
    expect(result.prefix).toBe('RC');
    expect(result.fy).toBe('2026-27');
    expect(result.padding).toBe(3); // client-scoped types use 3-digit sequences
    // No clientName passed → initials default to "XX". Apr 2026 → FY2 "26", month "Apr".
    expect(result.docNumber).toBe('RC/XX/26/Apr/001');
  });

  it('client-scoped number uses client initials + month', async () => {
    const result = await allocateDocumentNumber({
      orgId: orgId(1),
      docType: 'tax_invoice',
      on: new Date(2026, 5, 15), // 15 Jun 2026
      clientName: 'Unique Builders',
    });
    expect(result.docNumber).toBe('RC/UB/26/Jun/001');
    expect(result.docNumber.length).toBeLessThanOrEqual(16);
  });

  it('allocates seq=2 on second call (UPDATE path)', async () => {
    const args = {
      orgId: orgId(2),
      docType: 'quotation' as SalesDocType,
      on: new Date(2026, 3, 1),
    };
    const first = await allocateDocumentNumber(args);
    const second = await allocateDocumentNumber(args);

    expect(first.seq).toBe(1);
    expect(second.seq).toBe(2);
    expect(first.docNumber).toBe('QT/XX/26/Apr/001');
    expect(second.docNumber).toBe('QT/XX/26/Apr/002');
  });

  it('sequences are independent per docType within the same org', async () => {
    const id = orgId(3);
    const date = new Date(2026, 3, 15);

    const inv = await allocateDocumentNumber({ orgId: id, docType: 'tax_invoice', on: date });
    const quot = await allocateDocumentNumber({ orgId: id, docType: 'quotation', on: date });
    const inv2 = await allocateDocumentNumber({ orgId: id, docType: 'tax_invoice', on: date });

    expect(inv.seq).toBe(1);
    expect(quot.seq).toBe(1);
    expect(inv2.seq).toBe(2);
  });

  it('all 9 SalesDocType values map to the correct prefix', async () => {
    const id = orgId(4);
    const date = new Date(2026, 3, 1);

    const cases: Array<[SalesDocType, string]> = [
      ['quotation', 'QT'],
      ['proforma', 'PI'],
      ['tax_invoice', 'RC'],
      ['credit_note', 'CN'],
      ['debit_note', 'DN'],
      ['purchase_order', 'PO'],
      ['delivery_challan', 'DC'],
      ['receipt', 'RCT'],
      ['export_invoice', 'EX'],
    ];

    for (const [docType, expectedPrefix] of cases) {
      const result = await allocateDocumentNumber({ orgId: id, docType, on: date });
      expect(result.prefix).toBe(expectedPrefix);
    }
  });

  it('FY boundary: Mar 31 and Apr 1 produce separate seq=1 each', async () => {
    const id = orgId(5);

    const mar = await allocateDocumentNumber({
      orgId: id,
      docType: 'tax_invoice',
      on: new Date(2026, 2, 31), // 31 Mar 2026 → FY 2025-26
    });
    const apr = await allocateDocumentNumber({
      orgId: id,
      docType: 'tax_invoice',
      on: new Date(2026, 3, 1), // 1 Apr 2026 → FY 2026-27
    });

    expect(mar.fy).toBe('2025-26');
    expect(mar.seq).toBe(1);
    expect(apr.fy).toBe('2026-27');
    expect(apr.seq).toBe(1); // fresh sequence — new FY
  });

  it('throws DocumentSequenceError on lock timeout', async () => {
    simulateLockTimeout = true;

    await expect(
      allocateDocumentNumber({
        orgId: orgId(6),
        docType: 'tax_invoice',
        on: new Date(2026, 3, 1),
      }),
    ).rejects.toThrow(DocumentSequenceError);
  });

  it('DocumentSequenceError carries orgId, docType, and fy', async () => {
    simulateLockTimeout = true;
    const id = orgId(7);
    let caught: DocumentSequenceError | undefined;

    try {
      await allocateDocumentNumber({
        orgId: id,
        docType: 'proforma',
        on: new Date(2026, 3, 1),
      });
    } catch (e) {
      caught = e as DocumentSequenceError;
    }

    expect(caught).toBeInstanceOf(DocumentSequenceError);
    expect(caught?.orgId).toBe(id);
    expect(caught?.docType).toBe('proforma');
    expect(caught?.fy).toBe('2026-27');
  });

  it('DocumentSequenceError is a subclass of Error', async () => {
    simulateLockTimeout = true;

    await expect(
      allocateDocumentNumber({
        orgId: orgId(8),
        docType: 'receipt',
        on: new Date(2026, 3, 1),
      }),
    ).rejects.toBeInstanceOf(Error);
  });
});

// ===========================================================================
// 5. Concurrency simulation — 10 parallel allocations → unique sequential numbers
// ===========================================================================

describe('allocateDocumentNumber — concurrency (10 parallel requests)', () => {
  beforeEach(() => {
    fakeDb.clear();
    simulateLockTimeout = false;
  });

  it('10 concurrent allocations produce exactly seqs [1..10] with no duplicates', async () => {
    const id = orgId(9);
    const date = new Date(2026, 3, 1);

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        allocateDocumentNumber({ orgId: id, docType: 'tax_invoice', on: date }),
      ),
    );

    const seqs = results.map((r) => r.seq).sort((a, b) => a - b);
    expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    const docNumbers = results.map((r) => r.docNumber);
    expect(new Set(docNumbers).size).toBe(10);
  });

  it('concurrent allocations across two docTypes remain fully independent', async () => {
    const id = orgId(10);
    const date = new Date(2026, 3, 1);

    const [invResults, quotResults] = await Promise.all([
      Promise.all(
        Array.from({ length: 5 }, () =>
          allocateDocumentNumber({ orgId: id, docType: 'tax_invoice', on: date }),
        ),
      ),
      Promise.all(
        Array.from({ length: 5 }, () =>
          allocateDocumentNumber({ orgId: id, docType: 'quotation', on: date }),
        ),
      ),
    ]);

    const invSeqs = invResults.map((r) => r.seq).sort((a, b) => a - b);
    const quotSeqs = quotResults.map((r) => r.seq).sort((a, b) => a - b);

    expect(invSeqs).toEqual([1, 2, 3, 4, 5]);
    expect(quotSeqs).toEqual([1, 2, 3, 4, 5]);
  });
});
