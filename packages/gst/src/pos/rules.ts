import { validateGstin } from '../gstin/validate';
import { isUnionTerritory } from '../state/lookup';
import { type Result, err, ok } from '../types/common';
import type { PosInput, PosResult, TaxType } from './types';

/**
 * Determine place of supply and tax type per IGST Act §10-13.
 *
 * Logic outline:
 *   1. Validate supplier GSTIN -> derive supplier state code.
 *   2. If exportType is set: zero-rated route or IGST-paid route.
 *   3. POS for goods (default) = ship-to state. POS for services = bill-to
 *      state (with location-of-recipient fallback for unregistered).
 *   4. If supplier state == POS -> intra-state -> CGST+SGST (or CGST+UTGST
 *      when both are UTs).
 *   5. Else -> inter-state -> IGST.
 *
 * Returns Result; on invalid input returns ok=false with reason.
 */
export function placeOfSupply(input: PosInput): Result<PosResult, string> {
  const supplier = validateGstin(input.supplierGstin);
  if (!supplier.valid) {
    return err(`supplierGstin invalid: ${supplier.message}`);
  }
  const supplierState = supplier.parts.stateCode;

  if (input.exportType) {
    return ok(deriveExport(input, supplierState));
  }

  const posState = derivePos(input);
  if (!posState) {
    return err('cannot derive POS: shipToState (goods) or billToState (services) is required');
  }

  const taxType: TaxType =
    supplierState === posState
      ? isUnionTerritory(supplierState) && isUnionTerritory(posState)
        ? 'CGST_UTGST'
        : 'CGST_SGST'
      : 'IGST';

  const reason =
    supplierState === posState
      ? `intra-state: supplier state ${supplierState} == POS ${posState}`
      : `inter-state: supplier state ${supplierState} != POS ${posState}`;

  return ok({ pos: posState, taxType, reason });
}

function derivePos(input: PosInput): string | null {
  if (input.isService) {
    return input.billToState || input.shipToState || null;
  }
  return input.shipToState || input.billToState || null;
}

function deriveExport(input: PosInput, supplierState: string): PosResult {
  switch (input.exportType) {
    case 'WITH_LUT':
      if (!input.lutEnabled) {
        return {
          pos: '96',
          taxType: 'EXPORT_WITH_IGST',
          reason: 'export marked WITH_LUT but lutEnabled=false; falling back to IGST-paid route',
        };
      }
      return {
        pos: '96',
        taxType: 'ZERO_RATED',
        reason: 'export under LUT — zero-rated, no IGST charged',
      };
    case 'WITH_IGST':
      return {
        pos: '96',
        taxType: 'EXPORT_WITH_IGST',
        reason: 'export with IGST paid — claim refund via RFD-01',
      };
    case 'SEZ_WITH_LUT':
      return {
        pos: input.shipToState || supplierState,
        taxType: 'ZERO_RATED',
        reason: 'SEZ supply under LUT — zero-rated',
      };
    case 'SEZ_WITH_IGST':
      return {
        pos: input.shipToState || supplierState,
        taxType: 'EXPORT_WITH_IGST',
        reason: 'SEZ supply with IGST paid',
      };
    case 'DEEMED_EXPORT':
      return {
        pos: input.shipToState || supplierState,
        taxType: 'IGST',
        reason: 'deemed export per Notification 48/2017 — IGST charged, refund route',
      };
    default:
      return {
        pos: input.shipToState || supplierState,
        taxType: 'IGST',
        reason: 'unrecognized exportType — defaulting to IGST',
      };
  }
}
