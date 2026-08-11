/**
 * Custom error types for the company-config package.
 */

/** Base error class for all company-config errors. */
export class CompanyConfigError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'CompanyConfigError';
  }
}

/** Thrown when the config file cannot be found or read. */
export class ConfigNotFoundError extends CompanyConfigError {
  constructor(path: string) {
    super(`Company config not found at path: ${path}`);
    this.name = 'ConfigNotFoundError';
  }
}

/** Thrown when the raw config object fails Zod schema validation. */
export class ConfigValidationError extends CompanyConfigError {
  constructor(
    message: string,
    public readonly issues: readonly string[],
  ) {
    super(`Company config validation failed: ${message}`);
    this.name = 'ConfigValidationError';
  }
}

/** Thrown when a GSTIN string does not match the expected format or checksum. */
export class InvalidGstinError extends CompanyConfigError {
  constructor(gstin: string, reason: string) {
    super(`Invalid GSTIN "${gstin}": ${reason}`);
    this.name = 'InvalidGstinError';
  }
}

/** Thrown when an unknown document type is requested. */
export class UnknownDocTypeError extends CompanyConfigError {
  constructor(docType: string) {
    super(`Unknown document type: "${docType}"`);
    this.name = 'UnknownDocTypeError';
  }
}

/** Thrown when a state code is not in the valid 01–37 range. */
export class InvalidStateCodeError extends CompanyConfigError {
  constructor(code: string) {
    super(`Invalid Indian state code: "${code}". Must be "01"–"37".`);
    this.name = 'InvalidStateCodeError';
  }
}
