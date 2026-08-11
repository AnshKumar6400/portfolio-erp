import { loadFromObject } from './loader.js';
import type { CompanyConfig, PartialCompanyConfig } from './types.js';

/**
 * Minimal valid base fixture used as the default for `defineCompany()`.
 * All values are synthetic — never replace with real production credentials.
 */
const BASE_FIXTURE: CompanyConfig = {
  legalEntity: {
    name: 'Test Entity Private Limited',
    tradeName: 'TEST CO',
    type: 'Private Limited Company',
    cin: 'U00000TG2021PTC000000',
    incorporationState: 'Telangana',
    incorporationYear: 2021,
    pan: 'AAAAA0000A',
  },
  registeredAddress: {
    line1: '1-1-1, Test Colony',
    line2: '',
    city: 'Hyderabad',
    state: 'Telangana',
    stateCode: '36',
    country: 'India',
    pincode: '500001',
  },
  gst: {
    gstin: '36AAAAA0000A1Z5',
    registrationState: 'Telangana',
    stateCode: '36',
    registrationType: 'Regular',
    compositionScheme: false,
    lutRequired: false,
    lutArn: null,
    lutValidFrom: null,
    lutValidTo: null,
    eInvoiceApplicable: null,
    irpProvider: 'NIC',
    ewayBillEnabled: false,
    tdsApplicable: false,
  },
  contact: {
    phone: '+91-9000000000',
    primaryEmail: 'test@example.com',
    ceoEmail: 'ceo@example.com',
    website: 'https://example.com',
  },
  banking: {
    primary: {
      accountName: 'Test Entity Private Limited',
      bankName: 'Test Bank',
      accountNumber: '0000000000',
      ifsc: 'TEST0000000',
      accountType: 'Current',
      branch: '',
      swift: null,
    },
  },
  branding: {
    logoFile: '/tmp/logo.png',
    logoFileFallback: '/tmp/logo-fallback.png',
    wordmarkText: 'TEST CO',
    subtitleText: 'Test Entity Private Limited',
    primaryColor: '#000000',
    secondaryColor: '#FFFFFF',
    fontFamily: 'Inter, system-ui, sans-serif',
  },
  fiscalPolicy: {
    fyStart: '04-01',
    fyEnd: '03-31',
    currentFy: '2026-27',
    currency: 'INR',
    currencySymbol: '₹',
    amountInWords: 'indian',
    decimalPlaces: 2,
    exportCurrencies: ['USD'],
    fxRateSource: 'rbi_reference',
  },
  documentSeries: {
    taxInvoice: { prefix: 'RC', current: 'RC/2026-27/', nextSeq: 1, padding: 4 },
    proformaInvoice: { prefix: 'PI', current: 'PI/2026-27/', nextSeq: 1, padding: 4 },
    quotation: { prefix: 'QT', current: 'QT/2026-27/', nextSeq: 1, padding: 4 },
    purchaseOrder: { prefix: 'PO', current: 'PO/2026-27/', nextSeq: 1, padding: 4 },
    deliveryChallan: { prefix: 'DC', current: 'DC/2026-27/', nextSeq: 1, padding: 4 },
    creditNote: { prefix: 'CN', current: 'CN/2026-27/', nextSeq: 1, padding: 4 },
    debitNote: { prefix: 'DN', current: 'DN/2026-27/', nextSeq: 1, padding: 4 },
    receipt: { prefix: 'RCT', current: 'RCT/2026-27/', nextSeq: 1, padding: 4 },
    exportInvoice: { prefix: 'EX', current: 'EX/2026-27/', nextSeq: 1, padding: 4 },
  },
  defaults: {
    sacCode: '998314',
    hsnCodes: {
      pcbBareBoard: '85340000',
      pcbAssembly: '85371000',
      electronicComponents: '85423900',
      itServices: '998314',
      manufacturingSupport: '998739',
    },
    gstRates: { services: 18, goods: 18, exportZeroRated: 0 },
    paymentTermsDays: 30,
    proformaValidityDays: 15,
    quotationValidityDays: 30,
  },
  businessUnits: [
    {
      code: 'DESIGN',
      name: 'PCB Design',
      type: 'service',
      revenueRecognition: 'milestone',
      primarySac: '998314',
    },
  ],
  compliance: {
    booksRetentionYears: 8,
    tdsRates: {
      '194C_individual_huf': 1,
      '194C_others': 2,
      '194J_professional': 10,
      '194J_technical_services': 2,
      '194Q_purchase_of_goods': 0.1,
    },
    ewayBill: { interStateThreshold: 50000 },
    gstReturns: [{ return: 'GSTR-1', frequency: 'monthly', due: '11th of next month' }],
    tdsReturns: [{ return: 'Form 26Q', scope: 'Non-salary domestic TDS', frequency: 'quarterly' }],
  },
  operationalDefaults: {
    footerText: 'This is a computer-generated document.',
    computerGeneratedNotice: true,
    showBankDetailsOnInvoice: true,
    showQrCodeForUpi: false,
    qrType: 'upi_payment',
  },
};

/**
 * Creates a validated CompanyConfig from a partial override, merged over a
 * minimal valid base fixture. Intended exclusively for use in Vitest test files.
 *
 * @param partial - Optional partial config to overlay on the base fixture.
 * @returns A validated, frozen CompanyConfig suitable for unit tests.
 *
 * @example
 * const config = defineCompany({ fiscalPolicy: { ...base.fiscalPolicy, currentFy: '2027-28' } });
 */
export function defineCompany(partial?: PartialCompanyConfig): Readonly<CompanyConfig> {
  const merged = { ...BASE_FIXTURE, ...partial };
  return loadFromObject(merged);
}
