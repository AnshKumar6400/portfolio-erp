import { readFileSync } from 'node:fs';
import { ConfigNotFoundError, ConfigValidationError } from './errors.js';
import { CompanyConfigSchema } from './schema.js';
import type { CompanyConfig } from './types.js';

/**
 * Parses and validates a raw unknown object against the CompanyConfig schema.
 * Unknown keys are stripped (permissive on load).
 *
 * @param raw - The raw parsed value.
 * @returns A validated CompanyConfig.
 * @throws {ConfigValidationError} If the object does not satisfy the schema.
 */
function parseRaw(raw: unknown): CompanyConfig {
  const result = CompanyConfigSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new ConfigValidationError(result.error.message, issues);
  }
  return result.data;
}

/**
 * Loads and validates company config from a JSON file on disk.
 *
 * @param filePath - Absolute path to the company.json file.
 * @returns A validated, immutable CompanyConfig.
 * @throws {ConfigNotFoundError} If the file does not exist or cannot be read.
 * @throws {ConfigValidationError} If the file contents fail schema validation.
 */
export function loadFromFile(filePath: string): Readonly<CompanyConfig> {
  let raw: unknown;
  try {
    const content = readFileSync(filePath, 'utf-8');
    raw = JSON.parse(content) as unknown;
  } catch {
    throw new ConfigNotFoundError(filePath);
  }
  return Object.freeze(parseRaw(raw));
}

/**
 * Validates and wraps a pre-parsed plain object as a CompanyConfig.
 * Useful when the config has already been fetched from a database or cache.
 *
 * @param obj - A plain object to validate.
 * @returns A validated, immutable CompanyConfig.
 * @throws {ConfigValidationError} If the object fails schema validation.
 */
export function loadFromObject(obj: unknown): Readonly<CompanyConfig> {
  return Object.freeze(parseRaw(obj));
}

/**
 * Loads company config from the `COMPANY_CONFIG_JSON` environment variable,
 * which must contain the full JSON string of the config.
 *
 * @returns A validated, immutable CompanyConfig.
 * @throws {ConfigNotFoundError} If the environment variable is not set.
 * @throws {ConfigValidationError} If the JSON fails schema validation.
 */
export function loadFromEnv(): Readonly<CompanyConfig> {
  // Bracket access required: this package's tsconfig sets noPropertyAccessFromIndexSignature.
  const envValue = process.env['COMPANY_CONFIG_JSON'];
  if (!envValue) {
    throw new ConfigNotFoundError('env:COMPANY_CONFIG_JSON');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(envValue) as unknown;
  } catch {
    throw new ConfigValidationError('COMPANY_CONFIG_JSON is not valid JSON', []);
  }
  return Object.freeze(parseRaw(raw));
}
