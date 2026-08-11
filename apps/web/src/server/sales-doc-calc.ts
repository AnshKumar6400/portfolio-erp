/**
 * Pure GST calculation helpers for sales documents.
 *
 * NO database imports. NO server-only. NO auth.
 * Safe to import in both Server Actions and Vitest unit tests.
 *
 * All monetary inputs/outputs are rupees (number, 2 dp precision).
 * Internal arithmetic avoids floating-point drift by working in paise
 * (integer ×100) and rounding only at the final step.
 *
 * Place-of-supply kind mapping:
 *   intra_state      → CGST + SGST, each = gstRate / 2
 *   inter_state      → IGST = gstRate
 *   export_with_lut  → zero-rated; no GST output
 *   export_with_igst → IGST = gstRate (paid, not LUT-exempt)
 *   sez              → zero-rated; no GST output
 */

import type { PosKind } from '@/server/schemas/sales-doc';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface LineGstInput {
  /** Taxable value = qty × unitRate, in rupees */
  taxableValue: number;
  /** GST rate as a percentage, e.g. 18 */
  gstRate: number;
  /** Place-of-supply kind */
  posKind: PosKind;
}

export interface LineGstResult {
  taxableValue: number;
  /** Rate applied to each of CGST and SGST (half of gstRate for intra-state, 0 otherwise) */
  cgstRate: number;
  sgstRate: number;
  /** Full IGST rate (gstRate for inter-state/export_with_igst, 0 otherwise) */
  igstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
}

export interface DocLine {
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
}

export interface DocTotals {
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

// ---------------------------------------------------------------------------
// Internal: half-up rounding to 2 decimal places (nearest paise)
// ---------------------------------------------------------------------------
function roundToPaise(rupees: number): number {
  return Math.round((rupees + Number.EPSILON) * 100) / 100;
}

// ---------------------------------------------------------------------------
// computeLineGst
//
// Returns exact per-line CGST/SGST/IGST amounts and the line total.
// The CGST+SGST split avoids double-rounding: compute total GST first,
// then assign half to CGST (floor), remainder to SGST.
// ---------------------------------------------------------------------------
export function computeLineGst(input: LineGstInput): LineGstResult {
  const { taxableValue, gstRate, posKind } = input;

  // Zero-rated: export under LUT or supply to SEZ
  if (posKind === 'export_with_lut' || posKind === 'sez') {
    return {
      taxableValue,
      cgstRate: 0,
      sgstRate: 0,
      igstRate: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      lineTotal: roundToPaise(taxableValue),
    };
  }

  // Inter-state or export paying IGST
  if (posKind === 'inter_state' || posKind === 'export_with_igst') {
    const igstAmount = roundToPaise((taxableValue * gstRate) / 100);
    return {
      taxableValue,
      cgstRate: 0,
      sgstRate: 0,
      igstRate: gstRate,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount,
      lineTotal: roundToPaise(taxableValue + igstAmount),
    };
  }

  // intra_state — CGST + SGST split at half the total rate
  const halfRate = gstRate / 2;
  // Compute full GST in integer paise first (avoids floating-point issues with × 100),
  // then split: CGST gets the floor half, SGST gets the remainder (absorbs odd paisa).
  const totalGst = roundToPaise((taxableValue * gstRate) / 100);
  const totalGstPaise = Math.round(totalGst * 100);
  const cgstPaise = Math.floor(totalGstPaise / 2);
  const sgstPaise = totalGstPaise - cgstPaise;
  const cgstAmountRounded = cgstPaise / 100;
  const sgstAmount = sgstPaise / 100;

  return {
    taxableValue,
    cgstRate: halfRate,
    sgstRate: halfRate,
    igstRate: 0,
    cgstAmount: cgstAmountRounded,
    sgstAmount,
    igstAmount: 0,
    lineTotal: roundToPaise(taxableValue + cgstAmountRounded + sgstAmount),
  };
}

// ---------------------------------------------------------------------------
// computeDocTotals
//
// Sums pre-computed line results into document-level totals.
// Each field is re-rounded after summation to absorb any accumulated paise
// drift across many lines.
// ---------------------------------------------------------------------------
export function computeDocTotals(lines: DocLine[], _posKind: PosKind): DocTotals {
  let subtotal = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  let total = 0;

  for (const line of lines) {
    subtotal += line.taxableValue;
    cgst += line.cgstAmount;
    sgst += line.sgstAmount;
    igst += line.igstAmount;
    total += line.lineTotal;
  }

  return {
    subtotal: roundToPaise(subtotal),
    cgst: roundToPaise(cgst),
    sgst: roundToPaise(sgst),
    igst: roundToPaise(igst),
    total: roundToPaise(total),
  };
}
