import type { z } from 'zod';
import type { CompanyConfigSchema, StrictCompanyConfigSchema } from './schema.js';

/** The fully validated company configuration object. Inferred from Zod schema. */
export type CompanyConfig = z.infer<typeof CompanyConfigSchema>;

/** Strict variant used for write/submit validation. */
export type StrictCompanyConfig = z.infer<typeof StrictCompanyConfigSchema>;

/** A single document series entry (taxInvoice, proforma, etc.). */
export type DocumentSeriesEntry = CompanyConfig['documentSeries']['taxInvoice'];

/** Union of all valid document type keys. */
export type DocType = keyof Omit<CompanyConfig['documentSeries'], '_format' | '_resetPolicy'>;

/** The primary bank account sub-object. */
export type BankAccount = CompanyConfig['banking']['primary'];

/** Legal entity sub-object. */
export type LegalEntity = CompanyConfig['legalEntity'];

/** GST config sub-object. */
export type GstConfig = CompanyConfig['gst'];

/** Registered address sub-object. */
export type RegisteredAddress = CompanyConfig['registeredAddress'];

/** Branding config sub-object. */
export type Branding = CompanyConfig['branding'];

/** Fiscal policy sub-object. */
export type FiscalPolicy = CompanyConfig['fiscalPolicy'];

/** A single business unit entry. */
export type BusinessUnit = CompanyConfig['businessUnits'][number];

/** Fiscal year string in the format "YYYY-YY" (e.g. "2026-27"). */
export type FyString = `${number}-${string}`;

/**
 * A partial of CompanyConfig for use with `defineCompany()` in tests.
 * Only top-level sections are made optional; inner fields retain their types.
 */
export type PartialCompanyConfig = Partial<CompanyConfig>;
