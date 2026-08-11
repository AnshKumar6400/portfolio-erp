import { appCertificate, appOrg, appProject } from '@/db/schema';
import { db } from '@/lib/db';
import { and, desc, eq } from 'drizzle-orm';

export async function listCertificates(orgId: string) {
  return db
    .select({ certificate: appCertificate, projectName: appProject.name })
    .from(appCertificate)
    .leftJoin(appProject, eq(appCertificate.projectId, appProject.id))
    .where(eq(appCertificate.orgId, orgId))
    .orderBy(desc(appCertificate.issuedAt));
}

export async function getCertificate(id: string, orgId: string) {
  const [row] = await db
    .select({ certificate: appCertificate, projectName: appProject.name })
    .from(appCertificate)
    .leftJoin(appProject, eq(appCertificate.projectId, appProject.id))
    .where(and(eq(appCertificate.id, id), eq(appCertificate.orgId, orgId)))
    .limit(1);
  return row ?? null;
}

export async function getPublicCertificate(verificationCode: string) {
  const [row] = await db
    .select({ certificate: appCertificate, issuer: appOrg.tradeName, legalName: appOrg.legalName })
    .from(appCertificate)
    .innerJoin(appOrg, eq(appCertificate.orgId, appOrg.id))
    .where(eq(appCertificate.verificationCode, verificationCode))
    .limit(1);
  return row ?? null;
}
