import { z } from 'zod';

/**
 * NIC IRP e-invoice schema (v1.1) — Zod schema for the JSON payload that gets
 * POSTed to einvoice1.gst.gov.in / clearirp.in to obtain an IRN.
 *
 * Field names follow NIC's published schema verbatim (PascalCase) so the same
 * object can be sent to the API without remapping.
 */

const stringWithLen = (min: number, max: number) => z.string().trim().min(min).max(max);

export const TranDtlsSchema = z.object({
  TaxSch: z.literal('GST'),
  SupTyp: z.enum(['B2B', 'B2C', 'SEZWP', 'SEZWOP', 'EXPWP', 'EXPWOP', 'DEXP']),
  RegRev: z.enum(['Y', 'N']).optional(),
  EcmGstin: z.string().length(15).optional(),
  IgstOnIntra: z.enum(['Y', 'N']).optional(),
});

export const DocDtlsSchema = z.object({
  Typ: z.enum(['INV', 'CRN', 'DBN']),
  No: stringWithLen(1, 16),
  Dt: z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/, 'date must be DD/MM/YYYY'),
});

export const SellerDtlsSchema = z.object({
  Gstin: z.string().length(15),
  LglNm: stringWithLen(3, 100),
  TrdNm: stringWithLen(3, 100).optional(),
  Addr1: stringWithLen(1, 100),
  Addr2: stringWithLen(1, 100).optional(),
  Loc: stringWithLen(1, 50),
  Pin: z.number().int().min(100000).max(999999),
  Stcd: z.string().length(2),
  Ph: z.string().min(6).max(12).optional(),
  Em: z.string().email().max(100).optional(),
});

export const BuyerDtlsSchema = SellerDtlsSchema.extend({
  Pos: z.string().length(2),
});

export const ItemSchema = z.object({
  SlNo: z.string().min(1).max(6),
  PrdDesc: stringWithLen(1, 300),
  IsServc: z.enum(['Y', 'N']),
  HsnCd: z.string().regex(/^\d{4,8}$/),
  Qty: z.number().nonnegative().optional(),
  Unit: z.string().min(3).max(8).optional(),
  UnitPrice: z.number().nonnegative(),
  TotAmt: z.number().nonnegative(),
  Discount: z.number().nonnegative().optional(),
  AssAmt: z.number().nonnegative(),
  GstRt: z.number().min(0).max(28),
  IgstAmt: z.number().nonnegative().optional(),
  CgstAmt: z.number().nonnegative().optional(),
  SgstAmt: z.number().nonnegative().optional(),
  CesRt: z.number().min(0).max(400).optional(),
  CesAmt: z.number().nonnegative().optional(),
  TotItemVal: z.number().nonnegative(),
});

export const ValDtlsSchema = z.object({
  AssVal: z.number().nonnegative(),
  CgstVal: z.number().nonnegative().optional(),
  SgstVal: z.number().nonnegative().optional(),
  IgstVal: z.number().nonnegative().optional(),
  CesVal: z.number().nonnegative().optional(),
  TotInvVal: z.number().nonnegative(),
  TotInvValFc: z.number().nonnegative().optional(),
  RndOffAmt: z.number().optional(),
});

export const ExpDtlsSchema = z
  .object({
    ShipBNo: z.string().max(16).optional(),
    ShipBDt: z
      .string()
      .regex(/^\d{2}\/\d{2}\/\d{4}$/)
      .optional(),
    Port: z.string().min(3).max(10).optional(),
    RefClm: z.enum(['Y', 'N']).optional(),
    ForCur: z.string().length(3).optional(),
    CntCode: z.string().length(2).optional(),
    ExpDuty: z.number().nonnegative().optional(),
  })
  .optional();

export const TransDtlsSchema = z
  .object({
    TransId: z.string().length(15).optional(),
    TransName: z.string().max(100).optional(),
    Distance: z.number().int().nonnegative().optional(),
    TransDocNo: z.string().max(15).optional(),
    TransDocDt: z
      .string()
      .regex(/^\d{2}\/\d{2}\/\d{4}$/)
      .optional(),
    VehNo: z.string().max(20).optional(),
    VehType: z.enum(['R', 'O']).optional(),
  })
  .optional();

export const IrpPayloadSchema = z.object({
  Version: z.literal('1.1'),
  TranDtls: TranDtlsSchema,
  DocDtls: DocDtlsSchema,
  SellerDtls: SellerDtlsSchema,
  BuyerDtls: BuyerDtlsSchema,
  ItemList: z.array(ItemSchema).min(1).max(1000),
  ValDtls: ValDtlsSchema,
  ExpDtls: ExpDtlsSchema,
  EwbDtls: TransDtlsSchema,
});

export type IrpPayload = z.infer<typeof IrpPayloadSchema>;
export type IrpItem = z.infer<typeof ItemSchema>;
export type IrpSeller = z.infer<typeof SellerDtlsSchema>;
export type IrpBuyer = z.infer<typeof BuyerDtlsSchema>;
