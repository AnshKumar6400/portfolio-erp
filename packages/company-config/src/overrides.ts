import { loadFromObject } from './loader.js';
import type { CompanyConfig, PartialCompanyConfig } from './types.js';

/**
 * Performs a top-level section deep-merge of a DB override onto a file-loaded
 * base config. The base is never mutated; a new deep-frozen validated object
 * is returned.
 *
 * Pattern: load from file as the default → apply DB-stored overrides for any
 * fields an admin has explicitly changed (e.g. a new bank account, updated LUT ARN).
 * Only keys present in the override replace the corresponding base values.
 *
 * @param base - The file-loaded (already validated) company config.
 * @param override - A partial config whose sections will be deep-merged over `base`.
 * @returns A new, deep-frozen, validated CompanyConfig with overrides applied.
 * @throws {ConfigValidationError} If the merged result fails schema validation.
 */
export function mergeOverrides(
  base: Readonly<CompanyConfig>,
  override: PartialCompanyConfig,
): Readonly<CompanyConfig> {
  const merged: Record<string, unknown> = {};

  // Copy every key from base.
  for (const key of Object.keys(base as object)) {
    merged[key] = (base as Record<string, unknown>)[key];
  }

  // Overlay override sections, deep-merging plain objects at the section level.
  for (const key of Object.keys(override as object)) {
    const baseVal = merged[key];
    const overrideVal = (override as Record<string, unknown>)[key];

    const isPlainObject = (v: unknown): v is Record<string, unknown> =>
      v !== null && v !== undefined && typeof v === 'object' && !Array.isArray(v);

    if (isPlainObject(baseVal) && isPlainObject(overrideVal)) {
      merged[key] = { ...baseVal, ...overrideVal };
    } else {
      merged[key] = overrideVal;
    }
  }

  // Re-validate the merged result, then deep-freeze.
  return deepFreeze(loadFromObject(merged));
}

/**
 * Recursively deep-freezes a value so that no nested property can be mutated.
 * Returns the same reference (type-preserved).
 */
function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const prop of Object.getOwnPropertyNames(value)) {
      deepFreeze((value as Record<string, unknown>)[prop]);
    }
  }
  return value;
}
