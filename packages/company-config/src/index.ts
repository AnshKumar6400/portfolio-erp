/**
 * @rapidcircuitry/company-config
 *
 * Type-safe accessors for the Caropet / RAPID CIRCUITRY company configuration.
 * Implements a file-as-default + DB-override pattern.
 *
 * @example
 * import { loadFromFile, getGSTIN, nextSequence } from '@rapidcircuitry/company-config';
 *
 * const config = loadFromFile('/config/company.json');
 * console.log(getGSTIN(config));                          // "36AAJCC4328F1ZR"
 * console.log(nextSequence(config, 'taxInvoice', 1));     // "RC/2026-27/0001"
 */

// Schema & types
export { CompanyConfigSchema, StrictCompanyConfigSchema } from './schema.js';
export type {
  CompanyConfig,
  StrictCompanyConfig,
  DocType,
  DocumentSeriesEntry,
  BankAccount,
  LegalEntity,
  GstConfig,
  RegisteredAddress,
  Branding,
  FiscalPolicy,
  BusinessUnit,
  FyString,
  PartialCompanyConfig,
} from './types.js';

// Loaders
export { loadFromFile, loadFromObject, loadFromEnv } from './loader.js';

// Accessors
export {
  getLegalEntity,
  getGSTIN,
  getGst,
  getBank,
  getDefaultSAC,
  getDocSeries,
  nextSequence,
  listDocTypes,
} from './accessors.js';

// Formatters
export {
  formatGSTIN,
  formatBankAccount,
  formatRegisteredAddressMultiline,
  formatRegisteredAddressOneLine,
  formatLetterheadHeader,
} from './formatters.js';

// Overrides
export { mergeOverrides } from './overrides.js';

// Fiscal year utilities
export { fyOf, currentFy, fyToString, isInFy, fyDateRange } from './fy.js';

// Constants
export { INDIAN_STATE_CODES, validateStateCode, mapStateCodeToName } from './constants.js';

// Errors
export {
  CompanyConfigError,
  ConfigNotFoundError,
  ConfigValidationError,
  InvalidGstinError,
  UnknownDocTypeError,
  InvalidStateCodeError,
} from './errors.js';

// Test helper — re-exported for convenience; zero runtime overhead in production
export { defineCompany } from './testing.js';
