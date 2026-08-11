/**
 * Expense categories with India GST input-tax-credit (ITC) eligibility baked in.
 *
 * Pure + isomorphic (no DB, no server-only) so the submit form and the server
 * actions/queries share one source of truth. Eligibility encodes **Section 17(5)
 * of the CGST Act** (blocked credits) plus common conditional cases. This is
 * advisory — the firm's CA confirms before a claim — and ITC is only ever counted
 * when there is a proper tax invoice (GSTIN) AND the category isn't blocked.
 */

export type ItcStatus = 'eligible' | 'blocked' | 'conditional' | 'none';

export interface ExpenseCategory {
  key: string;
  label: string;
  itc: ItcStatus;
  /** Short note shown in the UI explaining the ITC treatment. */
  note?: string;
}

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { key: 'travel', label: 'Business travel (air/rail/cab)', itc: 'eligible' },
  { key: 'conveyance', label: 'Local conveyance', itc: 'eligible' },
  {
    key: 'hotel',
    label: 'Hotel / lodging',
    itc: 'conditional',
    note: 'ITC only if room tariff > ₹7,500/day (18% GST); ≤ ₹7,500 is 5% with no ITC.',
  },
  {
    key: 'meals',
    label: 'Food & beverages',
    itc: 'blocked',
    note: 'Blocked under Section 17(5) — no ITC unless you supply food/catering.',
  },
  { key: 'office_supplies', label: 'Office supplies & stationery', itc: 'eligible' },
  { key: 'telecom', label: 'Telephone / internet', itc: 'eligible' },
  { key: 'courier', label: 'Courier / postage', itc: 'eligible' },
  { key: 'software', label: 'Software / subscriptions', itc: 'eligible' },
  { key: 'professional_fees', label: 'Professional / consulting fees', itc: 'eligible' },
  { key: 'business_insurance', label: 'Business / asset insurance', itc: 'eligible' },
  { key: 'repairs', label: 'Repairs & maintenance', itc: 'eligible' },
  { key: 'marketing', label: 'Marketing & advertising', itc: 'eligible' },
  {
    key: 'fuel',
    label: 'Fuel — own/personal vehicle',
    itc: 'blocked',
    note: 'Motor-vehicle running for ≤13-seat vehicles is blocked under Section 17(5).',
  },
  {
    key: 'electricity',
    label: 'Electricity',
    itc: 'none',
    note: 'Electricity is GST-exempt — there is no GST to claim.',
  },
  {
    key: 'employee_welfare',
    label: 'Employee welfare / gifts',
    itc: 'blocked',
    note: 'Gifts & perquisites to employees are blocked under Section 17(5).',
  },
  { key: 'other', label: 'Other', itc: 'none' },
];

const BY_KEY = new Map(EXPENSE_CATEGORIES.map((c) => [c.key, c]));

export function getCategory(key: string | null | undefined): ExpenseCategory | undefined {
  return key ? BY_KEY.get(key) : undefined;
}

export const EXPENSE_KINDS = ['reimbursement', 'petty_cash'] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];

export const PAYMENT_METHODS = ['cash', 'upi', 'card', 'bank_transfer', 'personal'] as const;
export type ExpensePaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Workflow statuses (stored in app_expense.status). */
export const EXPENSE_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
  'reimbursed',
] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

/** Section 40A(3): a single cash expense above this is disallowed as a deduction. */
export const CASH_EXPENSE_LIMIT = 10_000;

/**
 * Whether the GST on an expense is actually claimable as input credit:
 * needs a proper tax invoice + GSTIN, and a non-blocked / non-exempt category.
 */
export function isItcClaimable(input: {
  category: string | null | undefined;
  isTaxInvoice: boolean;
  gstin: string | null | undefined;
  gstAmount: number;
}): boolean {
  const cat = getCategory(input.category);
  if (!cat || cat.itc === 'blocked' || cat.itc === 'none') return false;
  return input.isTaxInvoice && !!input.gstin && input.gstAmount > 0;
}
