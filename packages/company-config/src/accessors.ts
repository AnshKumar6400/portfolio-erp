import { UnknownDocTypeError } from './errors.js';
import type {
  BankAccount,
  CompanyConfig,
  DocType,
  DocumentSeriesEntry,
  GstConfig,
  LegalEntity,
} from './types.js';

const DOC_TYPE_KEYS: ReadonlyArray<DocType> = [
  'taxInvoice',
  'proformaInvoice',
  'quotation',
  'purchaseOrder',
  'deliveryChallan',
  'creditNote',
  'debitNote',
  'receipt',
  'exportInvoice',
];

/**
 * Returns the legal entity sub-object as a readonly reference.
 *
 * @param config - A loaded CompanyConfig.
 */
export function getLegalEntity(config: Readonly<CompanyConfig>): Readonly<LegalEntity> {
  return config.legalEntity;
}

/**
 * Returns the GSTIN string.
 *
 * @param config - A loaded CompanyConfig.
 */
export function getGSTIN(config: Readonly<CompanyConfig>): string {
  return config.gst.gstin;
}

/**
 * Returns the full GST config sub-object as a readonly reference.
 *
 * @param config - A loaded CompanyConfig.
 */
export function getGst(config: Readonly<CompanyConfig>): Readonly<GstConfig> {
  return config.gst;
}

/**
 * Returns the primary bank account as a readonly reference.
 *
 * @param config - A loaded CompanyConfig.
 */
export function getBank(config: Readonly<CompanyConfig>): Readonly<BankAccount> {
  return config.banking.primary;
}

/**
 * Returns the default SAC code for IT/consulting services.
 *
 * @param config - A loaded CompanyConfig.
 */
export function getDefaultSAC(config: Readonly<CompanyConfig>): string {
  return config.defaults.sacCode;
}

/**
 * Returns the document series entry for the given document type.
 *
 * @param config - A loaded CompanyConfig.
 * @param docType - One of the valid document type keys.
 * @returns The DocumentSeriesEntry for that type.
 * @throws {UnknownDocTypeError} If `docType` is not a known key.
 */
export function getDocSeries(
  config: Readonly<CompanyConfig>,
  docType: DocType,
): Readonly<DocumentSeriesEntry> {
  if (!(DOC_TYPE_KEYS as ReadonlyArray<string>).includes(docType)) {
    throw new UnknownDocTypeError(docType);
  }
  return config.documentSeries[docType];
}

/**
 * Formats the next document number string for a given document type and
 * sequence number. Does NOT mutate the config.
 *
 * @param config - A loaded CompanyConfig.
 * @param docType - One of the valid document type keys.
 * @param currentSeq - The sequence number to format (1-based).
 * @returns A formatted document number string, e.g. "RC/2026-27/0001".
 *
 * @example
 * nextSequence(config, 'taxInvoice', 1)   // => "RC/2026-27/0001"
 * nextSequence(config, 'receipt', 12)     // => "RCT/2026-27/0012"
 */
export function nextSequence(
  config: Readonly<CompanyConfig>,
  docType: DocType,
  currentSeq: number,
): string {
  const series = getDocSeries(config, docType);
  const fy = config.fiscalPolicy.currentFy;
  const padded = String(currentSeq).padStart(series.padding, '0');
  return `${series.prefix}/${fy}/${padded}`;
}

/**
 * Returns all valid document type keys.
 */
export function listDocTypes(): ReadonlyArray<DocType> {
  return DOC_TYPE_KEYS;
}
