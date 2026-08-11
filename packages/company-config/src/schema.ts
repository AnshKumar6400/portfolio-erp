import { z } from 'zod';

/**
 * Zod schema for a single document series entry.
 */
const DocumentSeriesEntrySchema = z.object({
  prefix: z.string().min(1),
  current: z.string(),
  nextSeq: z.number().int().nonnegative(),
  padding: z.number().int().positive(),
});

/**
 * Zod schema for a business unit entry.
 */
const BusinessUnitSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['service', 'manufacturing']),
  revenueRecognition: z.enum(['milestone', 'on_dispatch', 'milestone_or_time']),
  primarySac: z.string().optional(),
  primaryHsn: z.string().optional(),
});

/**
 * Zod schema for a GST return entry.
 */
const GstReturnSchema = z.object({
  return: z.string(),
  frequency: z.string(),
  due: z.string(),
  appliesIf: z.string().optional(),
});

/**
 * Zod schema for a TDS return entry.
 */
const TdsReturnSchema = z.object({
  return: z.string(),
  scope: z.string(),
  frequency: z.string(),
});

/**
 * Complete Zod schema that mirrors /config/company.json exactly.
 * Comment-prefixed (`_*`) keys are treated as optional documentation strings.
 * Unknown keys are stripped on load (permissive) — use StrictCompanyConfigSchema for writes.
 */
export const CompanyConfigSchema = z.object({
  $schema: z.string().optional(),
  _comment: z.string().optional(),
  extractedFrom: z.array(z.string()).optional(),
  extractedOn: z.string().optional(),

  legalEntity: z.object({
    name: z.string().min(1),
    tradeName: z.string().min(1),
    type: z.string().min(1),
    cin: z.string().min(1),
    incorporationState: z.string().min(1),
    incorporationYear: z.number().int().positive(),
    pan: z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'PAN must match AAAAA9999A pattern'),
    _panSource: z.string().optional(),
  }),

  registeredAddress: z.object({
    line1: z.string().min(1),
    line2: z.string(),
    city: z.string().min(1),
    state: z.string().min(1),
    stateCode: z.string().regex(/^\d{2}$/, 'State code must be two digits'),
    country: z.string().min(1),
    pincode: z.string().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
  }),

  gst: z.object({
    gstin: z
      .string()
      .regex(
        /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
        'GSTIN must be 15 chars: 2-digit state + PAN + entity + Z + check',
      ),
    registrationState: z.string().min(1),
    stateCode: z.string().regex(/^\d{2}$/),
    registrationType: z.string().min(1),
    compositionScheme: z.boolean(),
    lutRequired: z.boolean(),
    _lutNote: z.string().optional(),
    lutArn: z.string().nullable(),
    lutValidFrom: z.string().nullable(),
    lutValidTo: z.string().nullable(),
    eInvoiceApplicable: z.boolean().nullable(),
    _eInvoiceNote: z.string().optional(),
    irpProvider: z.string().min(1),
    _irpProviderOptions: z.string().optional(),
    ewayBillEnabled: z.boolean(),
    tdsApplicable: z.boolean(),
  }),

  contact: z.object({
    phone: z.string().min(1),
    primaryEmail: z.string().email(),
    ceoEmail: z.string().email(),
    website: z.string().url(),
  }),

  banking: z.object({
    primary: z.object({
      accountName: z.string().min(1),
      bankName: z.string().min(1),
      accountNumber: z.string().min(1),
      ifsc: z
        .string()
        .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC must be 11 chars: 4 alpha + 0 + 6 alphanumeric'),
      accountType: z.enum(['Current', 'Savings', 'OD', 'CC']),
      branch: z.string(),
      swift: z.string().nullable(),
    }),
    _note: z.string().optional(),
  }),

  branding: z.object({
    logoFile: z.string().min(1),
    logoFileFallback: z.string().min(1),
    wordmarkText: z.string().min(1),
    subtitleText: z.string().min(1),
    primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'primaryColor must be a 6-digit hex color'),
    _primaryColorNote: z.string().optional(),
    secondaryColor: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, 'secondaryColor must be a 6-digit hex color'),
    fontFamily: z.string().min(1),
    _fontNote: z.string().optional(),
  }),

  fiscalPolicy: z.object({
    fyStart: z.string().regex(/^\d{2}-\d{2}$/, 'fyStart must be MM-DD'),
    fyEnd: z.string().regex(/^\d{2}-\d{2}$/, 'fyEnd must be MM-DD'),
    currentFy: z.string().regex(/^\d{4}-\d{2}$/, 'currentFy must be YYYY-YY e.g. 2026-27'),
    currency: z.string().length(3),
    currencySymbol: z.string().min(1),
    amountInWords: z.enum(['indian', 'international']),
    decimalPlaces: z.number().int().nonnegative(),
    exportCurrencies: z.array(z.string().length(3)),
    fxRateSource: z.string().min(1),
    _fxRateSourceNote: z.string().optional(),
  }),

  documentSeries: z.object({
    _format: z.string().optional(),
    _resetPolicy: z.string().optional(),
    taxInvoice: DocumentSeriesEntrySchema,
    proformaInvoice: DocumentSeriesEntrySchema,
    quotation: DocumentSeriesEntrySchema,
    purchaseOrder: DocumentSeriesEntrySchema,
    deliveryChallan: DocumentSeriesEntrySchema,
    creditNote: DocumentSeriesEntrySchema,
    debitNote: DocumentSeriesEntrySchema,
    receipt: DocumentSeriesEntrySchema,
    exportInvoice: DocumentSeriesEntrySchema,
  }),

  defaults: z.object({
    sacCode: z.string().min(1),
    _sacCodeNote: z.string().optional(),
    hsnCodes: z.object({
      pcbBareBoard: z.string().min(1),
      pcbAssembly: z.string().min(1),
      electronicComponents: z.string().min(1),
      itServices: z.string().min(1),
      manufacturingSupport: z.string().min(1),
    }),
    gstRates: z.object({
      services: z.number().nonnegative(),
      goods: z.number().nonnegative(),
      exportZeroRated: z.number().nonnegative(),
    }),
    paymentTermsDays: z.number().int().nonnegative(),
    proformaValidityDays: z.number().int().positive(),
    quotationValidityDays: z.number().int().positive(),
  }),

  businessUnits: z.array(BusinessUnitSchema).min(1),

  compliance: z.object({
    booksRetentionYears: z.number().int().positive(),
    _booksRetentionNote: z.string().optional(),
    tdsRates: z.object({
      '194C_individual_huf': z.number().nonnegative(),
      '194C_others': z.number().nonnegative(),
      '194J_professional': z.number().nonnegative(),
      '194J_technical_services': z.number().nonnegative(),
      '194Q_purchase_of_goods': z.number().nonnegative(),
      _194QNote: z.string().optional(),
    }),
    ewayBill: z.object({
      interStateThreshold: z.number().int().positive(),
      _intraStateNote: z.string().optional(),
    }),
    gstReturns: z.array(GstReturnSchema).min(1),
    tdsReturns: z.array(TdsReturnSchema).min(1),
  }),

  operationalDefaults: z.object({
    footerText: z.string().min(1),
    computerGeneratedNotice: z.boolean(),
    showBankDetailsOnInvoice: z.boolean(),
    showQrCodeForUpi: z.boolean(),
    qrType: z.enum(['upi_payment', 'irn_qr']),
    _qrTypeNote: z.string().optional(),
  }),
});

/**
 * Parse in strict mode — used when submitting/writing config (no unknown keys allowed).
 */
export const StrictCompanyConfigSchema = CompanyConfigSchema.strict();
