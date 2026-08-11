/**
 * GST electronic-ledger snapshot — pure, isomorphic parser for the GST portal's
 * "Ledger Details" export (Cash / Credit / Liability balances by tax head).
 * Shared by the import action, the reconciliation UI and unit tests.
 *
 * The portal sheet is a small grid:
 *   Type of Ledger / Register | IGST | CGST | SGST | CESS
 * with one row per electronic ledger/register. This parser is tolerant of
 * column order and minor label variations so it survives portal tweaks.
 */

export type TaxHead = 'igst' | 'cgst' | 'sgst' | 'cess';
export const TAX_HEADS: TaxHead[] = ['igst', 'cgst', 'sgst', 'cess'];

export type LedgerKey =
  | 'cash'
  | 'liability'
  | 'credit'
  | 'credit_reversal'
  | 'rcm'
  | 'negative_liability';

interface LedgerDef {
  key: LedgerKey;
  label: string;
  /** Lower-cased substring used to recognise the row label. */
  match: string;
  /** Whether a positive balance is something you HAVE (asset) or OWE (liability). */
  nature: 'asset' | 'liability';
  hint: string;
}

/** Order matters: more specific matchers (e.g. "reversal") come before "credit ledger". */
export const LEDGERS: LedgerDef[] = [
  {
    key: 'cash',
    label: 'Electronic Cash Ledger',
    match: 'cash ledger',
    nature: 'asset',
    hint: 'Cash deposited with the govt, available to pay GST',
  },
  {
    key: 'credit_reversal',
    label: 'Electronic Credit Reversal & Re-claimed',
    match: 'reversal',
    nature: 'liability',
    hint: 'ITC reversed and available to re-claim',
  },
  {
    key: 'credit',
    label: 'Electronic Credit Ledger (ITC)',
    match: 'credit ledger',
    nature: 'asset',
    hint: 'Input tax credit available with the portal',
  },
  {
    key: 'liability',
    label: 'Electronic Liability Register',
    match: 'liability register',
    nature: 'liability',
    hint: 'Return-related GST liability outstanding',
  },
  {
    key: 'rcm',
    label: 'RCM Liability / ITC Statement',
    match: 'rcm',
    nature: 'liability',
    hint: 'Reverse-charge liability / ITC',
  },
  {
    key: 'negative_liability',
    label: 'Negative Liability Statement',
    match: 'negative liability',
    nature: 'asset',
    hint: 'Negative liability carried forward',
  },
];

export interface LedgerBalance {
  key: LedgerKey;
  label: string;
  nature: 'asset' | 'liability';
  hint: string;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  total: number;
}

export interface GstLedgerSnapshot {
  balances: LedgerBalance[];
  byHead: Record<TaxHead, number>;
  /** Convenience roll-ups for the headline + reconciliation. */
  cashTotal: number;
  creditTotal: number;
  liabilityTotal: number;
}

const HEAD_ALIASES: Record<TaxHead, string[]> = {
  igst: ['igst'],
  cgst: ['cgst'],
  sgst: ['sgst', 'utgst'],
  cess: ['cess'],
};

const num = (v: string | number | null | undefined): number => {
  if (v == null) return 0;
  const n = typeof v === 'number' ? v : Number.parseFloat(String(v).replace(/[₹,\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

const matchLedger = (label: string): LedgerDef | undefined => {
  const l = label.toLowerCase();
  return LEDGERS.find((d) => l.includes(d.match));
};

/**
 * Parse the portal grid into a typed snapshot. Throws if it doesn't look like a
 * GST ledger export (no IGST/CGST/SGST/CESS header found).
 */
export function parseGstLedger(grid: string[][]): GstLedgerSnapshot {
  // Find the header row: the one whose cells include the tax-head names.
  let headerRow = -1;
  const headCol: Partial<Record<TaxHead, number>> = {};
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const found: Partial<Record<TaxHead, number>> = {};
    row.forEach((cell, c) => {
      const t = (cell ?? '').trim().toLowerCase();
      for (const head of TAX_HEADS) {
        if (HEAD_ALIASES[head].some((a) => t === a)) found[head] = c;
      }
    });
    if (TAX_HEADS.every((h) => found[h] != null)) {
      headerRow = r;
      Object.assign(headCol, found);
      break;
    }
  }
  if (headerRow < 0) {
    throw new Error(
      'This does not look like a GST "Ledger Details" export — no IGST/CGST/SGST/CESS columns found.',
    );
  }

  const headIdx = headCol as Record<TaxHead, number>;
  const headCols = new Set(TAX_HEADS.map((h) => headIdx[h]));
  // The label column is the first column that isn't a tax-head column.
  const labelCol = (grid[headerRow] ?? []).findIndex((_, c) => !headCols.has(c));

  const balances: LedgerBalance[] = [];
  const seen = new Set<LedgerKey>();
  for (let r = headerRow + 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const label = (row[labelCol >= 0 ? labelCol : 0] ?? '').trim();
    if (!label) continue;
    const def = matchLedger(label);
    if (!def || seen.has(def.key)) continue;
    seen.add(def.key);
    const igst = num(row[headIdx.igst]);
    const cgst = num(row[headIdx.cgst]);
    const sgst = num(row[headIdx.sgst]);
    const cess = num(row[headIdx.cess]);
    balances.push({
      key: def.key,
      label: def.label,
      nature: def.nature,
      hint: def.hint,
      igst,
      cgst,
      sgst,
      cess,
      total: Math.round((igst + cgst + sgst + cess) * 100) / 100,
    });
  }

  if (balances.length === 0) {
    throw new Error('No recognised GST ledger rows were found in the file.');
  }

  const byHead: Record<TaxHead, number> = { igst: 0, cgst: 0, sgst: 0, cess: 0 };
  for (const b of balances)
    for (const h of TAX_HEADS) byHead[h] = Math.round((byHead[h] + b[h]) * 100) / 100;

  const totalOf = (key: LedgerKey) => balances.find((b) => b.key === key)?.total ?? 0;

  return {
    balances,
    byHead,
    cashTotal: totalOf('cash'),
    creditTotal: totalOf('credit'),
    liabilityTotal: totalOf('liability'),
  };
}
