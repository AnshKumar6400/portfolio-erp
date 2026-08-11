import { z } from 'zod';

// ---------------------------------------------------------------------------
// NIC IRP v1.1 — request and response Zod schemas
// Reference: https://einvoice1.gst.gov.in/doc/einvoiceapi
// ---------------------------------------------------------------------------

export const IrpGenerateRequestSchema = z.object({
  Version: z.string().default('1.1'),
  TranDtls: z.object({
    TaxSch: z.literal('GST'),
    SupTyp: z.enum(['B2B', 'B2C', 'EXPWP', 'EXPWOP', 'DEXP', 'SEZWP', 'SEZWOP']),
    RegRev: z.enum(['Y', 'N']).default('N'),
    EcmGstin: z.string().nullable().optional(),
  }),
  DocDtls: z.object({
    Typ: z.enum(['INV', 'CRN', 'DBN']),
    No: z.string().max(16),
    Dt: z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/, 'DD/MM/YYYY'),
  }),
  SellerDtls: z.object({
    Gstin: z.string().length(15),
    LglNm: z.string().max(100),
    TrdNm: z.string().max(100).optional(),
    Addr1: z.string().max(100),
    Addr2: z.string().max(100).optional(),
    Loc: z.string().max(50),
    Pin: z.number().int(),
    Stcd: z.string().length(2),
    Ph: z.string().optional(),
    Em: z.string().optional(),
  }),
  BuyerDtls: z.object({
    Gstin: z.string().min(15).max(15),
    LglNm: z.string().max(100),
    TrdNm: z.string().max(100).optional(),
    Pos: z.string().length(2),
    Addr1: z.string().max(100),
    Addr2: z.string().max(100).optional(),
    Loc: z.string().max(50),
    Pin: z.number().int(),
    Stcd: z.string().length(2),
    Ph: z.string().optional(),
    Em: z.string().optional(),
  }),
  ItemList: z.array(
    z.object({
      SlNo: z.string(),
      PrdDesc: z.string().max(300),
      IsServc: z.enum(['Y', 'N']),
      HsnCd: z.string().min(4).max(8),
      Qty: z.number().optional(),
      Unit: z.string().optional(),
      UnitPrice: z.number(),
      TotAmt: z.number(),
      Discount: z.number().optional(),
      AssAmt: z.number(),
      GstRt: z.number(),
      IgstAmt: z.number().default(0),
      CgstAmt: z.number().default(0),
      SgstAmt: z.number().default(0),
      CesRt: z.number().default(0),
      CesAmt: z.number().default(0),
      TotItemVal: z.number(),
    }),
  ),
  ValDtls: z.object({
    AssVal: z.number(),
    CgstVal: z.number().default(0),
    SgstVal: z.number().default(0),
    IgstVal: z.number().default(0),
    CesVal: z.number().default(0),
    Discount: z.number().default(0),
    OthChrg: z.number().default(0),
    RndOffAmt: z.number().default(0),
    TotInvVal: z.number(),
    TotInvValFc: z.number().optional(),
  }),
  PayDtls: z
    .object({
      Nm: z.string().optional(),
      AccDet: z.string().optional(),
      Mode: z.string().optional(),
      FinInsBr: z.string().optional(),
      PayTerm: z.string().optional(),
      CrDay: z.number().optional(),
      PaidAmt: z.number().optional(),
      PaymtDue: z.number().optional(),
    })
    .optional(),
});

export type IrpGenerateRequest = z.infer<typeof IrpGenerateRequestSchema>;

export const IrpSuccessResponseSchema = z.object({
  Status: z.literal(1),
  Data: z.object({
    AckNo: z.string(),
    AckDt: z.string(),
    Irn: z.string().length(64),
    SignedInvoice: z.string(),
    SignedQRCode: z.string(),
    Status: z.string().optional(),
    EwbNo: z.string().optional(),
    EwbDt: z.string().optional(),
    EwbValidTill: z.string().optional(),
  }),
  info: z.array(z.unknown()).optional(),
});

export const IrpErrorResponseSchema = z.object({
  Status: z.literal(0),
  ErrorDetails: z.array(
    z.object({
      ErrorCode: z.string(),
      ErrorMessage: z.string(),
    }),
  ),
  InfoDtls: z.array(z.unknown()).optional(),
});

export const IrpResponseSchema = z.discriminatedUnion('Status', [
  IrpSuccessResponseSchema,
  IrpErrorResponseSchema,
]);

export type IrpResponse = z.infer<typeof IrpResponseSchema>;
export type IrpSuccessResponse = z.infer<typeof IrpSuccessResponseSchema>;
export type IrpErrorResponse = z.infer<typeof IrpErrorResponseSchema>;

export const IrpAuthResponseSchema = z.object({
  Status: z.literal(1),
  Data: z.object({
    AuthToken: z.string(),
    TokenExpiry: z.string(),
    IsTokenProvided: z.boolean().optional(),
  }),
});

export type IrpAuthResponse = z.infer<typeof IrpAuthResponseSchema>;
