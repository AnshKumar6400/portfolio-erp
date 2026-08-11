import { createHash } from 'node:crypto';
import { appContact, appItem, appOrganization, appOtpToken } from '@/db/schema';
import { db } from '@/lib/db';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const ORG_ID = '4f62ee3f-3726-4392-bb05-f2c40a4871b8';

async function seedOtp(email: string, code: string): Promise<NextResponse> {
  const codeHash = createHash('sha256').update(code).digest('hex');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  // Delete any existing unexpired, unconsumed token for this email
  await db
    .delete(appOtpToken)
    .where(
      and(
        eq(appOtpToken.email, email),
        gt(appOtpToken.expiresAt, new Date()),
        isNull(appOtpToken.consumedAt),
      ),
    );

  await db.insert(appOtpToken).values({
    email,
    codeHash,
    expiresAt,
    attempts: 0,
    consumedAt: null,
  });

  return NextResponse.json({ ok: true });
}

async function seedOrganization(): Promise<NextResponse> {
  const billingAddress = {
    line1: 'Test Address',
    city: 'Hyderabad',
    stateCode: '36',
    pincode: '500001',
    country: 'India',
  };

  // Check for existing test organization by looking for the test contact
  const existingContact = await db.query.appContact.findFirst({
    where: and(eq(appContact.orgId, ORG_ID), eq(appContact.email, 'test-contact@e2e.invalid')),
  });

  if (existingContact) {
    return NextResponse.json({
      ok: true,
      organizationId: existingContact.organizationId,
      contactId: existingContact.id,
    });
  }

  // Create the organization
  const orgRows = await db
    .insert(appOrganization)
    .values({
      orgId: ORG_ID,
      legalName: 'Test Customer Pvt Ltd',
      billingAddress,
      placeOfSupplyStateCode: '36',
      isCustomer: true,
      isActive: true,
    })
    .returning({ id: appOrganization.id });

  const organizationId = orgRows[0]?.id;
  if (!organizationId) {
    return NextResponse.json({ error: 'Failed to create organization' }, { status: 500 });
  }

  // Create the primary contact
  const contactRows = await db
    .insert(appContact)
    .values({
      orgId: ORG_ID,
      organizationId,
      name: 'Test Contact',
      email: 'test-contact@e2e.invalid',
      isPrimary: true,
      isActive: true,
    })
    .returning({ id: appContact.id });

  const contactId = contactRows[0]?.id;
  return NextResponse.json({ ok: true, organizationId, contactId });
}

async function seedItem(): Promise<NextResponse> {
  const existing = await db.query.appItem.findFirst({
    where: and(eq(appItem.orgId, ORG_ID), eq(appItem.code, 'TEST-SVC-001')),
  });

  if (existing) {
    return NextResponse.json({ ok: true, id: existing.id });
  }

  const rows = await db
    .insert(appItem)
    .values({
      orgId: ORG_ID,
      code: 'TEST-SVC-001',
      name: 'Test Service Item',
      type: 'service',
      hsnSac: '998314',
      defaultRate: '1000.00',
      gstRate: '18',
      businessUnit: 'CONSULTING',
      description: 'E2E test service item',
      isActive: true,
    })
    .returning({ id: appItem.id });

  return NextResponse.json({ ok: true, id: rows[0]?.id });
}

export async function POST(request: Request): Promise<NextResponse> {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (typeof body !== 'object' || body === null || !('action' in body)) {
    return NextResponse.json({ error: 'Missing action' }, { status: 400 });
  }

  const { action } = body as { action: string; email?: string; code?: string };

  try {
    switch (action) {
      case 'otp': {
        const { email, code } = body as { action: string; email: string; code: string };
        if (!email || !code) {
          return NextResponse.json({ error: 'email and code required' }, { status: 400 });
        }
        return seedOtp(email, code);
      }
      case 'organization':
        return seedOrganization();
      case 'item':
        return seedItem();
      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
