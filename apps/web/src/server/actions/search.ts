'use server';

import { appItem, appOrganization, appProject, appSalesDoc, appTask } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { INTERNAL_ROLES } from '@/lib/roles';
import { and, eq, ilike, or } from 'drizzle-orm';

export interface SearchResult {
  id: string;
  label: string;
  sub: string;
  href: string;
  kind: 'project' | 'org' | 'invoice' | 'item' | 'task';
}

export async function searchEntities(q: string): Promise<SearchResult[]> {
  const session = await requireRole(INTERNAL_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');

  const term = q.trim();
  if (term.length < 2) return [];
  const like = `%${term}%`;

  const [projects, orgs, invoices, items, tasks] = await Promise.all([
    db
      .select({ id: appProject.id, name: appProject.name, code: appProject.code })
      .from(appProject)
      .where(
        and(
          eq(appProject.orgId, orgId),
          or(ilike(appProject.name, like), ilike(appProject.code, like)),
        ),
      )
      .limit(5),

    db
      .select({
        id: appOrganization.id,
        legalName: appOrganization.legalName,
        tradeName: appOrganization.tradeName,
      })
      .from(appOrganization)
      .where(
        and(
          eq(appOrganization.orgId, orgId),
          or(ilike(appOrganization.legalName, like), ilike(appOrganization.tradeName, like)),
        ),
      )
      .limit(5),

    db
      .select({
        id: appSalesDoc.id,
        docNumber: appSalesDoc.docNumber,
        type: appSalesDoc.type,
        total: appSalesDoc.total,
      })
      .from(appSalesDoc)
      .where(
        and(
          eq(appSalesDoc.orgId, orgId),
          eq(appSalesDoc.type, 'tax_invoice'),
          ilike(appSalesDoc.docNumber, like),
        ),
      )
      .limit(5),

    db
      .select({ id: appItem.id, name: appItem.name, itemCode: appItem.code })
      .from(appItem)
      .where(
        and(eq(appItem.orgId, orgId), or(ilike(appItem.name, like), ilike(appItem.code, like))),
      )
      .limit(5),

    db
      .select({ id: appTask.id, title: appTask.title, status: appTask.status })
      .from(appTask)
      .where(and(eq(appTask.orgId, orgId), ilike(appTask.title, like)))
      .limit(5),
  ]);

  const results: SearchResult[] = [
    ...projects.map((p) => ({
      id: p.id,
      label: p.name,
      sub: p.code,
      href: `/projects/${p.id}`,
      kind: 'project' as const,
    })),
    ...orgs.map((o) => ({
      id: o.id,
      label: o.tradeName ?? o.legalName,
      sub: 'Organisation',
      href: `/organizations/${o.id}`,
      kind: 'org' as const,
    })),
    ...invoices.map((i) => ({
      id: i.id,
      label: i.docNumber,
      sub: `Invoice · ₹${Number(i.total).toLocaleString('en-IN')}`,
      href: `/sales/invoices/${i.id}`,
      kind: 'invoice' as const,
    })),
    ...items.map((i) => ({
      id: i.id,
      label: i.name,
      sub: i.itemCode ?? 'Item',
      href: `/inventory?item=${i.id}`,
      kind: 'item' as const,
    })),
    ...tasks.map((t) => ({
      id: t.id,
      label: t.title,
      sub: `Task · ${t.status}`,
      href: '/my-tasks',
      kind: 'task' as const,
    })),
  ];

  return results;
}
