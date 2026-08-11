import { appContact, appOrg, appOrganization, users } from '@/db/schema';
import { getCompanyConfig } from '@/lib/company-config';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import type { AppRole } from '@/lib/roles';
/**
 * One-shot seed: creates the org and all role accounts.
 * Idempotent — safe to run repeatedly.
 * Usage: pnpm db:seed
 */
import { eq } from 'drizzle-orm';

// Single canonical org — the whole app is single-tenant, so one fixed id.
const ORG_ID = '4f62ee3f-3726-4392-bb05-f2c40a4871b8';

async function seed() {
  const cfg = await getCompanyConfig();
  const values = {
    legalName: cfg.legalEntity.name,
    tradeName: cfg.legalEntity.tradeName,
    cin: cfg.legalEntity.cin,
    pan: cfg.legalEntity.pan,
    gstin: cfg.gst.gstin,
    config: cfg as unknown as Record<string, unknown>,
  };

  // Upsert the org at the fixed canonical id so users + all documents agree.
  const existing = await db.query.appOrg.findFirst({ where: eq(appOrg.id, ORG_ID) });
  if (existing) {
    await db
      .update(appOrg)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(appOrg.id, ORG_ID));
    logger.info('Org config refreshed', { id: ORG_ID });
  } else {
    await db.insert(appOrg).values({ id: ORG_ID, ...values });
    logger.info('Org seeded at canonical id', { id: ORG_ID });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// All role accounts. OTP codes are emailed to each address; Gmail plus-aliases
// all deliver to anshkumar6400@gmail.com so every code lands in one inbox.
// ─────────────────────────────────────────────────────────────────────────────

type RoleEntry = {
  email: string;
  name: string;
  role: AppRole;
};

const ROLE_ACCOUNTS: RoleEntry[] = [
  { email: 'anshkumar6400+ceo@gmail.com', name: 'Aditya (CEO)', role: 'ceo' },
  { email: 'anshkumar6400+devadmin@gmail.com', name: 'Dev Admin', role: 'devadmin' },
  { email: 'anshkumar6400+accounts@gmail.com', name: 'Accounts Team', role: 'manager' },
  { email: 'anshkumar6400+engineer@gmail.com', name: 'Engineering Team', role: 'engineer' },
  { email: 'anshkumar6400+sales@gmail.com', name: 'Sales Team', role: 'manager' },
  { email: 'anshkumar6400+vendor@gmail.com', name: 'Vendor Portal', role: 'vendor' },
  { email: 'anshkumar6400@gmail.com', name: 'Ansh Kumar', role: 'client' },
];

async function seedRoleAccounts() {
  for (const account of ROLE_ACCOUNTS) {
    const existing = await db.query.users.findFirst({ where: eq(users.email, account.email) });
    if (!existing) {
      await db.insert(users).values({
        name: account.name,
        email: account.email,
        emailVerified: new Date(),
        role: account.role,
        orgId: ORG_ID, // ← all internal users share the one org
        isActive: true,
      });
      logger.info('User seeded', { email: account.email, role: account.role });
    } else {
      // Re-assert role + orgId so the account is always correct
      await db
        .update(users)
        .set({ role: account.role, isActive: true, name: account.name, orgId: ORG_ID })
        .where(eq(users.email, account.email));
      logger.info('User updated', { email: account.email, role: account.role });
    }
  }
}

async function seedDemoOrganization() {
  const EMAIL = 'anshkumar6400@gmail.com';
  const existing = await db.query.appContact.findFirst({ where: eq(appContact.email, EMAIL) });
  if (existing) return;

  const [org] = await db
    .insert(appOrganization)
    .values({
      orgId: ORG_ID,
      legalName: 'Ansh Kumar Enterprises',
      tradeName: 'Ansh Kumar',
      isCustomer: true,
      placeOfSupplyStateCode: '36',
      billingAddress: {
        line1: 'Demo Address',
        city: 'Hyderabad',
        state: 'Telangana',
        stateCode: '36',
        pincode: '500001',
        country: 'India',
      },
    })
    .returning({ id: appOrganization.id });

  if (!org) {
    throw new Error('Failed to create demo organization');
  }

  await db.insert(appContact).values({
    orgId: ORG_ID,
    organizationId: org.id,
    name: 'Ansh Kumar',
    email: EMAIL,
    isPrimary: true,
  });
  logger.info('Demo organization + primary contact created', { email: EMAIL });
}

async function main() {
  await seed();
  await seedRoleAccounts();
  await seedDemoOrganization();
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    logger.error('Seed failed', { error: err });
    process.exit(1);
  });
