import 'server-only';
import { appOrganization } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, desc, eq, ilike, or } from 'drizzle-orm';

const NIL_ORG = '00000000-0000-0000-0000-000000000000';

/** Resolve an explicit org id, else fall back to the caller's session org. */
async function resolveOrgId(explicit?: string): Promise<string> {
  return explicit ?? (await auth())?.user?.orgId ?? NIL_ORG;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * VendorRow — shape exposed to consumers (PO pages, vendor-bill form, etc.).
 * Backed by appOrganization. Fields that used to live on appSupplier
 * (primaryEmail, phone) have been moved to appContact; they are returned as
 * null here so callers compile without change until Phase 6 updates the UI.
 */
export type VendorRow = {
  id: string;
  legalName: string;
  tradeName: string | null;
  gstin: string | null;
  pan: string | null;
  msme: boolean;
  udyamRegistration: string | null;
  defaultTdsSection: string;
  /** Kept for back-compat; maps to supplierPaymentTermsDays on org. */
  paymentTermsDays: number;
  billingAddress: Record<string, unknown>;
  /** Moved to contacts; always null from the facade. */
  primaryEmail: null;
  /** Moved to contacts; always null from the facade. */
  phone: null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  isActive: boolean;
  erpExternalId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function toVendorRow(org: typeof appOrganization.$inferSelect): VendorRow {
  return {
    id: org.id,
    legalName: org.legalName,
    tradeName: org.tradeName ?? null,
    gstin: org.gstin ?? null,
    pan: org.pan ?? null,
    msme: org.msme,
    udyamRegistration: org.udyamRegistration ?? null,
    defaultTdsSection: org.defaultTdsSection,
    paymentTermsDays: org.supplierPaymentTermsDays,
    billingAddress: (org.billingAddress ?? {}) as Record<string, unknown>,
    primaryEmail: null,
    phone: null,
    bankAccountName: org.bankAccountName ?? null,
    bankAccountNumber: org.bankAccountNumber ?? null,
    bankIfsc: org.bankIfsc ?? null,
    isActive: org.isActive,
    erpExternalId: org.erpExternalId ?? null,
    createdAt: org.createdAt,
    updatedAt: org.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// listVendors
// ---------------------------------------------------------------------------

export async function listVendors(
  opts: {
    orgId?: string;
    search?: string;
    activeOnly?: boolean;
    includeInactive?: boolean;
  } = {},
): Promise<VendorRow[]> {
  const orgId = await resolveOrgId(opts.orgId);
  const activeOnly = opts.activeOnly ?? !opts.includeInactive;
  const { search } = opts;

  const conditions = [eq(appOrganization.orgId, orgId), eq(appOrganization.isSupplier, true)];
  if (activeOnly) conditions.push(eq(appOrganization.isActive, true));
  if (search?.trim()) {
    conditions.push(ilike(appOrganization.legalName, `%${search.trim()}%`));
  }

  const rows = await db
    .select()
    .from(appOrganization)
    .where(and(...conditions))
    .orderBy(desc(appOrganization.createdAt));

  return rows.map(toVendorRow);
}

// ---------------------------------------------------------------------------
// getVendorById
// ---------------------------------------------------------------------------

export async function getVendorById(id: string, orgId?: string): Promise<VendorRow | null> {
  const conditions = [eq(appOrganization.id, id), eq(appOrganization.isSupplier, true)];
  if (orgId) conditions.push(eq(appOrganization.orgId, orgId));

  const [row] = await db
    .select()
    .from(appOrganization)
    .where(and(...conditions))
    .limit(1);

  return row ? toVendorRow(row) : null;
}

// ---------------------------------------------------------------------------
// findVendorByGstinOrName
// ---------------------------------------------------------------------------

/**
 * Look up an active supplier by GSTIN (exact match) or legal/trade name (ilike).
 * Used by the PDF import flow to pre-select a matching vendor.
 * Returns the first match (GSTIN takes priority), or null.
 */
export async function findVendorByGstinOrName(opts: {
  gstin?: string | null;
  name?: string | null;
  orgId?: string;
}): Promise<VendorRow | null> {
  const orgId = await resolveOrgId(opts.orgId);

  if (opts.gstin) {
    const [row] = await db
      .select()
      .from(appOrganization)
      .where(
        and(
          eq(appOrganization.orgId, orgId),
          eq(appOrganization.isSupplier, true),
          eq(appOrganization.isActive, true),
          eq(appOrganization.gstin, opts.gstin),
        ),
      )
      .limit(1);
    if (row) return toVendorRow(row);
  }

  if (opts.name?.trim()) {
    const namePat = `%${opts.name.trim()}%`;
    const [row] = await db
      .select()
      .from(appOrganization)
      .where(
        and(
          eq(appOrganization.orgId, orgId),
          eq(appOrganization.isSupplier, true),
          eq(appOrganization.isActive, true),
          or(ilike(appOrganization.legalName, namePat), ilike(appOrganization.tradeName, namePat)),
        ),
      )
      .limit(1);
    if (row) return toVendorRow(row);
  }

  return null;
}
