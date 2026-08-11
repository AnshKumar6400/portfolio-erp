/**
 * Place-of-Supply (POS) types per IGST Act §10-13.
 *
 * The POS determines whether a transaction is intra-state (CGST + SGST/UTGST)
 * or inter-state (IGST) or zero-rated (export / SEZ supply).
 */

/** Tax type derived from supplier and POS state codes. */
export type TaxType =
  | 'CGST_SGST'
  | 'CGST_UTGST'
  | 'IGST'
  | 'ZERO_RATED'
  | 'EXPORT_WITH_IGST'
  | 'NIL_RATED';

/** Export sub-type — drives which payload fields are required and refund route. */
export type ExportType =
  | 'WITH_LUT'
  | 'WITH_IGST'
  | 'SEZ_WITH_LUT'
  | 'SEZ_WITH_IGST'
  | 'DEEMED_EXPORT';

/** Input to placeOfSupply(). */
export interface PosInput {
  supplierGstin: string;
  customerGstin?: string | null;
  billToState: string;
  shipToState: string;
  isService: boolean;
  exportType?: ExportType | null;
  lutEnabled?: boolean;
}

/** Output from placeOfSupply(). */
export interface PosResult {
  pos: string;
  taxType: TaxType;
  reason: string;
}
