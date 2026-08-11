'use server';

import 'server-only';
import { appContact } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { MANAGER_ROLES } from '@/lib/roles';
import { type ContactInput, contactInputSchema } from '@/server/schemas/contact';
import { and, eq, ne } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

const ROLES = MANAGER_ROLES;

export type ContactActionResult = { ok: true; id: string } | { ok: false; error: string };

export async function createContact(
  organizationId: string,
  input: ContactInput,
): Promise<ContactActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned' };

  const parsed = contactInputSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Invalid input' };
  const data = parsed.data;

  try {
    const [row] = await db
      .insert(appContact)
      .values({
        orgId,
        organizationId,
        name: data.name,
        email: data.email ?? null,
        phone: data.phone ?? null,
        designation: data.designation ?? null,
        isPrimary: data.isPrimary,
        createdBy: session.user.id,
      })
      .returning({ id: appContact.id });

    if (!row) throw new Error('Failed to create contact');
    if (data.isPrimary) await demoteOtherPrimaries(organizationId, orgId, row.id);
    revalidatePath(`/organizations/${organizationId}`);
    return { ok: true, id: row.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to create contact' };
  }
}

export async function updateContact(
  id: string,
  organizationId: string,
  input: ContactInput,
): Promise<ContactActionResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned' };

  const parsed = contactInputSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Invalid input' };
  const data = parsed.data;

  try {
    await db
      .update(appContact)
      .set({
        name: data.name,
        email: data.email ?? null,
        phone: data.phone ?? null,
        designation: data.designation ?? null,
        isPrimary: data.isPrimary,
        updatedAt: new Date(),
      })
      .where(and(eq(appContact.id, id), eq(appContact.orgId, orgId)));

    if (data.isPrimary) await demoteOtherPrimaries(organizationId, orgId, id);
    revalidatePath(`/organizations/${organizationId}`);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to update contact' };
  }
}

export async function deactivateContact(
  id: string,
  organizationId: string,
): Promise<ContactActionResult> {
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
      .update(appContact)
      .set({ isActive: false, isPrimary: false, updatedAt: new Date() })
      .where(and(eq(appContact.id, id), eq(appContact.orgId, orgId)));
    revalidatePath(`/organizations/${organizationId}`);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to deactivate' };
  }
}

export async function activateContact(
  id: string,
  organizationId: string,
): Promise<ContactActionResult> {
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
      .update(appContact)
      .set({ isActive: true, updatedAt: new Date() })
      .where(and(eq(appContact.id, id), eq(appContact.orgId, orgId)));
    revalidatePath(`/organizations/${organizationId}`);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to activate' };
  }
}

/** Ensure exactly one primary contact per organization. */
async function demoteOtherPrimaries(organizationId: string, orgId: string, keepId: string) {
  await db
    .update(appContact)
    .set({ isPrimary: false })
    .where(
      and(
        eq(appContact.organizationId, organizationId),
        eq(appContact.orgId, orgId),
        ne(appContact.id, keepId),
      ),
    );
}
