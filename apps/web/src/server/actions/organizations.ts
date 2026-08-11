'use server';

import 'server-only';
import { appOrganization } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { MANAGER_ROLES } from '@/lib/roles';
import { enqueueErpSync } from '@/server/erp-sync';
import {
  type OrganizationInput,
  derivePlaceOfSupply,
  organizationInputSchema,
} from '@/server/schemas/organization';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

const ROLES = MANAGER_ROLES;

export type OrgActionResult = { ok: true; id: string } | { ok: false; error: string };

function toRow(data: OrganizationInput, placeOfSupply: string) {
  const shipping =
    data.shippingAddress && !data.shippingAddress.sameAsBilling ? data.shippingAddress : null;
  return {
    legalName: data.legalName,
    tradeName: data.tradeName ?? null,
    gstin: data.gstin && data.gstin !== '' ? data.gstin : null,
    pan: data.pan ?? null,
    billingAddress: data.billingAddress,
    shippingAddress: shipping ?? undefined,
    placeOfSupplyStateCode: placeOfSupply,
    isCustomer: data.isCustomer,
    isSupplier: data.isSupplier,
    creditLimit: String(data.creditLimit),
    paymentTermsDays: data.paymentTermsDays,
    msme: data.msme,
    udyamRegistration: data.udyamRegistration ?? null,
    defaultTdsSection: data.defaultTdsSection,
    supplierPaymentTermsDays: data.supplierPaymentTermsDays,
    bankAccountName: data.bankAccountName ?? null,
    bankAccountNumber: data.bankAccountNumber ?? null,
    bankIfsc: data.bankIfsc ?? null,
    notes: data.notes ?? null,
  };
}

export async function createOrganization(input: OrganizationInput): Promise<OrgActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const parsed = organizationInputSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Invalid input' };
  const data = parsed.data;
  const pos = derivePlaceOfSupply(data.gstin, data.billingAddress.stateCode);

  try {
    const [row] = await db
      .insert(appOrganization)
      .values({ orgId, createdBy: session.user.id, ...toRow(data, pos) })
      .returning({ id: appOrganization.id });

    if (!row) throw new Error('Failed to create organization — no row returned');

    await enqueueErpSync({
      entityKind: 'organization',
      entityId: row.id,
      payload: { legal_name: data.legalName, gstin: data.gstin ?? null, pan: data.pan ?? null },
      actorUserId: session.user.id,
    });

    revalidatePath('/organizations');
    logger.info('Organization created', { actor: session.user.id, organizationId: row.id });
    return { ok: true, id: row.id };
  } catch (err) {
    logger.error('createOrganization failed', { error: err });
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to create organization',
    };
  }
}

export async function updateOrganization(
  id: string,
  input: OrganizationInput,
): Promise<OrgActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned' };

  const parsed = organizationInputSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Invalid input' };
  const data = parsed.data;
  const pos = derivePlaceOfSupply(data.gstin, data.billingAddress.stateCode);

  try {
    await db
      .update(appOrganization)
      .set({ ...toRow(data, pos), updatedAt: new Date() })
      .where(and(eq(appOrganization.id, id), eq(appOrganization.orgId, orgId)));

    await enqueueErpSync({
      entityKind: 'organization',
      entityId: id,
      payload: { legal_name: data.legalName, gstin: data.gstin ?? null, pan: data.pan ?? null },
      actorUserId: session.user.id,
    });

    revalidatePath('/organizations');
    revalidatePath(`/organizations/${id}`);
    logger.info('Organization updated', { actor: session.user.id, organizationId: id });
    return { ok: true, id };
  } catch (err) {
    logger.error('updateOrganization failed', { error: err });
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to update' };
  }
}

export async function deactivateOrganization(id: string): Promise<OrgActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(MANAGER_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned' };
  try {
    await db
      .update(appOrganization)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(appOrganization.id, id), eq(appOrganization.orgId, orgId)));
    revalidatePath('/organizations');
    logger.info('Organization deactivated', { actor: session.user.id, organizationId: id });
    return { ok: true, id };
  } catch (err) {
    logger.error('deactivateOrganization failed', { error: err });
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to deactivate' };
  }
}

export async function activateOrganization(id: string): Promise<OrgActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(MANAGER_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned' };
  try {
    await db
      .update(appOrganization)
      .set({ isActive: true, updatedAt: new Date() })
      .where(and(eq(appOrganization.id, id), eq(appOrganization.orgId, orgId)));
    revalidatePath('/organizations');
    revalidatePath(`/organizations/${id}`);
    logger.info('Organization activated', { actor: session.user.id, organizationId: id });
    return { ok: true, id };
  } catch (err) {
    logger.error('activateOrganization failed', { error: err });
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to activate' };
  }
}
