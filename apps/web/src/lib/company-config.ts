import { promises as fs } from 'node:fs';
import path from 'node:path';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { z } from 'zod';

/**
 * Company config — file-as-default, DB-as-override.
 *
 * /config/company.json is the source-of-truth checked into the repo.
 * The `app_org_config_override` table persists per-key overrides edited via
 * Settings > Company. The Server Action writes to DB or file based on
 * env.COMPANY_CONFIG_SOURCE.
 */

const banking = z.object({
  primary: z.object({
    accountName: z.string(),
    bankName: z.string(),
    accountNumber: z.string(),
    ifsc: z.string(),
    accountType: z.string(),
    branch: z.string().optional(),
    swift: z.string().nullable().optional(),
  }),
});

const docSeries = z.object({
  prefix: z.string(),
  current: z.string(),
  nextSeq: z.number().int(),
  padding: z.number().int(),
});

export const companyConfigSchema = z.object({
  legalEntity: z.object({
    name: z.string(),
    tradeName: z.string(),
    type: z.string(),
    cin: z.string(),
    incorporationState: z.string(),
    incorporationYear: z.number().int(),
    pan: z.string(),
  }),
  registeredAddress: z.object({
    line1: z.string(),
    line2: z.string().optional(),
    city: z.string(),
    state: z.string(),
    stateCode: z.string(),
    country: z.string(),
    pincode: z.string(),
  }),
  gst: z.object({
    gstin: z.string(),
    registrationState: z.string(),
    stateCode: z.string(),
    registrationType: z.string(),
    compositionScheme: z.boolean(),
    lutRequired: z.boolean(),
    lutArn: z.string().nullable(),
    lutValidFrom: z.string().nullable(),
    lutValidTo: z.string().nullable(),
    eInvoiceApplicable: z.boolean().nullable(),
    irpProvider: z.string(),
    ewayBillEnabled: z.boolean(),
    tdsApplicable: z.boolean(),
  }),
  contact: z.object({
    phone: z.string(),
    primaryEmail: z.string().email(),
    ceoEmail: z.string().email(),
    website: z.string().url(),
  }),
  banking,
  branding: z.object({
    logoFile: z.string(),
    logoFileFallback: z.string().optional(),
    wordmarkText: z.string(),
    subtitleText: z.string(),
    primaryColor: z.string(),
    secondaryColor: z.string(),
    fontFamily: z.string(),
  }),
  fiscalPolicy: z.object({
    fyStart: z.string(),
    fyEnd: z.string(),
    currentFy: z.string(),
    currency: z.string(),
    currencySymbol: z.string(),
    amountInWords: z.string(),
    decimalPlaces: z.number().int(),
    exportCurrencies: z.array(z.string()),
    fxRateSource: z.string(),
  }),
  documentSeries: z.record(docSeries),
  defaults: z.object({
    sacCode: z.string(),
    hsnCodes: z.record(z.string()),
    gstRates: z.record(z.number()),
    paymentTermsDays: z.number().int(),
    proformaValidityDays: z.number().int(),
    quotationValidityDays: z.number().int(),
  }),
  businessUnits: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      type: z.string(),
      revenueRecognition: z.string(),
      primarySac: z.string().optional(),
      primaryHsn: z.string().optional(),
    }),
  ),
  compliance: z.unknown().optional(),
  operationalDefaults: z.unknown().optional(),
});

export type CompanyConfig = z.infer<typeof companyConfigSchema>;

let cache: { value: CompanyConfig; loadedAt: number } | null = null;
const CACHE_TTL_MS = 30_000;

function configFilePath(): string {
  const configPath = env.COMPANY_CONFIG_PATH ?? '../../config/company.json';
  return path.resolve(process.cwd(), configPath);
}

async function readFromFile(): Promise<CompanyConfig> {
  const raw = await fs.readFile(configFilePath(), 'utf-8');
  const parsed = JSON.parse(raw);
  return companyConfigSchema.parse(parsed);
}

async function readFromDb(): Promise<Partial<CompanyConfig>> {
  // Reads app_org_config_override; merges JSONB blobs.
  // Empty until the table lands; file remains the only source.
  return {};
}

function mergeConfig(file: CompanyConfig, override: Partial<CompanyConfig>): CompanyConfig {
  return { ...file, ...override };
}

export async function getCompanyConfig(): Promise<CompanyConfig> {
  if (cache && Date.now() - cache.loadedAt < CACHE_TTL_MS) return cache.value;

  try {
    let file: CompanyConfig;

    // If COMPANY_CONFIG_JSON is set (e.g. on Vercel), use it directly without touching the filesystem.
    const inlineJson = process.env.COMPANY_CONFIG_JSON;
    if (inlineJson) {
      file = companyConfigSchema.parse(JSON.parse(inlineJson));
    } else {
      file = await readFromFile();
    }

    let value = file;
    if (env.COMPANY_CONFIG_SOURCE !== 'file') {
      const overrides = await readFromDb();
      value = mergeConfig(file, overrides);
    }
    cache = { value, loadedAt: Date.now() };
    return value;
  } catch (err) {
    logger.error('Failed to load company config', { error: err });
    throw err;
  }
}

/** Privileged update — caller must verify CEO role first. */
export async function updateCompanyConfig(patch: Partial<CompanyConfig>): Promise<CompanyConfig> {
  cache = null;

  if (env.COMPANY_CONFIG_SOURCE === 'file') {
    const current = await readFromFile();
    const next = mergeConfig(current, patch);
    await fs.writeFile(configFilePath(), `${JSON.stringify(next, null, 2)}\n`, 'utf-8');
    return next;
  }

  // db / hybrid: write to app_org_config_override (impl pending).
  const file = await readFromFile();
  return mergeConfig(file, patch);
}

/**
 * Safe presentational fallback used when company config cannot be loaded.
 * Branding is non-sensitive chrome (title, theme colour, logo text), so degrading
 * to neutral defaults keeps pages rendering instead of crashing the whole app —
 * e.g. during a build/prerender before `config/company.json` or `COMPANY_CONFIG_JSON`
 * is provisioned. Financial data paths use `getCompanyConfig()` directly and still
 * fail loudly, so no invoice can be emitted with placeholder identity.
 */
const FALLBACK_BRAND = {
  wordmark: 'RC Accounting',
  subtitle: 'In-house accounting & projects',
  primary: '#10B981',
  secondary: '#111111',
  font: 'Inter, system-ui, sans-serif',
  legalName: 'RC Accounting',
  tradeName: 'RC Accounting',
} as const;

/** Brand-only subset (safe for client components). Never throws. */
export async function getCompanyBrand(): Promise<{
  wordmark: string;
  subtitle: string;
  primary: string;
  secondary: string;
  font: string;
  legalName: string;
  tradeName: string;
}> {
  try {
    const cfg = await getCompanyConfig();
    return {
      wordmark: cfg.branding.wordmarkText,
      subtitle: cfg.branding.subtitleText,
      primary: cfg.branding.primaryColor,
      secondary: cfg.branding.secondaryColor,
      font: cfg.branding.fontFamily,
      legalName: cfg.legalEntity.name,
      tradeName: cfg.legalEntity.tradeName,
    };
  } catch (err) {
    logger.warn('Company config unavailable; using fallback brand', { error: err });
    return { ...FALLBACK_BRAND };
  }
}
