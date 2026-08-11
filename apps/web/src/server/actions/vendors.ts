'use server';

import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES } from '@/lib/roles';
import {
  createOrganization,
  deactivateOrganization,
  updateOrganization,
} from '@/server/actions/organizations';
import type { OrganizationInput } from '@/server/schemas/organization';
import { revalidatePath } from 'next/cache';
import { type VendorActionResult, type VendorInput, vendorInputSchema } from './vendors.schema';

// ---------------------------------------------------------------------------
// Map VendorInput → OrganizationInput (forces isSupplier: true)
// ---------------------------------------------------------------------------

function vendorInputToOrgInput(data: VendorInput): OrganizationInput {
  return {
    legalName: data.legalName,
    tradeName: data.tradeName,
    gstin: data.gstin && data.gstin.trim() !== '' ? data.gstin : undefined,
    pan: data.pan && data.pan.trim() !== '' ? data.pan : undefined,
    billingAddress: {
      line1: data.billingAddress.line1,
      line2: data.billingAddress.line2,
      city: data.billingAddress.city,
      stateCode: data.billingAddress.stateCode,
      pincode: data.billingAddress.pincode,
      country: data.billingAddress.country ?? 'India',
    },
    isCustomer: false,
    isSupplier: true,
    creditLimit: 0,
    paymentTermsDays: 30,
    msme: data.msme,
    udyamRegistration: data.udyamRegistration,
    defaultTdsSection: data.defaultTdsSection,
    supplierPaymentTermsDays: data.paymentTermsDays,
    bankAccountName: data.bankAccountName,
    bankAccountNumber: data.bankAccountNumber,
    bankIfsc: data.bankIfsc && data.bankIfsc.trim() !== '' ? data.bankIfsc : undefined,
    notes: undefined,
  };
}

// ---------------------------------------------------------------------------
// createVendor
// ---------------------------------------------------------------------------
export async function createVendor(input: VendorInput): Promise<VendorActionResult> {
  // Authorisation check (vendors.ts historically restricts to ceo+accountant)
  try {
    await requireRole(MANAGER_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }

  const parsed = vendorInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
  }

  const result = await createOrganization(vendorInputToOrgInput(parsed.data));
  if (!result.ok) return result;

  revalidatePath('/vendors');
  return result;
}

// ---------------------------------------------------------------------------
// updateVendor
// ---------------------------------------------------------------------------
export async function updateVendor(id: string, input: VendorInput): Promise<VendorActionResult> {
  try {
    await requireRole(MANAGER_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }

  const parsed = vendorInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
  }

  const result = await updateOrganization(id, vendorInputToOrgInput(parsed.data));
  if (!result.ok) return result;

  revalidatePath('/vendors');
  revalidatePath(`/vendors/${id}`);
  return result;
}

// ---------------------------------------------------------------------------
// deactivateVendor
// ---------------------------------------------------------------------------
export async function deactivateVendor(id: string): Promise<VendorActionResult> {
  try {
    await requireRole(MANAGER_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }

  const result = await deactivateOrganization(id);
  if (!result.ok) return result;

  revalidatePath('/vendors');
  revalidatePath(`/vendors/${id}`);
  return result;
}
