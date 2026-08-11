import { type OrgOption, ProjectCreateForm } from '@/components/projects/ProjectCreateForm';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { appContact, appOrganization } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { MANAGER_ROLES } from '@/lib/roles';
import { and, asc, eq } from 'drizzle-orm';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'New Project' };

export default async function NewProjectPage() {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;

  let organizations: OrgOption[] = [];
  if (orgId) {
    try {
      const rows = await db
        .select({
          id: appOrganization.id,
          legalName: appOrganization.legalName,
          tradeName: appOrganization.tradeName,
        })
        .from(appOrganization)
        .where(and(eq(appOrganization.orgId, orgId), eq(appOrganization.isActive, true)))
        .orderBy(asc(appOrganization.legalName));

      // Primary contact per org, so the dropdown shows who the client is.
      const contacts = await db
        .select({
          organizationId: appContact.organizationId,
          name: appContact.name,
          email: appContact.email,
        })
        .from(appContact)
        .where(
          and(
            eq(appContact.orgId, orgId),
            eq(appContact.isPrimary, true),
            eq(appContact.isActive, true),
          ),
        );
      const contactByOrg = new Map(contacts.map((c) => [c.organizationId, c]));

      organizations = rows.map((r) => {
        const contact = contactByOrg.get(r.id);
        return {
          id: r.id,
          name: r.tradeName ?? r.legalName,
          contactName: contact?.name ?? null,
          contactEmail: contact?.email ?? null,
        };
      });
    } catch {
      organizations = [];
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          href="/projects"
          className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="size-4" />
          Projects
        </Link>
        <PageHeader
          eyebrow="Project management"
          title="New project"
          description="Set up a project, pick a billing model, and optionally link a client to share progress."
        />
      </div>

      <Card className="max-w-2xl p-6 sm:p-8">
        <ProjectCreateForm organizations={organizations} />
      </Card>
    </div>
  );
}
