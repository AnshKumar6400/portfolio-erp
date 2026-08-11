/**
 * Chart of accounts — pure, isomorphic. A compact double-entry chart for an
 * Indian SMB, shared by the posting-rules engine, the posted general-ledger
 * query and the manual journal form. No DB or server imports.
 *
 * Each account has a stable numeric code, an accounting `type` (which fixes its
 * normal balance side) and a statement `group` used to lay out the balance
 * sheet / P&L. Account codes are the contract the posting rules post against.
 */

export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';
export type NormalSide = 'debit' | 'credit';

export interface Account {
  code: string;
  name: string;
  type: AccountType;
  /** Statement grouping (balance-sheet / P&L line). */
  group: string;
  /** The side on which a positive balance normally sits. */
  normalSide: NormalSide;
  /** A contra account sits within its `type` but carries the opposite side. */
  contra?: boolean;
}

/** Stable account-code constants the posting rules reference. */
export const ACCOUNT_CODES = {
  CASH: '1000',
  AR: '1100',
  INVENTORY: '1200',
  ITC: '1300',
  FIXED_ASSETS: '1500',
  ACCUM_DEP: '1510',
  AP: '2000',
  GST_OUTPUT: '2100',
  TDS_PAYABLE: '2200',
  REIMB_PAYABLE: '2300',
  OTHER_LIABILITY: '2400',
  EQUITY: '3000',
  OPENING_EQUITY: '3100',
  REVENUE: '4000',
  OTHER_INCOME: '4100',
  COGS: '5000',
  PURCHASES: '5100',
  EMPLOYEE_EXP: '5200',
  DEPRECIATION: '5300',
} as const;

export type AccountCode = (typeof ACCOUNT_CODES)[keyof typeof ACCOUNT_CODES];

export const ACCOUNTS: Account[] = [
  // ── Assets (normal: debit) ──────────────────────────────────────────────────
  {
    code: '1000',
    name: 'Cash & Bank',
    type: 'asset',
    group: 'Current assets',
    normalSide: 'debit',
  },
  {
    code: '1100',
    name: 'Accounts Receivable',
    type: 'asset',
    group: 'Current assets',
    normalSide: 'debit',
  },
  { code: '1200', name: 'Inventory', type: 'asset', group: 'Current assets', normalSide: 'debit' },
  {
    code: '1300',
    name: 'Input GST Credit (ITC)',
    type: 'asset',
    group: 'Current assets',
    normalSide: 'debit',
  },
  {
    code: '1500',
    name: 'Fixed Assets (at cost)',
    type: 'asset',
    group: 'Non-current assets',
    normalSide: 'debit',
  },
  {
    code: '1510',
    name: 'Accumulated Depreciation',
    type: 'asset',
    group: 'Non-current assets',
    normalSide: 'credit',
    contra: true,
  },
  // ── Liabilities (normal: credit) ────────────────────────────────────────────
  {
    code: '2000',
    name: 'Accounts Payable',
    type: 'liability',
    group: 'Current liabilities',
    normalSide: 'credit',
  },
  {
    code: '2100',
    name: 'Output GST Payable',
    type: 'liability',
    group: 'Current liabilities',
    normalSide: 'credit',
  },
  {
    code: '2200',
    name: 'TDS Payable',
    type: 'liability',
    group: 'Current liabilities',
    normalSide: 'credit',
  },
  {
    code: '2300',
    name: 'Reimbursements Payable',
    type: 'liability',
    group: 'Current liabilities',
    normalSide: 'credit',
  },
  {
    code: '2400',
    name: 'Other Liabilities',
    type: 'liability',
    group: 'Current liabilities',
    normalSide: 'credit',
  },
  // ── Equity (normal: credit) ─────────────────────────────────────────────────
  {
    code: '3000',
    name: 'Owner’s Equity & Capital',
    type: 'equity',
    group: 'Equity',
    normalSide: 'credit',
  },
  {
    code: '3100',
    name: 'Opening Balance Equity',
    type: 'equity',
    group: 'Equity',
    normalSide: 'credit',
  },
  // ── Income (normal: credit) ─────────────────────────────────────────────────
  { code: '4000', name: 'Sales Revenue', type: 'income', group: 'Revenue', normalSide: 'credit' },
  { code: '4100', name: 'Other Income', type: 'income', group: 'Revenue', normalSide: 'credit' },
  // ── Expenses (normal: debit) ────────────────────────────────────────────────
  {
    code: '5000',
    name: 'Cost of Goods Sold',
    type: 'expense',
    group: 'Cost of sales',
    normalSide: 'debit',
  },
  {
    code: '5100',
    name: 'Purchases & Operating Expenses',
    type: 'expense',
    group: 'Operating expenses',
    normalSide: 'debit',
  },
  {
    code: '5200',
    name: 'Employee & Reimbursable Expenses',
    type: 'expense',
    group: 'Operating expenses',
    normalSide: 'debit',
  },
  {
    code: '5300',
    name: 'Depreciation',
    type: 'expense',
    group: 'Operating expenses',
    normalSide: 'debit',
  },
];

const BY_CODE = new Map(ACCOUNTS.map((a) => [a.code, a]));

export const getAccount = (code: string): Account | undefined => BY_CODE.get(code);

export const accountName = (code: string): string => BY_CODE.get(code)?.name ?? code;

/** Display + statement order. Assets → Liabilities → Equity → Income → Expenses. */
export const ACCOUNT_TYPE_ORDER: AccountType[] = [
  'asset',
  'liability',
  'equity',
  'income',
  'expense',
];

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  asset: 'Assets',
  liability: 'Liabilities',
  equity: 'Equity',
  income: 'Income',
  expense: 'Expenses',
};

/** True when a positive movement on the account's normal side is a debit. */
export const isDebitNormal = (code: string): boolean => BY_CODE.get(code)?.normalSide === 'debit';
