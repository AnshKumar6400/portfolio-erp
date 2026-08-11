import type { LineTax, TaxComputeResult } from '../tax-calc/compute';
import { type Result, err, ok } from '../types/common';
import { type IrpPayload, IrpPayloadSchema } from './schema';

/**
 * Build a NIC IRP v1.1 payload from a tax computation result + party details.
 *
 * Inputs are paise (bigint); the IRP wants rupees (number with 2dp).
 */

export interface InvoiceDocDetails {
  /** Document type: INV (tax invoice) | CRN (credit note) | DBN (debit note). */
  type: 'INV' | 'CRN' | 'DBN';
  /** Invoice number e.g. RC/2026-27/0042. */
  number: string;
  /** Issue date as ISO YYYY-MM-DD. */
  dateIso: string;
}

export interface PartyDetails {
  gstin: string;
  legalName: string;
  tradeName?: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  pincode: number;
  stateCode: string;
  phone?: string;
  email?: string;
}

export interface IrpItemInput {
  serial: string;
  description: string;
  hsnCode: string;
  isService: boolean;
  quantity?: number;
  unit?: string;
  unitPriceInPaise: bigint;
  discountInPaise?: bigint;
  taxLine: LineTax;
}

export interface BuildPayloadInput {
  doc: InvoiceDocDetails;
  seller: PartyDetails;
  buyer: PartyDetails;
  items: IrpItemInput[];
  taxResult: TaxComputeResult;
  supplyType: 'B2B' | 'B2C' | 'SEZWP' | 'SEZWOP' | 'EXPWP' | 'EXPWOP' | 'DEXP';
  reverseCharge?: boolean;
  exportDetails?: {
    currency: string;
    countryCode: string;
    refundClaim?: boolean;
    portCode?: string;
    foreignTotal?: number;
  };
}

const paiseToRupees = (paise: bigint): number => Number(paise) / 100;
const fmt2 = (n: number): number => Math.round(n * 100) / 100;

const isoToDdMmYyyy = (iso: string): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  return `${m[3]}/${m[2]}/${m[1]}`;
};

export function buildIrnPayload(input: BuildPayloadInput): Result<IrpPayload, string> {
  const docDate = isoToDdMmYyyy(input.doc.dateIso);
  if (!docDate) return err(`doc.dateIso is not YYYY-MM-DD: ${input.doc.dateIso}`);

  if (input.items.length === 0) return err('items is empty');
  if (input.items.length > 1000) return err('items exceeds NIC IRP limit of 1000');

  const items = input.items.map((it, idx) => {
    const t = it.taxLine;
    const qty = it.quantity ?? 1;
    return {
      SlNo: it.serial || (idx + 1).toString(),
      PrdDesc: it.description,
      IsServc: (it.isService ? 'Y' : 'N') as 'Y' | 'N',
      HsnCd: it.hsnCode,
      Qty: qty,
      Unit: it.unit,
      UnitPrice: fmt2(paiseToRupees(it.unitPriceInPaise)),
      TotAmt: fmt2(paiseToRupees(it.unitPriceInPaise) * qty),
      Discount: it.discountInPaise ? fmt2(paiseToRupees(it.discountInPaise)) : undefined,
      AssAmt: fmt2(paiseToRupees(t.taxableInPaise)),
      GstRt: t.ratePercent,
      IgstAmt: t.igstInPaise > 0n ? fmt2(paiseToRupees(t.igstInPaise)) : undefined,
      CgstAmt: t.cgstInPaise > 0n ? fmt2(paiseToRupees(t.cgstInPaise)) : undefined,
      SgstAmt: t.sgstInPaise > 0n ? fmt2(paiseToRupees(t.sgstInPaise)) : undefined,
      CesAmt: t.cessInPaise > 0n ? fmt2(paiseToRupees(t.cessInPaise)) : undefined,
      TotItemVal: fmt2(paiseToRupees(t.totalInPaise)),
    };
  });

  const tr = input.taxResult;
  const valDtls = {
    AssVal: fmt2(paiseToRupees(tr.subtotalInPaise)),
    CgstVal: tr.cgstInPaise > 0n ? fmt2(paiseToRupees(tr.cgstInPaise)) : undefined,
    SgstVal: tr.sgstInPaise > 0n ? fmt2(paiseToRupees(tr.sgstInPaise)) : undefined,
    IgstVal: tr.igstInPaise > 0n ? fmt2(paiseToRupees(tr.igstInPaise)) : undefined,
    CesVal: tr.cessInPaise > 0n ? fmt2(paiseToRupees(tr.cessInPaise)) : undefined,
    TotInvVal: fmt2(paiseToRupees(tr.totalInPaise)),
    TotInvValFc: input.exportDetails?.foreignTotal,
  };

  const payload = {
    Version: '1.1' as const,
    TranDtls: {
      TaxSch: 'GST' as const,
      SupTyp: input.supplyType,
      RegRev: input.reverseCharge ? ('Y' as const) : ('N' as const),
    },
    DocDtls: {
      Typ: input.doc.type,
      No: input.doc.number,
      Dt: docDate,
    },
    SellerDtls: mapParty(input.seller),
    BuyerDtls: { ...mapParty(input.buyer), Pos: tr.pos.pos },
    ItemList: items,
    ValDtls: valDtls,
    ExpDtls: input.exportDetails
      ? {
          ForCur: input.exportDetails.currency,
          CntCode: input.exportDetails.countryCode,
          RefClm: input.exportDetails.refundClaim ? ('Y' as const) : ('N' as const),
          Port: input.exportDetails.portCode,
        }
      : undefined,
  };

  const parsed = IrpPayloadSchema.safeParse(payload);
  if (!parsed.success) return err(`payload schema mismatch: ${parsed.error.message}`);
  return ok(parsed.data);
}

function mapParty(p: PartyDetails) {
  return {
    Gstin: p.gstin,
    LglNm: p.legalName,
    TrdNm: p.tradeName,
    Addr1: p.addressLine1,
    Addr2: p.addressLine2,
    Loc: p.city,
    Pin: p.pincode,
    Stcd: p.stateCode,
    Ph: p.phone,
    Em: p.email,
  };
}
