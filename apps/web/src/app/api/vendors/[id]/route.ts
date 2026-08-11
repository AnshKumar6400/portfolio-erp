import { appOrganization } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const orgId = session.user.orgId;
  if (!orgId) {
    return NextResponse.json({ error: 'No company assigned to your account' }, { status: 403 });
  }

  const { id } = await params;

  // Scope to the caller's org — never expose another tenant's supplier (incl. bank details).
  const [vendor] = await db
    .select()
    .from(appOrganization)
    .where(
      and(
        eq(appOrganization.id, id),
        eq(appOrganization.orgId, orgId),
        eq(appOrganization.isSupplier, true),
      ),
    )
    .limit(1);

  if (!vendor) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return NextResponse.json(vendor);
}
