import { appContact, appSalesDoc } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { generateSalesDocPdf } from '@/lib/pdf/generate';
import { and, eq } from 'drizzle-orm';

// Portal routes cannot use session.user.orgId — client sessions carry no orgId.
// ORG_ID is the intentional single-tenant constant for all portal-scoped queries,
// matching the pattern used in portal/customer/page.tsx.
const ORG_ID = '4f62ee3f-3726-4392-bb05-f2c40a4871b8';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await auth();
  if (!session?.user?.email) return new Response('Unauthorized', { status: 401 });

  const { id } = await params;

  // Resolve client's org from their email
  const [contact] = await db
    .select({ organizationId: appContact.organizationId })
    .from(appContact)
    .where(
      and(
        eq(appContact.email, session.user.email),
        eq(appContact.orgId, ORG_ID),
        eq(appContact.isActive, true),
      ),
    )
    .limit(1);

  if (!contact) return new Response('Not found', { status: 404 });

  // Verify the requested doc belongs to this org
  const [doc] = await db
    .select({ id: appSalesDoc.id, type: appSalesDoc.type })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.id, id),
        eq(appSalesDoc.orgId, ORG_ID),
        eq(appSalesDoc.organizationId, contact.organizationId),
        eq(appSalesDoc.type, 'tax_invoice'),
      ),
    )
    .limit(1);

  if (!doc) return new Response('Not found', { status: 404 });

  const result = await generateSalesDocPdf(id, ORG_ID);
  if (!result) return new Response('Not found', { status: 404 });

  const safe = result.filename.replace(/[/\\]/g, '-');
  return new Response(result.buffer, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${safe}"`,
    },
  });
}
