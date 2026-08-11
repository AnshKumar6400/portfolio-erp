'use server';

import { randomBytes } from 'node:crypto';
import { appCertificate, appProject } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { MANAGER_ROLES } from '@/lib/roles';
import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';

const WRITE_ROLES = MANAGER_ROLES;
const issueSchema = z.object({
  recipientName: z.string().trim().min(2).max(255),
  recipientEmail: z.string().trim().email().max(320).optional().or(z.literal('')),
  title: z.string().trim().min(3).max(255),
  description: z.string().trim().max(3000).optional().or(z.literal('')),
  projectId: z.string().uuid().optional().or(z.literal('')),
  validUntil: z.string().date().optional().or(z.literal('')),
});

function certificateNumber() {
  return `RC-CERT-${new Date().getFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`;
}

/**
 * Deployments and migrations are deliberately separate concerns in this ERP.
 * Keep the privileged issuance path self-healing if a production deploy lands
 * before its companion database migration has been applied. Every statement is
 * idempotent; after the migration is in place this is only a cheap catalog check.
 */
async function ensureCertificateStorage() {
  const exists = await db.execute(
    sql`select to_regclass('public.app_certificate') as certificate_table`,
  );
  if (exists.rows[0]?.certificate_table) return;

  await db.execute(
    sql.raw(`
    CREATE TABLE IF NOT EXISTS "app_certificate" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "org_id" uuid NOT NULL REFERENCES "app_org"("id"),
      "project_id" uuid REFERENCES "app_project"("id") ON DELETE SET NULL,
      "certificate_number" varchar(64) NOT NULL,
      "verification_code" varchar(64) NOT NULL,
      "recipient_name" varchar(255) NOT NULL,
      "recipient_email" varchar(320),
      "title" varchar(255) NOT NULL,
      "description" text,
      "issued_at" timestamp NOT NULL DEFAULT now(),
      "valid_until" timestamp,
      "status" varchar(16) NOT NULL DEFAULT 'active',
      "revoked_at" timestamp,
      "revoked_reason" text,
      "issued_by" text REFERENCES "user"("id"),
      "created_at" timestamp NOT NULL DEFAULT now(),
      "updated_at" timestamp NOT NULL DEFAULT now(),
      CONSTRAINT "app_certificate_status_check" CHECK ("status" IN ('active', 'revoked')),
      CONSTRAINT "app_certificate_revocation_check" CHECK (("status" = 'active' AND "revoked_at" IS NULL) OR ("status" = 'revoked' AND "revoked_at" IS NOT NULL))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS "app_certificate_number_uq" ON "app_certificate" ("certificate_number");
    CREATE UNIQUE INDEX IF NOT EXISTS "app_certificate_verification_code_uq" ON "app_certificate" ("verification_code");
    CREATE INDEX IF NOT EXISTS "app_certificate_org_status_idx" ON "app_certificate" ("org_id", "status");
    ALTER TABLE "app_certificate" ENABLE ROW LEVEL SECURITY;
  `),
  );
}

export async function issueCertificate(formData: FormData) {
  const session = await requireRole(WRITE_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No organization selected');
  await ensureCertificateStorage();
  const parsed = issueSchema.parse(Object.fromEntries(formData));
  if (parsed.projectId) {
    const [project] = await db
      .select({ id: appProject.id })
      .from(appProject)
      .where(and(eq(appProject.id, parsed.projectId), eq(appProject.orgId, orgId)))
      .limit(1);
    if (!project) throw new Error('Project not found');
  }
  const [certificate] = await db
    .insert(appCertificate)
    .values({
      orgId,
      certificateNumber: certificateNumber(),
      verificationCode: randomBytes(24).toString('base64url'),
      recipientName: parsed.recipientName,
      recipientEmail: parsed.recipientEmail || null,
      title: parsed.title,
      description: parsed.description || null,
      projectId: parsed.projectId || null,
      validUntil: parsed.validUntil ? new Date(`${parsed.validUntil}T00:00:00.000Z`) : null,
      issuedBy: session.user.id,
    })
    .returning({ id: appCertificate.id });
  if (!certificate) throw new Error('Certificate could not be issued');
  revalidatePath('/certificates');
  redirect(`/certificates/${certificate.id}`);
}

export async function revokeCertificate(formData: FormData) {
  const session = await requireRole(WRITE_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No organization selected');
  const id = z.string().uuid().parse(formData.get('id'));
  const reason = z.string().trim().min(3).max(500).parse(formData.get('reason'));
  const result = await db
    .update(appCertificate)
    .set({ status: 'revoked', revokedAt: new Date(), revokedReason: reason, updatedAt: new Date() })
    .where(
      and(
        eq(appCertificate.id, id),
        eq(appCertificate.orgId, orgId),
        eq(appCertificate.status, 'active'),
      ),
    )
    .returning({ id: appCertificate.id });
  if (!result.length) throw new Error('Certificate not found or already revoked');
  revalidatePath('/certificates');
  revalidatePath(`/certificates/${id}`);
}
