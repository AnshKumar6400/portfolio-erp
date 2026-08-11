/**
 * TDS section catalog (Income Tax Act, 2025) — FY 2026-27 rates.
 *
 * Rates and thresholds verified against Finance Act notifications as of
 * 2026-05-09. Verify before each filing — rates can change in mid-year
 * Finance Bills.
 *
 * Universal rule: when PAN is unavailable, deduct at higher of (section rate,
 * 20%) per s.206AA.
 */

export type DeducteeKind = 'INDIVIDUAL_HUF' | 'OTHER' | 'NRI';

export interface TdsSection {
  /** Section code, e.g. '194C'. */
  section: string;
  /** Human description. */
  description: string;
  /** Threshold in rupees (single-payment) above which TDS applies. */
  singlePaymentThreshold: number;
  /** Aggregate annual threshold in rupees. */
  annualThreshold: number;
  /** Per-deductee rates as percent (e.g. 1 = 1%). */
  rates: Partial<Record<DeducteeKind, number>>;
  /** Notes on applicability. */
  notes: string;
}

export const TDS_SECTIONS: readonly TdsSection[] = [
  {
    section: '194C',
    description: 'Payment to contractors / sub-contractors (works contract)',
    singlePaymentThreshold: 30000,
    annualThreshold: 100000,
    rates: { INDIVIDUAL_HUF: 1, OTHER: 2 },
    notes: 'Includes fabrication, advertising, manufacturing per buyer specs.',
  },
  {
    section: '194J',
    description: 'Professional / technical services / royalty',
    singlePaymentThreshold: 50000,
    annualThreshold: 50000,
    rates: { INDIVIDUAL_HUF: 10, OTHER: 10 },
    notes:
      'Technical services rate is 2% (call-centre exception). Pure professional fees stay at 10%.',
  },
  {
    section: '194Q',
    description: 'Purchase of goods (buyer-side TDS)',
    singlePaymentThreshold: 0,
    annualThreshold: 5000000,
    rates: { INDIVIDUAL_HUF: 0.1, OTHER: 0.1 },
    notes: 'Triggers when buyer turnover > Rs 10 cr AND seller-aggregate > Rs 50 lakh in FY.',
  },
  {
    section: '194I',
    description: 'Rent of land / building / machinery',
    singlePaymentThreshold: 240000,
    annualThreshold: 240000,
    rates: { INDIVIDUAL_HUF: 10, OTHER: 10 },
    notes: 'Rent of plant & machinery is 2%; land/building stays 10%.',
  },
  {
    section: '194H',
    description: 'Commission or brokerage',
    singlePaymentThreshold: 15000,
    annualThreshold: 15000,
    rates: { INDIVIDUAL_HUF: 5, OTHER: 5 },
    notes: 'Excludes insurance commission (covered under 194D).',
  },
  {
    section: '194O',
    description: 'E-commerce operator — payment to e-commerce participant',
    singlePaymentThreshold: 0,
    annualThreshold: 500000,
    rates: { INDIVIDUAL_HUF: 1, OTHER: 1 },
    notes: 'Annual threshold applies only to individual/HUF participants.',
  },
] as const;

export const TDS_SECTIONS_BY_CODE: ReadonlyMap<string, TdsSection> = new Map(
  TDS_SECTIONS.map((s) => [s.section, s]),
);
