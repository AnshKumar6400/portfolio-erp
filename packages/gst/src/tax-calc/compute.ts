import { placeOfSupply } from '../pos/rules';
import type { ExportType, PosResult, TaxType } from '../pos/types';
import { type Money, type Result, asMoney, err, ok } from '../types/common';
import { add, divRoundBankers, mulRate, zero } from '../utils/money';
import { roundToPaise } from './rounding';

/**
 * Tax computation engine.
 *
 * Inputs are paise as bigint (Money). Outputs are paise as bigint.
 * Splits between CGST and SGST/UTGST are equal halves with banker's rounding;
 * any rounding remainder lands on the SGST side to keep totals exact.
 */

export interface LineItemInput {
  /** External ID — flows through to taxBreakup. */
  id: string;
  /** Display description, used for audit. */
  description?: string;
  /** HSN or SAC code. Validated by caller. */
  hsnSac: string;
  /** Quantity. Defaults to 1n. */
  quantity?: bigint;
  /** Unit price in paise as bigint. */
  unitPriceInPaise: bigint;
  /** Discount on this line as paise (subtracted before tax). 0 if absent. */
  discountInPaise?: bigint;
  /** GST rate in percent, e.g. 18. */
  gstRatePercent: number;
  /** Compensation cess rate in percent. 0 if absent. */
  cessRatePercent?: number;
}

export interface TaxComputeInput {
  lineItems: LineItemInput[];
  supplierGstin: string;
  customerGstin?: string | null;
  /** State code where invoice is billed. */
  billToState: string;
  /** State code where goods/services are shipped/consumed. */
  shipToState: string;
  /** True if all lines are services (default false). */
  isService?: boolean;
  /** Export type — triggers ZERO_RATED / IGST refund routing. */
  exportType?: ExportType | null;
  /** True if a valid LUT is on file for the FY. */
  lutEnabled?: boolean;
}

export interface LineTax {
  id: string;
  taxableInPaise: bigint;
  cgstInPaise: bigint;
  sgstInPaise: bigint;
  igstInPaise: bigint;
  cessInPaise: bigint;
  totalInPaise: bigint;
  ratePercent: number;
}

export interface TaxComputeResult {
  pos: PosResult;
  taxType: TaxType;
  subtotalInPaise: bigint;
  cgstInPaise: bigint;
  sgstInPaise: bigint;
  igstInPaise: bigint;
  cessInPaise: bigint;
  totalInPaise: bigint;
  taxBreakup: LineTax[];
}

export function computeTax(input: TaxComputeInput): Result<TaxComputeResult, string> {
  if (!Array.isArray(input.lineItems) || input.lineItems.length === 0) {
    return err('lineItems is empty');
  }

  const posResult = placeOfSupply({
    supplierGstin: input.supplierGstin,
    customerGstin: input.customerGstin ?? null,
    billToState: input.billToState,
    shipToState: input.shipToState,
    isService: input.isService ?? false,
    exportType: input.exportType ?? null,
    lutEnabled: input.lutEnabled ?? false,
  });
  if (!posResult.ok) return err(posResult.error);
  const pos = posResult.value;

  const breakup: LineTax[] = [];
  let subtotal: Money = zero();
  let cgstTotal: Money = zero();
  let sgstTotal: Money = zero();
  let igstTotal: Money = zero();
  let cessTotal: Money = zero();

  for (const li of input.lineItems) {
    const qty = li.quantity ?? 1n;
    if (qty < 0n) return err(`negative quantity on line ${li.id}`);
    const gross = asMoney(li.unitPriceInPaise * qty);
    const discount = asMoney(li.discountInPaise ?? 0n);
    if (discount > gross) {
      return err(`discount exceeds gross on line ${li.id}`);
    }
    const taxable = asMoney(gross - discount);

    const cessAmt =
      li.cessRatePercent && li.cessRatePercent > 0 ? mulRate(taxable, li.cessRatePercent) : zero();

    let cgst: Money = zero();
    let sgst: Money = zero();
    let igst: Money = zero();

    if (pos.taxType === 'ZERO_RATED' || pos.taxType === 'NIL_RATED') {
      // No GST charged
    } else if (pos.taxType === 'IGST' || pos.taxType === 'EXPORT_WITH_IGST') {
      igst = mulRate(taxable, li.gstRatePercent);
    } else {
      // CGST_SGST or CGST_UTGST: half each, with rounding remainder to SGST
      const totalGst = mulRate(taxable, li.gstRatePercent);
      const half = divRoundBankers(totalGst, 2n);
      cgst = asMoney(half);
      sgst = asMoney((totalGst as unknown as bigint) - half);
    }

    const lineTotal = asMoney(
      (taxable as unknown as bigint) +
        (cgst as unknown as bigint) +
        (sgst as unknown as bigint) +
        (igst as unknown as bigint) +
        (cessAmt as unknown as bigint),
    );

    breakup.push({
      id: li.id,
      taxableInPaise: taxable as unknown as bigint,
      cgstInPaise: cgst as unknown as bigint,
      sgstInPaise: sgst as unknown as bigint,
      igstInPaise: igst as unknown as bigint,
      cessInPaise: cessAmt as unknown as bigint,
      totalInPaise: lineTotal as unknown as bigint,
      ratePercent: li.gstRatePercent,
    });

    subtotal = add(subtotal, taxable);
    cgstTotal = add(cgstTotal, cgst);
    sgstTotal = add(sgstTotal, sgst);
    igstTotal = add(igstTotal, igst);
    cessTotal = add(cessTotal, cessAmt);
  }

  const total = roundToPaise(
    asMoney(
      (subtotal as unknown as bigint) +
        (cgstTotal as unknown as bigint) +
        (sgstTotal as unknown as bigint) +
        (igstTotal as unknown as bigint) +
        (cessTotal as unknown as bigint),
    ),
  );

  return ok({
    pos,
    taxType: pos.taxType,
    subtotalInPaise: subtotal as unknown as bigint,
    cgstInPaise: cgstTotal as unknown as bigint,
    sgstInPaise: sgstTotal as unknown as bigint,
    igstInPaise: igstTotal as unknown as bigint,
    cessInPaise: cessTotal as unknown as bigint,
    totalInPaise: total as unknown as bigint,
    taxBreakup: breakup,
  });
}
