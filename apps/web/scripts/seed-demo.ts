#!/usr/bin/env tsx
/**
 * Demo seed — populates local dev DB with realistic test data.
 *
 * Usage (from apps/web):
 *   pnpm exec tsx scripts/seed-demo.ts
 *
 * Requires DATABASE_URL in .env.local — auto-loaded.
 * Safe to re-run — all inserts are idempotent.
 */

import { resolve } from 'node:path';
import { config } from 'dotenv';

config({ path: resolve(process.cwd(), '.env.local'), override: false });

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('❌  DATABASE_URL not set. Add it to apps/web/.env.local');
  process.exit(1);
}

import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '../src/db/schema';

const pool = new Pool({ connectionString: DATABASE_URL });
const db = drizzle(pool, { schema });

const ORG_ID = '4f62ee3f-3726-4392-bb05-f2c40a4871b8';
const FY = '2025-26';

function ok(label: string) {
  process.stdout.write(`  ✓ ${label}\n`);
}
function skip(label: string) {
  process.stdout.write(`  → ${label} (exists)\n`);
}

// ── 0. Org ────────────────────────────────────────────────────────────────────

async function seedOrg(): Promise<void> {
  const existing = await db.query.appOrg.findFirst({ where: eq(schema.appOrg.id, ORG_ID) });
  if (existing) {
    skip(`org ${ORG_ID}`);
    return;
  }
  await db.insert(schema.appOrg).values({
    id: ORG_ID,
    legalName: 'Caropet Technologies Private Limited',
    tradeName: 'RAPID CIRCUITRY',
    cin: 'U74999TG2021PTC150690',
    pan: 'AAJCC4328F',
    gstin: '36AAJCC4328F1ZR',
    config: { stateCode: '36', state: 'Telangana' },
  });
  ok('org Caropet Technologies Private Limited');
}

// ── 1. Admin user ─────────────────────────────────────────────────────────────

async function seedUser(): Promise<string> {
  const email = 'aditya@rapidcircuitry.com';
  const existing = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (existing) {
    skip(`user ${email}`);
    return existing.id;
  }
  const rows = await db
    .insert(schema.users)
    .values({
      email,
      name: 'Aditya Chilka',
      role: 'ceo',
      emailVerified: new Date(),
      isActive: true,
    })
    .returning({ id: schema.users.id });
  ok(`user ${email} (ceo)`);
  return rows[0]?.id;
}

// ── 2. Customers ──────────────────────────────────────────────────────────────

const CUSTOMERS = [
  {
    legalName: 'Infosys Limited',
    gstin: '29AABCI1681G1ZK',
    stateCode: '29',
    billingAddress: {
      line1: 'Electronics City, Phase 1',
      city: 'Bengaluru',
      stateCode: '29',
      pincode: '560100',
      country: 'India',
    },
  },
  {
    legalName: 'Tata Consultancy Services Ltd',
    gstin: '27AAACT2727Q1ZS',
    stateCode: '27',
    billingAddress: {
      line1: 'TCS House, Raveline Street',
      city: 'Mumbai',
      stateCode: '27',
      pincode: '400001',
      country: 'India',
    },
  },
  {
    legalName: 'Wipro Limited',
    gstin: '29AAACW0572G1ZP',
    stateCode: '29',
    billingAddress: {
      line1: 'Doddakannelli, Sarjapur Road',
      city: 'Bengaluru',
      stateCode: '29',
      pincode: '560035',
      country: 'India',
    },
  },
  {
    legalName: 'HCL Technologies Ltd',
    gstin: '09AAACH3591E1ZL',
    stateCode: '09',
    billingAddress: {
      line1: 'Plot 3A, Sector 126, Noida',
      city: 'Noida',
      stateCode: '09',
      pincode: '201304',
      country: 'India',
    },
  },
];

async function seedCustomers(): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  for (const c of CUSTOMERS) {
    const existing = await db.query.appCustomer.findFirst({
      where: and(
        eq(schema.appCustomer.orgId, ORG_ID),
        eq(schema.appCustomer.legalName, c.legalName),
      ),
    });
    if (existing) {
      skip(`customer ${c.legalName}`);
      ids[c.legalName] = existing.id;
      continue;
    }
    const rows = await db
      .insert(schema.appCustomer)
      .values({
        orgId: ORG_ID,
        legalName: c.legalName,
        gstin: c.gstin,
        placeOfSupplyStateCode: c.stateCode,
        billingAddress: c.billingAddress,
        paymentTermsDays: 30,
        isActive: true,
      })
      .returning({ id: schema.appCustomer.id });
    ids[c.legalName] = rows[0]?.id;
    ok(`customer ${c.legalName}`);
  }
  return ids;
}

// ── 3. Items ──────────────────────────────────────────────────────────────────

const ITEMS = [
  {
    code: 'PCB-DESIGN-001',
    name: 'PCB Layout & Routing',
    type: 'service' as const,
    hsnSac: '998314',
    defaultRate: '25000.00',
    gstRate: '18',
    businessUnit: 'DESIGN',
    description: 'Multi-layer PCB design, layout and routing',
  },
  {
    code: 'FW-DEV-001',
    name: 'Embedded Firmware Development',
    type: 'service' as const,
    hsnSac: '998314',
    defaultRate: '40000.00',
    gstRate: '18',
    businessUnit: 'DESIGN',
    description: 'Custom firmware for microcontrollers',
  },
  {
    code: 'EMS-ASSEMBLY-001',
    name: 'PCB Assembly (SMT)',
    type: 'product' as const,
    hsnSac: '85340000',
    defaultRate: '5000.00',
    gstRate: '18',
    businessUnit: 'EMS',
    description: 'Surface mount technology PCB assembly per unit',
  },
  {
    code: 'CONSULT-IOT-001',
    name: 'IoT Architecture Consulting',
    type: 'service' as const,
    hsnSac: '998316',
    defaultRate: '15000.00',
    gstRate: '18',
    businessUnit: 'CONSULTING',
    description: 'IoT system architecture and technology advisory',
  },
  {
    code: 'PROTO-DEV-001',
    name: 'Prototype Development',
    type: 'service' as const,
    hsnSac: '998314',
    defaultRate: '75000.00',
    gstRate: '18',
    businessUnit: 'DESIGN',
    description: 'Full hardware prototype: design, build, and validate',
  },
];

async function seedItems(): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  for (const item of ITEMS) {
    const existing = await db.query.appItem.findFirst({
      where: and(eq(schema.appItem.orgId, ORG_ID), eq(schema.appItem.code, item.code)),
    });
    if (existing) {
      skip(`item ${item.code}`);
      ids[item.code] = existing.id;
      continue;
    }
    const rows = await db
      .insert(schema.appItem)
      .values({ orgId: ORG_ID, isActive: true, ...item })
      .returning({ id: schema.appItem.id });
    ids[item.code] = rows[0]?.id;
    ok(`item ${item.code} — ${item.name}`);
  }
  return ids;
}

// ── 4. Sales docs ─────────────────────────────────────────────────────────────

const DOCS = [
  {
    type: 'quotation' as const,
    customer: 'Infosys Limited',
    stateCode: '29',
    status: 'submitted' as const,
    lines: [
      { code: 'PCB-DESIGN-001', qty: 1, rate: 25000 },
      { code: 'FW-DEV-001', qty: 1, rate: 40000 },
    ],
  },
  {
    type: 'quotation' as const,
    customer: 'Wipro Limited',
    stateCode: '29',
    status: 'draft' as const,
    lines: [{ code: 'PROTO-DEV-001', qty: 2, rate: 75000 }],
  },
  {
    type: 'proforma' as const,
    customer: 'Tata Consultancy Services Ltd',
    stateCode: '27',
    status: 'sent' as const,
    lines: [{ code: 'CONSULT-IOT-001', qty: 3, rate: 15000 }],
  },
  {
    type: 'tax_invoice' as const,
    customer: 'HCL Technologies Ltd',
    stateCode: '09',
    status: 'submitted' as const,
    lines: [
      { code: 'EMS-ASSEMBLY-001', qty: 50, rate: 5000 },
      { code: 'PCB-DESIGN-001', qty: 1, rate: 25000 },
    ],
  },
  {
    type: 'tax_invoice' as const,
    customer: 'Infosys Limited',
    stateCode: '29',
    status: 'submitted' as const,
    lines: [{ code: 'FW-DEV-001', qty: 2, rate: 40000 }],
  },
];

async function seedSalesDocs(
  customerIds: Record<string, string>,
  itemIds: Record<string, string>,
  userId: string,
) {
  const counters: Record<string, number> = { quotation: 0, proforma: 0, tax_invoice: 0 };

  for (const doc of DOCS) {
    const customerId = customerIds[doc.customer];
    if (!customerId) {
      process.stdout.write(`  ⚠  customer ${doc.customer} missing\n`);
      continue;
    }

    counters[doc.type]++;
    const prefix = doc.type === 'quotation' ? 'QT' : doc.type === 'proforma' ? 'PI' : 'INV';
    const docNumber = `RC/${prefix}/${FY}/${String(counters[doc.type]).padStart(4, '0')}`;

    const isIntra = doc.stateCode === '36';
    let subtotal = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    const lineValues = doc.lines.map((l, i) => {
      const taxable = l.qty * l.rate;
      const tax = taxable * 0.18;
      subtotal += taxable;
      if (isIntra) {
        cgst += tax / 2;
        sgst += tax / 2;
      } else {
        igst += tax;
      }
      // biome-ignore lint/style/noNonNullAssertion: l.code always matches a constant in ITEMS
      const meta = ITEMS.find((it) => it.code === l.code)!;
      return {
        itemId: itemIds[l.code],
        itemCode: l.code,
        description: meta.name,
        hsnSac: meta.hsnSac,
        qty: String(l.qty),
        unitRate: String(l.rate),
        taxableValue: String(taxable),
        gstRate: '18',
        cgstAmount: isIntra ? String(tax / 2) : '0',
        sgstAmount: isIntra ? String(tax / 2) : '0',
        igstAmount: isIntra ? '0' : String(tax),
        lineTotal: String(taxable + tax),
        position: i + 1,
      };
    });

    const total = subtotal + cgst + sgst + igst;
    // biome-ignore lint/style/noNonNullAssertion: doc.customer always matches a constant in CUSTOMERS
    const custData = CUSTOMERS.find((c) => c.legalName === doc.customer)!;

    const rows = await db
      .insert(schema.appSalesDoc)
      .values({
        orgId: ORG_ID,
        type: doc.type,
        docNumber,
        fy: FY,
        customerId,
        customerSnapshot: {
          legalName: doc.customer,
          gstin: custData.gstin,
          billingAddress: custData.billingAddress,
        },
        docDate: new Date(),
        placeOfSupplyStateCode: doc.stateCode,
        placeOfSupplyKind: isIntra ? 'intra_state' : 'inter_state',
        subtotal: String(subtotal),
        cgst: String(cgst),
        sgst: String(sgst),
        igst: String(igst),
        total: String(total),
        status: doc.status,
        createdBy: userId,
      })
      .returning({ id: schema.appSalesDoc.id });

    await db
      .insert(schema.appSalesDocLine)
      .values(lineValues.map((lv) => ({ ...lv, docId: rows[0]?.id })));

    ok(`${doc.type} ${docNumber} — ${doc.customer} (₹${total.toLocaleString('en-IN')})`);
  }
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\n🌱  RapidCircuitry demo seed\n');
  console.log('🏛️  Org');
  await seedOrg();
  console.log('👤  User');
  const userId = await seedUser();
  console.log('\n🏢  Customers');
  const customerIds = await seedCustomers();
  console.log('\n📦  Items');
  const itemIds = await seedItems();
  console.log('\n📄  Sales documents');
  await seedSalesDocs(customerIds, itemIds, userId);
  console.log('\n✅  Done — log in and explore the demo data.\n');
  await pool.end();
}

main().catch(async (err) => {
  console.error('\n❌  Seed failed:', err);
  await pool.end();
  process.exit(1);
});
