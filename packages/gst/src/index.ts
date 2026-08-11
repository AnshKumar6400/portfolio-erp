/**
 * @rapidcircuitry/gst
 *
 * Indian GST utilities. Pure library; only runtime dependency is `zod`.
 *
 * Subpaths (also exported via package.json `exports` map):
 *   - ./gstin             - GSTIN validate / parse / checksum / mock
 *   - ./state             - state-code table + lookups
 *   - ./pos               - place-of-supply rules per IGST Act
 *   - ./hsn-sac           - curated HSN/SAC catalog + validate + lookup
 *   - ./tax-calc          - CGST/SGST/IGST/cess computation, paise-precise
 *   - ./invoice-numbering - FY-aware sequence generator and parser
 *   - ./e-invoice         - NIC IRP v1.1 payload builder, QR parser, cancel
 *   - ./e-way             - e-way bill payload + validity-day calc
 *   - ./tds               - TDS sections + computeTds with s.206AA / s.197
 *   - ./msme              - 45-day clock + s.43B(h) disallowance
 *   - ./amount-in-words   - Indian Crore/Lakh notation
 *   - ./types             - branded primitives (Money, Gstin, StateCode...)
 *   - ./utils             - Money math (bigint paise, banker's rounding)
 */

export * from './types/index';
export * from './utils/index';
export * from './state/index';
export * from './gstin/index';
export * from './hsn-sac/index';
export * from './pos/index';
export * from './tax-calc/index';
export * from './invoice-numbering/index';
export * from './e-invoice/index';
export * from './e-way/index';
export * from './tds/index';
export * from './msme/index';
export * from './amount-in-words/index';
