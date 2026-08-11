/**
 * Branded primitive types for GST domain.
 *
 * Branding prevents accidental mixing — a `Money` cannot be a `bigint` from
 * elsewhere, a `Gstin` cannot be a plain `string`. Validation happens at
 * boundaries via Zod schemas in each subpackage.
 */

declare const __brand: unique symbol;
export type Brand<T, B> = T & { readonly [__brand]: B };

/** Money in paise (1 INR = 100 paise). bigint to avoid float drift on currency. */
export type Money = Brand<bigint, 'Money'>;

/** 15-character GSTIN, e.g. "36AAJCC4328F1ZR". */
export type Gstin = Brand<string, 'Gstin'>;

/** 10-character PAN, e.g. "AAJCC4328F". */
export type Pan = Brand<string, 'Pan'>;

/** 2-digit Indian state/UT code, e.g. "36" (Telangana), "37" (AP). */
export type StateCode = Brand<string, 'StateCode'>;

/** HSN code: 4, 6 or 8 digits. Goods classification under GST. */
export type HsnCode = Brand<string, 'HsnCode'>;

/** SAC code: 6 digits. Services classification under GST. */
export type SacCode = Brand<string, 'SacCode'>;

/** ISO-4217 currency code. INR for domestic, USD/EUR/etc. for exports. */
export type CurrencyCode = Brand<string, 'CurrencyCode'>;

/** ISO-8601 calendar date string YYYY-MM-DD. */
export type IsoDate = Brand<string, 'IsoDate'>;

/** Indian fiscal year, e.g. "2026-27". Always Apr 1 → Mar 31. */
export type FiscalYear = Brand<string, 'FiscalYear'>;

/** Constructors — raw casts; do NOT use without validation. Internal helpers only. */
export const asMoney = (paise: bigint): Money => paise as Money;
export const asGstin = (s: string): Gstin => s as Gstin;
export const asPan = (s: string): Pan => s as Pan;
export const asStateCode = (s: string): StateCode => s as StateCode;
export const asHsnCode = (s: string): HsnCode => s as HsnCode;
export const asSacCode = (s: string): SacCode => s as SacCode;
export const asCurrencyCode = (s: string): CurrencyCode => s as CurrencyCode;
export const asIsoDate = (s: string): IsoDate => s as IsoDate;
export const asFiscalYear = (s: string): FiscalYear => s as FiscalYear;

/** Discriminated union result type. All public APIs return this; never throw on user input. */
export type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });
