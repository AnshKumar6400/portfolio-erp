import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  decimal,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

/**
 * Drizzle schema for Caropet/RAPID CIRCUITRY app_* tables.
 * All names start with `app_` so we never collide with Frappe's `tab*` tables
 * sharing the same Postgres instance.
 */

// ---------- Enumerations ----------

export const appRole = pgEnum('app_role', [
  'ceo',
  'devadmin',
  'manager',
  'engineer',
  'vendor',
  'client',
]);

export const projectType = pgEnum('app_project_type', ['design', 'ems', 'consulting']);

export const projectStatus = pgEnum('app_project_status', [
  'draft',
  'active',
  'on_hold',
  'completed',
  'cancelled',
]);

export const billingMode = pgEnum('app_billing_mode', [
  'fixed_fee',
  'time_and_material',
  'milestone',
]);

export const bomKind = pgEnum('app_bom_kind', ['EBOM', 'MBOM']);

export const approvalDecision = pgEnum('app_approval_decision', [
  'pending',
  'approved',
  'rejected',
]);

export const notificationChannel = pgEnum('app_notification_channel', [
  'push',
  'email',
  'wa',
  'sms',
  'inapp',
]);

export const drCr = pgEnum('app_dr_cr', ['DR', 'CR']);

// Sprint 01 — masters
export const itemType = pgEnum('app_item_type', ['product', 'service']);

export const businessUnit = pgEnum('app_business_unit', ['DESIGN', 'EMS', 'CONSULTING']);

export const tdsSection = pgEnum('app_tds_section', [
  '194C',
  '194J',
  '194Q',
  '194I',
  '194H',
  '194O',
  'none',
]);

export const erpSyncStatus = pgEnum('app_erp_sync_status', [
  'pending',
  'syncing',
  'synced',
  'failed',
]);

export const erpEntityKind = pgEnum('app_erp_entity_kind', [
  'customer',
  'supplier',
  'item',
  'organization',
  'contact',
]);

// Sprint 05 — Inventory
export const appStockMovementKind = pgEnum('app_stock_movement_kind', [
  'purchase',
  'sale',
  'adjustment',
  'opening',
  'build_consume',
]);

// Inventory Phase 0 — locations (physical "store" + non-physical "virtual").
export const appWarehouseKind = pgEnum('app_warehouse_kind', ['store', 'virtual']);

// Sprint 03 — procurement & AP
export const poStatus = pgEnum('app_po_status', [
  'draft',
  'sent',
  'approved',
  'partially_received',
  'received',
  'cancelled',
]);

export const vendorBillStatus = pgEnum('app_vendor_bill_status', [
  'draft',
  'submitted',
  'paid',
  'partially_paid',
  'overdue',
  'cancelled',
]);

export const bankStatementStatus = pgEnum('app_bank_statement_status', [
  'pending',
  'reconciled',
  'unmatched',
]);

export const paymentMode = pgEnum('app_payment_mode', ['bank_transfer', 'cheque', 'upi', 'cash']);

// Sprint 02 — sales document flow
export const salesDocType = pgEnum('app_sales_doc_type', [
  'quotation',
  'proforma',
  'tax_invoice',
  'credit_note',
  'debit_note',
]);

export const salesDocStatus = pgEnum('app_sales_doc_status', [
  'draft',
  'sent',
  'accepted',
  'rejected',
  'expired',
  'advance_received',
  'submitted',
  'cancelled',
]);

export const placeOfSupplyKind = pgEnum('app_pos_kind', [
  'intra_state',
  'inter_state',
  'export_with_lut',
  'export_with_igst',
  'sez',
]);

// ---------- NextAuth adapter tables ----------

export const users = pgTable('user', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name'),
  email: text('email').notNull().unique(),
  emailVerified: timestamp('emailVerified', { mode: 'date' }),
  image: text('image'),
  role: appRole('role').notNull().default('engineer'),
  orgId: uuid('org_id').references(() => appOrg.id, { onDelete: 'set null' }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  totpSecret: text('totp_secret'),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
});

export const accounts = pgTable(
  'account',
  {
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    provider: text('provider').notNull(),
    providerAccountId: text('providerAccountId').notNull(),
    refresh_token: text('refresh_token'),
    access_token: text('access_token'),
    expires_at: integer('expires_at'),
    token_type: text('token_type'),
    scope: text('scope'),
    id_token: text('id_token'),
    session_state: text('session_state'),
  },
  (t) => ({ pk: primaryKey({ columns: [t.provider, t.providerAccountId] }) }),
);

export const sessions = pgTable('session', {
  sessionToken: text('sessionToken').primaryKey(),
  userId: text('userId')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expires: timestamp('expires', { mode: 'date' }).notNull(),
});

export const verificationTokens = pgTable(
  'verificationToken',
  {
    identifier: text('identifier').notNull(),
    token: text('token').notNull(),
    expires: timestamp('expires', { mode: 'date' }).notNull(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.identifier, t.token] }) }),
);

// ---------- Caropet domain tables ----------

export const appOrg = pgTable('app_org', {
  id: uuid('id').primaryKey().defaultRandom(),
  legalName: varchar('legal_name', { length: 255 }).notNull(),
  tradeName: varchar('trade_name', { length: 255 }),
  cin: varchar('cin', { length: 32 }),
  pan: varchar('pan', { length: 16 }),
  gstin: varchar('gstin', { length: 16 }),
  config: jsonb('config').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const appOrgConfigOverride = pgTable('app_org_config_override', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id, { onDelete: 'cascade' }),
  patch: jsonb('patch').notNull(),
  changedBy: text('changed_by').references(() => users.id),
  changedAt: timestamp('changed_at').notNull().defaultNow(),
  reason: text('reason'),
});

export const appProject = pgTable('app_project', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull(),
  customerRef: varchar('customer_ref', { length: 255 }),
  // Client linkage: the customer org this project belongs to. Drives portal
  // scoping (a logged-in client sees only projects for their organization).
  // The database additionally enforces (org_id, organization_id) tenant
  // membership in migration 0035; Drizzle's single-column reference remains
  // here for relation inference.
  organizationId: uuid('organization_id').references(() => appOrganization.id),
  description: text('description'),
  type: projectType('type').notNull(),
  status: projectStatus('status').notNull().default('draft'),
  billingMode: billingMode('billing_mode').notNull(),
  currency: varchar('currency', { length: 3 }).notNull().default('INR'),
  // Headline % shown to the client; recomputed from milestones on each change.
  percentComplete: integer('percent_complete').notNull().default(0),
  // Whether the project (and its visible milestones/deliverables) appears in the
  // client transparency portal. Off by default so drafts stay internal.
  clientVisible: boolean('client_visible').notNull().default(false),
  ownerUserId: text('owner_user_id').references(() => users.id),
  startDate: timestamp('start_date', { mode: 'date' }),
  endDate: timestamp('end_date', { mode: 'date' }),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

/** A tamper-evident issuance record. The public verification code is random,
 * non-sequential and deliberately separate from the human-readable number. */
export const appCertificate = pgTable(
  'app_certificate',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    projectId: uuid('project_id').references(() => appProject.id, { onDelete: 'set null' }),
    certificateNumber: varchar('certificate_number', { length: 64 }).notNull(),
    verificationCode: varchar('verification_code', { length: 64 }).notNull(),
    recipientName: varchar('recipient_name', { length: 255 }).notNull(),
    recipientEmail: varchar('recipient_email', { length: 320 }),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    issuedAt: timestamp('issued_at', { mode: 'date' }).notNull().defaultNow(),
    validUntil: timestamp('valid_until', { mode: 'date' }),
    status: varchar('status', { length: 16 }).notNull().default('active'),
    revokedAt: timestamp('revoked_at', { mode: 'date' }),
    revokedReason: text('revoked_reason'),
    issuedBy: text('issued_by').references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    numberUnique: uniqueIndex('app_certificate_number_uq').on(t.certificateNumber),
    codeUnique: uniqueIndex('app_certificate_verification_code_uq').on(t.verificationCode),
    orgStatus: index('app_certificate_org_status_idx').on(t.orgId, t.status),
  }),
);

/**
 * Project milestone / phase. `status` is a varchar lifecycle:
 * planned → in_progress → completed (or blocked). Completing a client-visible
 * milestone fires the client notification fan-out (email + push + in-app).
 */
export const appProjectMilestone = pgTable('app_project_milestone', {
  id: uuid('id').primaryKey().defaultRandom(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => appProject.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0),
  dueDate: timestamp('due_date', { mode: 'date' }),
  // Original committed due date — set once when a due date is first given, then
  // preserved across reschedules so the portal/Gantt can show an honest slip.
  baselineDueDate: timestamp('baseline_due_date', { mode: 'date' }),
  billingAmount: decimal('billing_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  status: varchar('status', { length: 32 }).notNull().default('planned'),
  // Whether this milestone is shown to the client in the portal timeline.
  clientVisible: boolean('client_visible').notNull().default(true),
  completedAt: timestamp('completed_at', { mode: 'date' }),
  invoiceRef: varchar('invoice_ref', { length: 64 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const appBomVersion = pgTable('app_bom_version', {
  id: uuid('id').primaryKey().defaultRandom(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => appProject.id, { onDelete: 'cascade' }),
  version: varchar('version', { length: 32 }).notNull(),
  kind: bomKind('kind').notNull(),
  revision: integer('revision').notNull().default(1),
  parentVersionId: uuid('parent_version_id'),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const appBomLine = pgTable('app_bom_line', {
  id: uuid('id').primaryKey().defaultRandom(),
  versionId: uuid('version_id')
    .notNull()
    .references(() => appBomVersion.id, { onDelete: 'cascade' }),
  // BOM Phase 1a (migration 0019) — optional link to a stocked inventory item.
  // Nullable: a line may reference an app_item OR stay a free-text MPN placeholder.
  itemId: uuid('item_id').references(() => appItem.id),
  refDes: varchar('ref_des', { length: 64 }),
  mpn: varchar('mpn', { length: 128 }),
  manufacturer: varchar('manufacturer', { length: 128 }),
  description: text('description'),
  qty: decimal('qty', { precision: 12, scale: 4 }).notNull(),
  unitCost: decimal('unit_cost', { precision: 14, scale: 4 }),
  currency: varchar('currency', { length: 3 }).default('INR'),
  alternates: jsonb('alternates'),
  hsnSac: varchar('hsn_sac', { length: 16 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const appTimeEntry = pgTable('app_time_entry', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  projectId: uuid('project_id')
    .notNull()
    .references(() => appProject.id),
  activity: varchar('activity', { length: 64 }).notNull(),
  hours: decimal('hours', { precision: 6, scale: 2 }).notNull(),
  date: timestamp('date', { mode: 'date' }).notNull(),
  billable: boolean('billable').notNull().default(true),
  notes: text('notes'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

/**
 * FP&A Phase 2 (migration 0021) — labour cost rate per role, used to value
 * time entries when computing project & customer profitability. One row per
 * (org, role).
 */
export const appLaborRate = pgTable(
  'app_labor_rate',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    role: appRole('role').notNull(),
    costRate: decimal('cost_rate', { precision: 14, scale: 2 }).notNull().default('0'),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    orgRoleUq: uniqueIndex('app_labor_rate_org_role_uq').on(t.orgId, t.role),
  }),
);

/**
 * FP&A Phase 3 — annual budget per (fiscal year, category). Powers the
 * Budget-vs-Actual variance view on /finance; actuals are read live from the
 * ledger and the variance is computed in the query layer, never stored. The
 * `period` and `business_unit` columns leave room for monthly / per-BU budgets
 * later without another migration.
 */
export const appBudget = pgTable(
  'app_budget',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    fy: varchar('fy', { length: 7 }).notNull(),
    period: varchar('period', { length: 7 }).notNull().default('annual'),
    category: varchar('category', { length: 48 }).notNull(),
    businessUnit: businessUnit('business_unit'),
    amount: decimal('amount', { precision: 14, scale: 2 }).notNull().default('0'),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    orgFyPeriodCatUq: uniqueIndex('app_budget_org_fy_period_cat_uq').on(
      t.orgId,
      t.fy,
      t.period,
      t.category,
    ),
  }),
);

/**
 * FP&A Phase 4 — driver-based scenario assumptions. One row = one
 * (driver, scenario) value, e.g. ('bill_rate', 'best'). The per-scenario
 * probability weight is the reserved driver 'probability'. Powers the
 * Base/Best/Worst toggle, probability-weighted expected value, unit economics
 * and contribution-margin break-even on /finance — outputs are computed in the
 * query layer, never stored.
 */
export const appForecastAssumption = pgTable(
  'app_forecast_assumption',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    driver: varchar('driver', { length: 48 }).notNull(),
    scenario: varchar('scenario', { length: 8 }).notNull(),
    value: decimal('value', { precision: 18, scale: 4 }).notNull().default('0'),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    orgDriverScnUq: uniqueIndex('app_forecast_assumption_org_driver_scn_uq').on(
      t.orgId,
      t.driver,
      t.scenario,
    ),
  }),
);

export const appExpense = pgTable('app_expense', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  projectId: uuid('project_id').references(() => appProject.id),
  amount: decimal('amount', { precision: 14, scale: 2 }).notNull(),
  currency: varchar('currency', { length: 3 }).notNull().default('INR'),
  receiptUrl: text('receipt_url'),
  description: text('description'),
  status: varchar('status', { length: 32 }).notNull().default('submitted'),
  reimbursable: boolean('reimbursable').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  // Expense Management (migration 0027) — additive
  orgId: uuid('org_id').references(() => appOrg.id),
  /** 'reimbursement' (out-of-pocket → repaid) | 'petty_cash' (cash float / hand bill). */
  kind: varchar('kind', { length: 16 }).notNull().default('reimbursement'),
  category: varchar('category', { length: 48 }),
  expenseDate: date('expense_date'),
  merchant: varchar('merchant', { length: 255 }),
  /** Supplier GSTIN — required (with a tax invoice) to claim input credit. */
  gstin: varchar('gstin', { length: 16 }),
  gstAmount: decimal('gst_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  /** Whether the GST on this expense is claimable as ITC (not a Section 17(5) block). */
  itcEligible: boolean('itc_eligible').notNull().default(false),
  /** True = proper tax invoice (GSTIN/HSN); false = hand bill (kachha) — no ITC. */
  isTaxInvoice: boolean('is_tax_invoice').notNull().default(false),
  paymentMethod: varchar('payment_method', { length: 24 }),
  billable: boolean('billable').notNull().default(false),
  approverId: text('approver_id').references(() => users.id),
  decidedAt: timestamp('decided_at'),
  decisionNote: text('decision_note'),
  paidAt: timestamp('paid_at'),
  paymentRef: varchar('payment_ref', { length: 128 }),
});

/**
 * Fixed-asset register (migration 0028). Capitalised assets with Schedule II
 * depreciation computed in the query layer (WDV or SLM). Feeds the balance
 * sheet (net block) and a depreciation expense view.
 */
export const appFixedAsset = pgTable(
  'app_fixed_asset',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    name: varchar('name', { length: 255 }).notNull(),
    category: varchar('category', { length: 48 }).notNull(),
    acquisitionDate: date('acquisition_date').notNull(),
    cost: decimal('cost', { precision: 14, scale: 2 }).notNull(),
    salvageValue: decimal('salvage_value', { precision: 14, scale: 2 }).notNull().default('0'),
    usefulLifeYears: decimal('useful_life_years', { precision: 5, scale: 2 }).notNull(),
    /** 'wdv' (written-down value, declining) | 'slm' (straight-line). */
    method: varchar('method', { length: 8 }).notNull().default('wdv'),
    disposed: boolean('disposed').notNull().default(false),
    disposalDate: date('disposal_date'),
    disposalValue: decimal('disposal_value', { precision: 14, scale: 2 }),
    notes: text('notes'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    orgIdx: index('app_fixed_asset_org_idx').on(t.orgId, t.disposed),
  }),
);

/**
 * Manual journal entries (migration 0029). The general ledger is mostly
 * auto-posted from subledger documents by the posting-rules engine; these hold
 * the manual adjusting / accrual / reclass entries booked directly against
 * chart-of-account codes. Each entry has ≥2 balanced lines (Σ debit = Σ credit).
 */
export const appJournalEntry = pgTable(
  'app_journal_entry',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    entryDate: date('entry_date').notNull(),
    narration: text('narration'),
    source: varchar('source', { length: 32 }).notNull().default('manual'),
    reference: varchar('reference', { length: 64 }),
    createdBy: text('created_by').references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => ({
    orgIdx: index('app_journal_entry_org_idx').on(t.orgId, t.entryDate),
  }),
);

export const appJournalLine = pgTable(
  'app_journal_line',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    entryId: uuid('entry_id')
      .notNull()
      .references(() => appJournalEntry.id, { onDelete: 'cascade' }),
    accountCode: varchar('account_code', { length: 8 }).notNull(),
    debit: decimal('debit', { precision: 14, scale: 2 }).notNull().default('0'),
    credit: decimal('credit', { precision: 14, scale: 2 }).notNull().default('0'),
    narration: text('narration'),
  },
  (t) => ({
    entryIdx: index('app_journal_line_entry_idx').on(t.entryId),
  }),
);

/**
 * GST electronic-ledger snapshots (migration 0030) — the GST-portal position
 * (Cash / Credit / Liability balances by tax head) imported from the portal's
 * "Ledger Details" .xlsx export, since the portal API is unavailable. The
 * `balances` JSON holds the full per-ledger × per-head breakdown.
 */
export const appGstLedgerSnapshot = pgTable(
  'app_gst_ledger_snapshot',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    asOf: date('as_of').notNull(),
    gstin: varchar('gstin', { length: 16 }),
    source: varchar('source', { length: 24 }).notNull().default('portal_xls'),
    fileName: varchar('file_name', { length: 255 }),
    cashBalance: decimal('cash_balance', { precision: 14, scale: 2 }).notNull().default('0'),
    creditBalance: decimal('credit_balance', { precision: 14, scale: 2 }).notNull().default('0'),
    liabilityBalance: decimal('liability_balance', { precision: 14, scale: 2 })
      .notNull()
      .default('0'),
    balances: jsonb('balances').notNull(),
    note: text('note'),
    uploadedBy: text('uploaded_by').references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => ({
    orgIdx: index('app_gst_ledger_snapshot_org_idx').on(t.orgId, t.asOf),
  }),
);

/**
 * Peer kudos (migration 0031) — a teammate recognises another's work. Drives the
 * kudos wall and a small XP bonus to the recipient (gamification, Relatedness).
 */
export const appKudos = pgTable(
  'app_kudos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    fromUserId: text('from_user_id')
      .notNull()
      .references(() => users.id),
    toUserId: text('to_user_id')
      .notNull()
      .references(() => users.id),
    message: text('message'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => ({
    toIdx: index('app_kudos_to_idx').on(t.toUserId, t.createdAt),
    orgIdx: index('app_kudos_org_idx').on(t.orgId, t.createdAt),
  }),
);

/**
 * Points-event ledger (migration 0031) — append-only store for the stored XP
 * awards that can't be derived (surprise/manual bonuses, quest claims). Derived
 * XP stays derived; total XP = derived + SUM(points) here.
 */
export const appPointsEvent = pgTable(
  'app_points_event',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    kind: varchar('kind', { length: 32 }).notNull().default('bonus'),
    points: integer('points').notNull().default(0),
    reference: varchar('reference', { length: 128 }),
    note: text('note'),
    season: varchar('season', { length: 16 }),
    occurredAt: timestamp('occurred_at').notNull().defaultNow(),
    createdBy: text('created_by').references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index('app_points_event_user_idx').on(t.userId),
    orgIdx: index('app_points_event_org_idx').on(t.orgId, t.occurredAt),
  }),
);

export const appApproval = pgTable('app_approval', {
  id: uuid('id').primaryKey().defaultRandom(),
  entityType: varchar('entity_type', { length: 64 }).notNull(),
  entityId: varchar('entity_id', { length: 128 }).notNull(),
  amount: decimal('amount', { precision: 14, scale: 2 }),
  requestedBy: text('requested_by')
    .notNull()
    .references(() => users.id),
  approverId: text('approver_id').references(() => users.id),
  decision: approvalDecision('decision').notNull().default('pending'),
  decidedAt: timestamp('decided_at'),
  reason: text('reason'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const appPushSubscription = pgTable('app_push_subscription', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  authKey: text('auth_key').notNull(),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at'),
});

export const appNotification = pgTable('app_notification', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  channel: notificationChannel('channel').notNull(),
  payload: jsonb('payload').notNull(),
  sentAt: timestamp('sent_at'),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const appAuditLog = pgTable('app_audit_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').references(() => appOrg.id),
  userId: text('user_id').references(() => users.id),
  action: varchar('action', { length: 128 }).notNull(),
  entityType: varchar('entity_type', { length: 64 }),
  entityId: varchar('entity_id', { length: 128 }),
  metadata: jsonb('metadata'),
  beforeJson: jsonb('before_json'),
  afterJson: jsonb('after_json'),
  ip: varchar('ip', { length: 64 }),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const appOpeningBalance = pgTable('app_opening_balance', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  fy: varchar('fy', { length: 16 }).notNull(),
  accountCode: varchar('account_code', { length: 64 }).notNull(),
  accountName: varchar('account_name', { length: 255 }).notNull(),
  drCr: drCr('dr_cr').notNull(),
  amount: decimal('amount', { precision: 14, scale: 2 }).notNull(),
  source: varchar('source', { length: 64 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const appOtpToken = pgTable('app_otp_token', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).notNull(),
  /** Separates staff sign-in tokens from customer payment authorization. */
  purpose: varchar('purpose', { length: 32 }).notNull().default('login'),
  /** Present only for a customer-payment OTP; binds it to one sales document. */
  salesDocId: uuid('sales_doc_id').references(() => appSalesDoc.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  consumedAt: timestamp('consumed_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ---------- Sprint 01 — Masters ----------

/**
 * Organization — the external legal/billable entity (customer and/or supplier).
 * Holds tax identity, addresses, place of supply, role flags, and the
 * customer-specific and supplier-specific term groups. A company that is both a
 * customer and a supplier is a single row with both flags set.
 */
export const appOrganization = pgTable('app_organization', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  legalName: varchar('legal_name', { length: 255 }).notNull(),
  tradeName: varchar('trade_name', { length: 255 }),
  gstin: varchar('gstin', { length: 16 }),
  pan: varchar('pan', { length: 16 }),
  billingAddress: jsonb('billing_address').notNull(),
  shippingAddress: jsonb('shipping_address'),
  placeOfSupplyStateCode: varchar('place_of_supply_state_code', { length: 4 }),
  isCustomer: boolean('is_customer').notNull().default(false),
  isSupplier: boolean('is_supplier').notNull().default(false),
  // customer terms
  creditLimit: decimal('credit_limit', { precision: 14, scale: 2 }).notNull().default('0'),
  paymentTermsDays: integer('payment_terms_days').notNull().default(30),
  // supplier terms
  msme: boolean('msme').notNull().default(false),
  udyamRegistration: varchar('udyam_registration', { length: 32 }),
  defaultTdsSection: tdsSection('default_tds_section').notNull().default('none'),
  supplierPaymentTermsDays: integer('supplier_payment_terms_days').notNull().default(45),
  bankAccountName: varchar('bank_account_name', { length: 255 }),
  bankAccountNumber: varchar('bank_account_number', { length: 32 }),
  bankIfsc: varchar('bank_ifsc', { length: 16 }),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  erpExternalId: varchar('erp_external_id', { length: 64 }),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

/**
 * Contact — a person inside an organization. Notifications go to the org's
 * primary contact (isPrimary = true). The portal resolves a logged-in client
 * by matching session email to a contact's email.
 */
export const appContact = pgTable('app_contact', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => appOrganization.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }),
  phone: varchar('phone', { length: 32 }),
  designation: varchar('designation', { length: 128 }),
  isPrimary: boolean('is_primary').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

/**
 * Item / service master (mirrors Frappe `tabItem`).
 * `code` is the ERPNext item_code; auto-derived from name slug if blank.
 */
export const appItem = pgTable(
  'app_item',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    code: varchar('code', { length: 64 }).notNull().unique(),
    // `text` (not varchar(255)): large imports carry parsed descriptions longer
    // than 255 chars. See migration 0009_item_name_text.sql.
    name: text('name').notNull(),
    /** Grouping key: lowercase canonical form of `name` (e.g. "resistor 10k"). */
    normalizedName: varchar('normalized_name', { length: 255 }),
    type: itemType('type').notNull(),
    hsnSac: varchar('hsn_sac', { length: 16 }).notNull(),
    defaultRate: decimal('default_rate', { precision: 14, scale: 2 }).notNull().default('0'),
    gstRate: decimal('gst_rate', { precision: 5, scale: 2 }).notNull().default('18'),
    businessUnit: businessUnit('business_unit').notNull(),
    description: text('description'),
    // Inventory Phase 0 — unit of measure + valuation method (additive defaults).
    uom: varchar('uom', { length: 16 }).notNull().default('Nos'),
    valuationMethod: varchar('valuation_method', { length: 16 }).notNull().default('moving_avg'),
    // Inventory Phase 1 — reorder thresholds (nullable; null = not tracked).
    reorderPoint: decimal('reorder_point', { precision: 14, scale: 3 }),
    reorderQty: decimal('reorder_qty', { precision: 14, scale: 3 }),
    /** Reference-only list of manufacturer part numbers seen for this item. */
    mpnRefs: jsonb('mpn_refs')
      .$type<{ mpn: string; manufacturer: string | null; seenAt: string }[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    isActive: boolean('is_active').notNull().default(true),
    erpExternalId: varchar('erp_external_id', { length: 64 }),
    createdBy: text('created_by').references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    normalizedNameUq: uniqueIndex('app_item_org_normalized_name_uq')
      .on(t.orgId, t.normalizedName)
      .where(sql`${t.normalizedName} IS NOT NULL`),
  }),
);

/**
 * ERP sync queue — persisted intent to push masters to Frappe Cloud.
 * For Sprint 01 the worker is a stub that logs the payload to app_audit_log
 * and marks the row 'synced'. Real Frappe REST sync wires up in SPRINT_03+.
 */
export const appErpSyncQueue = pgTable('app_erp_sync_queue', {
  id: uuid('id').primaryKey().defaultRandom(),
  entityKind: erpEntityKind('entity_kind').notNull(),
  entityId: uuid('entity_id').notNull(),
  payload: jsonb('payload').notNull(),
  status: erpSyncStatus('status').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  syncedExternalId: varchar('synced_external_id', { length: 64 }),
  enqueuedAt: timestamp('enqueued_at').notNull().defaultNow(),
  syncedAt: timestamp('synced_at'),
});

// ---------- Sprint 02 — Sales document flow ----------

/**
 * Unified sales-doc table. `type` discriminator covers quotation, proforma,
 * tax_invoice, credit_note, debit_note. `parentDocId` is the soft-FK chain:
 *   quotation -> proforma -> tax_invoice (-> credit/debit notes against tax_invoice).
 * customerSnapshot is the customer master frozen at issuance — invoices stay
 * legally consistent even when the customer master later changes.
 */
export const appSalesDoc = pgTable('app_sales_doc', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  type: salesDocType('type').notNull(),
  docNumber: varchar('doc_number', { length: 32 }).notNull(),
  fy: varchar('fy', { length: 7 }).notNull(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => appOrganization.id),
  contactId: uuid('contact_id')
    .notNull()
    .references(() => appContact.id),
  customerSnapshot: jsonb('customer_snapshot').notNull(),
  docDate: timestamp('doc_date', { mode: 'date' }).notNull().defaultNow(),
  validUntil: timestamp('valid_until', { mode: 'date' }),
  placeOfSupplyStateCode: varchar('place_of_supply_state_code', { length: 4 }).notNull(),
  placeOfSupplyKind: placeOfSupplyKind('place_of_supply_kind').notNull(),
  subtotal: decimal('subtotal', { precision: 14, scale: 2 }).notNull().default('0'),
  cgst: decimal('cgst', { precision: 14, scale: 2 }).notNull().default('0'),
  sgst: decimal('sgst', { precision: 14, scale: 2 }).notNull().default('0'),
  igst: decimal('igst', { precision: 14, scale: 2 }).notNull().default('0'),
  total: decimal('total', { precision: 14, scale: 2 }).notNull().default('0'),
  amountInWords: text('amount_in_words'),
  status: salesDocStatus('status').notNull().default('draft'),
  notes: text('notes'),
  irn: varchar('irn', { length: 64 }),
  ackNumber: varchar('ack_number', { length: 32 }),
  ackDate: timestamp('ack_date'),
  signedQrPayload: text('signed_qr_payload'),
  irnPending: boolean('irn_pending').notNull().default(false),
  irnRetryCount: integer('irn_retry_count').notNull().default(0),
  irnNextRetryAt: timestamp('irn_next_retry_at'),
  irnLastError: text('irn_last_error'),
  /** Soft FK to another app_sales_doc.id; conversion chain */
  parentDocId: uuid('parent_doc_id'),
  erpExternalId: varchar('erp_external_id', { length: 64 }),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const appSalesDocLine = pgTable('app_sales_doc_line', {
  id: uuid('id').primaryKey().defaultRandom(),
  docId: uuid('doc_id')
    .notNull()
    .references(() => appSalesDoc.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id').references(() => appItem.id),
  itemCode: varchar('item_code', { length: 64 }),
  description: text('description').notNull(),
  hsnSac: varchar('hsn_sac', { length: 16 }).notNull(),
  qty: decimal('qty', { precision: 12, scale: 3 }).notNull(),
  unitRate: decimal('unit_rate', { precision: 14, scale: 2 }).notNull(),
  taxableValue: decimal('taxable_value', { precision: 14, scale: 2 }).notNull(),
  gstRate: decimal('gst_rate', { precision: 5, scale: 2 }).notNull(),
  cgstAmount: decimal('cgst_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  sgstAmount: decimal('sgst_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  igstAmount: decimal('igst_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  lineTotal: decimal('line_total', { precision: 14, scale: 2 }).notNull(),
  position: integer('position').notNull().default(1),
});

/**
 * Atomic per-org-per-FY-per-docType counter for document numbering.
 * Allocation pattern: BEGIN; SELECT FOR UPDATE; UPDATE next_seq + 1; COMMIT.
 * Composite primary key ensures one row per (org, doc_type, fy).
 */
export const appDocumentSequence = pgTable(
  'app_document_sequence',
  {
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    docType: varchar('doc_type', { length: 20 }).notNull(),
    fy: varchar('fy', { length: 7 }).notNull(),
    // Client-scoped numbering key. The client_code is the 2-letter initials that
    // appear in the number (so the series stays unique); non client-scoped doc
    // types carry sentinels (client_code = '', period_month = 0) so the primary
    // key — which cannot contain NULLs — stays valid.
    clientCode: varchar('client_code', { length: 8 }).notNull().default(''),
    periodMonth: integer('period_month').notNull().default(0),
    prefix: varchar('prefix', { length: 10 }).notNull(),
    nextSeq: integer('next_seq').notNull().default(1),
    padding: integer('padding').notNull().default(4),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.orgId, t.docType, t.fy, t.clientCode, t.periodMonth] }),
  }),
);

// ---------- Sprint 03 — Purchase Orders ----------

export const appPurchaseOrder = pgTable('app_purchase_order', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  docNumber: varchar('doc_number', { length: 32 }).notNull(),
  fy: varchar('fy', { length: 7 }).notNull(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => appOrganization.id),
  contactId: uuid('contact_id').references(() => appContact.id),
  supplierSnapshot: jsonb('supplier_snapshot').notNull(),
  docDate: timestamp('doc_date', { mode: 'date' }).notNull().defaultNow(),
  expectedDeliveryDate: timestamp('expected_delivery_date', { mode: 'date' }),
  subtotal: decimal('subtotal', { precision: 14, scale: 2 }).notNull().default('0'),
  cgst: decimal('cgst', { precision: 14, scale: 2 }).notNull().default('0'),
  sgst: decimal('sgst', { precision: 14, scale: 2 }).notNull().default('0'),
  igst: decimal('igst', { precision: 14, scale: 2 }).notNull().default('0'),
  total: decimal('total', { precision: 14, scale: 2 }).notNull().default('0'),
  status: poStatus('status').notNull().default('draft'),
  notes: text('notes'),
  approvalId: uuid('approval_id').references(() => appApproval.id),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const appPurchaseOrderLine = pgTable('app_purchase_order_line', {
  id: uuid('id').primaryKey().defaultRandom(),
  poId: uuid('po_id')
    .notNull()
    .references(() => appPurchaseOrder.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id').references(() => appItem.id),
  description: text('description').notNull(),
  hsnSac: varchar('hsn_sac', { length: 16 }).notNull(),
  qty: decimal('qty', { precision: 12, scale: 3 }).notNull(),
  // Cumulative quantity received across all GRNs against this line. Drives the
  // PO's partially_received → received transition and the receive form's
  // remaining-qty default.
  receivedQty: decimal('received_qty', { precision: 12, scale: 3 }).notNull().default('0'),
  unitRate: decimal('unit_rate', { precision: 14, scale: 2 }).notNull(),
  taxableValue: decimal('taxable_value', { precision: 14, scale: 2 }).notNull(),
  gstRate: decimal('gst_rate', { precision: 5, scale: 2 }).notNull(),
  cgstAmount: decimal('cgst_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  sgstAmount: decimal('sgst_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  igstAmount: decimal('igst_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  lineTotal: decimal('line_total', { precision: 14, scale: 2 }).notNull(),
  position: integer('position').notNull().default(1),
});

// ---------- Sprint 03 — Vendor Bills (AP) ----------

export const appVendorBill = pgTable('app_vendor_bill', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  billNumber: varchar('bill_number', { length: 64 }).notNull(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => appOrganization.id),
  contactId: uuid('contact_id').references(() => appContact.id),
  supplierSnapshot: jsonb('supplier_snapshot').notNull(),
  billDate: timestamp('bill_date', { mode: 'date' }).notNull(),
  dueDate: timestamp('due_date', { mode: 'date' }).notNull(),
  poId: uuid('po_id').references(() => appPurchaseOrder.id),
  subtotal: decimal('subtotal', { precision: 14, scale: 2 }).notNull().default('0'),
  cgst: decimal('cgst', { precision: 14, scale: 2 }).notNull().default('0'),
  sgst: decimal('sgst', { precision: 14, scale: 2 }).notNull().default('0'),
  igst: decimal('igst', { precision: 14, scale: 2 }).notNull().default('0'),
  tdsAmount: decimal('tds_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  total: decimal('total', { precision: 14, scale: 2 }).notNull().default('0'),
  paidAmount: decimal('paid_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  status: vendorBillStatus('status').notNull().default('draft'),
  gstr2bMatched: boolean('gstr2b_matched').notNull().default(false),
  notes: text('notes'),
  attachmentPath: varchar('attachment_path', { length: 255 }),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const appVendorBillLine = pgTable('app_vendor_bill_line', {
  id: uuid('id').primaryKey().defaultRandom(),
  billId: uuid('bill_id')
    .notNull()
    .references(() => appVendorBill.id, { onDelete: 'cascade' }),
  description: text('description').notNull(),
  hsnSac: varchar('hsn_sac', { length: 16 }).notNull(),
  qty: decimal('qty', { precision: 12, scale: 3 }).notNull(),
  unitRate: decimal('unit_rate', { precision: 14, scale: 2 }).notNull(),
  taxableValue: decimal('taxable_value', { precision: 14, scale: 2 }).notNull(),
  gstRate: decimal('gst_rate', { precision: 5, scale: 2 }).notNull(),
  cgstAmount: decimal('cgst_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  sgstAmount: decimal('sgst_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  igstAmount: decimal('igst_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  lineTotal: decimal('line_total', { precision: 14, scale: 2 }).notNull(),
  position: integer('position').notNull().default(1),
});

// ---------- Sprint 03 — Bank Reconciliation ----------

export const appBankStatement = pgTable('app_bank_statement', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  accountName: varchar('account_name', { length: 128 }).notNull(),
  statementDate: timestamp('statement_date', { mode: 'date' }).notNull(),
  openingBalance: decimal('opening_balance', { precision: 14, scale: 2 }).notNull().default('0'),
  closingBalance: decimal('closing_balance', { precision: 14, scale: 2 }).notNull().default('0'),
  uploadedBy: text('uploaded_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const appBankStatementLine = pgTable('app_bank_statement_line', {
  id: uuid('id').primaryKey().defaultRandom(),
  statementId: uuid('statement_id')
    .notNull()
    .references(() => appBankStatement.id, { onDelete: 'cascade' }),
  txnDate: timestamp('txn_date', { mode: 'date' }).notNull(),
  description: text('description').notNull(),
  reference: text('reference'),
  debitAmount: decimal('debit_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  creditAmount: decimal('credit_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  balance: decimal('balance', { precision: 14, scale: 2 }).notNull().default('0'),
  status: bankStatementStatus('status').notNull().default('pending'),
  ledgerEntryRef: varchar('ledger_entry_ref', { length: 128 }),
  position: integer('position').notNull().default(1),
});

// ---------- Sprint 04 — Payments ----------

export const appCustomerPayment = pgTable('app_customer_payment', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  paymentDate: timestamp('payment_date', { mode: 'date' }).notNull(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => appOrganization.id),
  salesDocId: uuid('sales_doc_id').references(() => appSalesDoc.id),
  razorpayPaymentId: varchar('razorpay_payment_id', { length: 64 }),
  razorpayOrderId: varchar('razorpay_order_id', { length: 64 }),
  amount: decimal('amount', { precision: 14, scale: 2 }).notNull(),
  currency: varchar('currency', { length: 3 }).notNull().default('INR'),
  paymentMethod: varchar('payment_method', { length: 64 }),
  notes: text('notes'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const appPayment = pgTable('app_payment', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  paymentDate: timestamp('payment_date', { mode: 'date' }).notNull(),
  paymentMode: paymentMode('payment_mode').notNull(),
  referenceNumber: varchar('reference_number', { length: 64 }),
  vendorBillId: uuid('vendor_bill_id').references(() => appVendorBill.id),
  organizationId: uuid('organization_id').references(() => appOrganization.id),
  grossAmount: decimal('gross_amount', { precision: 14, scale: 2 }).notNull(),
  tdsSection: tdsSection('tds_section').notNull().default('none'),
  tdsRate: decimal('tds_rate', { precision: 5, scale: 2 }).notNull().default('0'),
  tdsAmount: decimal('tds_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  netAmount: decimal('net_amount', { precision: 14, scale: 2 }).notNull(),
  notes: text('notes'),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ---------- Sprint 05 — Inventory / Stock movement ledger ----------

/**
 * Each row is one signed stock movement.
 * qty > 0 = stock in (purchase, opening, adjustment+).
 * qty < 0 = stock out (sale, build_consume, adjustment−).
 */
export const appStockMovement = pgTable('app_stock_movement', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  itemId: uuid('item_id')
    .notNull()
    .references(() => appItem.id),
  qty: decimal('qty', { precision: 14, scale: 3 }).notNull(),
  kind: appStockMovementKind('kind').notNull(),
  unitCost: decimal('unit_cost', { precision: 14, scale: 2 }),
  // Inventory Phase 0 — physical location the signed qty applies to. Nullable
  // (backfilled to the org's MAIN store by migration 0016); a forward ref to
  // appWarehouse defined just below.
  locationId: uuid('location_id').references(() => appWarehouse.id),
  refType: varchar('ref_type', { length: 32 }),
  refId: uuid('ref_id'),
  note: text('note'),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

/**
 * Inventory Phase 0 — stock locations (hierarchical). `store` rows are physical
 * warehouses/bins; `virtual` rows (SUPPLIER, CUSTOMER, PRODUCTION, LOSS,
 * OPENING) are non-physical counterparties so receipts/scrap/counts are uniform
 * moves. Seeded per-org by migration 0016.
 */
export const appWarehouse = pgTable(
  'app_warehouse',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    code: varchar('code', { length: 64 }).notNull(),
    name: text('name').notNull(),
    kind: appWarehouseKind('kind').notNull().default('store'),
    parentId: uuid('parent_id'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => ({
    orgCodeUq: uniqueIndex('app_warehouse_org_code_uq').on(t.orgId, t.code),
  }),
);

/**
 * Inventory Phase 0 — denormalized per-(item, location) balance cache. The
 * ledger (app_stock_movement) is the source of truth; this is a fast read cache
 * that is fully rebuildable from it. `available = on_hand - reserved`.
 */
export const appStockBin = pgTable(
  'app_stock_bin',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    itemId: uuid('item_id')
      .notNull()
      .references(() => appItem.id),
    locationId: uuid('location_id')
      .notNull()
      .references(() => appWarehouse.id),
    onHand: decimal('on_hand', { precision: 14, scale: 3 }).notNull().default('0'),
    reserved: decimal('reserved', { precision: 14, scale: 3 }).notNull().default('0'),
    valuationRate: decimal('valuation_rate', { precision: 14, scale: 4 }).notNull().default('0'),
    stockValue: decimal('stock_value', { precision: 14, scale: 2 }).notNull().default('0'),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    itemLocUq: uniqueIndex('app_stock_bin_item_loc_uq').on(t.orgId, t.itemId, t.locationId),
  }),
);

/**
 * Inventory Phase 1 — cycle count / stock-take. A count is scoped to one
 * location; lines snapshot the system on-hand at open time and capture the
 * physical count. On submit, non-zero variances post adjustment movements
 * through the ledger (the source of truth), so the count itself stores no stock.
 */
export const appStockCount = pgTable('app_stock_count', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  locationId: uuid('location_id')
    .notNull()
    .references(() => appWarehouse.id),
  // 'counting' (open, editable) → 'submitted' (variances posted) | 'cancelled'.
  status: varchar('status', { length: 16 }).notNull().default('counting'),
  note: text('note'),
  countedBy: text('counted_by').references(() => users.id),
  countedAt: timestamp('counted_at'),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const appStockCountLine = pgTable('app_stock_count_line', {
  id: uuid('id').primaryKey().defaultRandom(),
  countId: uuid('count_id')
    .notNull()
    .references(() => appStockCount.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id')
    .notNull()
    .references(() => appItem.id),
  // System on-hand snapshotted when the count was opened.
  systemQty: decimal('system_qty', { precision: 14, scale: 3 }).notNull().default('0'),
  // Physical count entered by the counter (null until entered).
  countedQty: decimal('counted_qty', { precision: 14, scale: 3 }),
  // countedQty − systemQty, persisted on submit for history.
  variance: decimal('variance', { precision: 14, scale: 3 }),
});

/**
 * Project Components / BOM — Phase 2: a soft reservation of stock for a project's
 * BOM line. `app_stock_bin.reserved` is the Σ of active reservations per
 * (item, location) — a rebuildable cache. status: active → consumed | released.
 */
export const appStockReservation = pgTable(
  'app_stock_reservation',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    itemId: uuid('item_id')
      .notNull()
      .references(() => appItem.id),
    locationId: uuid('location_id').references(() => appWarehouse.id),
    projectId: uuid('project_id').references(() => appProject.id),
    bomLineId: uuid('bom_line_id').references(() => appBomLine.id, { onDelete: 'cascade' }),
    qty: decimal('qty', { precision: 14, scale: 3 }).notNull(),
    status: varchar('status', { length: 16 }).notNull().default('active'),
    createdBy: text('created_by').references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => ({
    itemStatusIdx: index('app_stock_reservation_item_status_idx').on(t.orgId, t.itemId, t.status),
    bomLineIdx: index('app_stock_reservation_bom_line_idx').on(t.bomLineId),
  }),
);

// ---------- Tasks ----------

// `open`/`in_progress`/`in_review` are board sub-states of "not yet submitted";
// `pending_approval`/`done`/`rejected` are the CEO-approval lifecycle states.
export type TaskStatus =
  | 'open'
  | 'in_progress'
  | 'in_review'
  | 'pending_approval'
  | 'done'
  | 'rejected';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskAttachment = { path: string; name: string; mimeType: string };

export const appTask = pgTable('app_task', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  // Client org this task is for. Nullable: a task scoped only to a project
  // (internal work) need not be tied to a customer organization.
  organizationId: uuid('organization_id').references(() => appOrganization.id),
  // Parent project. A project is the umbrella; tasks are the work items inside
  // it. Nullable so existing org-only tasks keep working.
  projectId: uuid('project_id').references(() => appProject.id, { onDelete: 'cascade' }),
  title: varchar('title', { length: 255 }).notNull(),
  description: text('description'),
  status: varchar('status', { length: 32 }).notNull().default('open').$type<TaskStatus>(),
  completionNote: text('completion_note'),
  attachments: jsonb('attachments').notNull().default(sql`'[]'::jsonb`).$type<TaskAttachment[]>(),
  completedBy: text('completed_by').references(() => users.id),
  completedAt: timestamp('completed_at'),
  approvalId: uuid('approval_id').references(() => appApproval.id),
  // Projects collaboration (migration 0017) — assignment, scheduling & board.
  assigneeId: text('assignee_id').references(() => users.id),
  dueDate: timestamp('due_date'),
  priority: varchar('priority', { length: 8 }).notNull().default('medium').$type<TaskPriority>(),
  milestoneId: uuid('milestone_id').references(() => appProjectMilestone.id),
  /** Kanban order within a column (fractional indexing — midpoint inserts). */
  position: doublePrecision('position').notNull().default(65536),
  isBlocked: boolean('is_blocked').notNull().default(false),
  blockedReason: text('blocked_reason'),
  /** Last status-note time — drives "stale (no update in N days)". A drag/move must NOT touch this. */
  lastStatusAt: timestamp('last_status_at'),
  /** Last nudge time — enforces the per-task 24h nudge cooldown. */
  lastNudgedAt: timestamp('last_nudged_at'),
  // Recurrence (migration 0020) — RRULE-lite text (e.g. "every:7d"); a spawned
  // occurrence points back to the task it was generated from.
  recurrenceRule: text('recurrence_rule'),
  recurrenceParentId: uuid('recurrence_parent_id'),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

/**
 * Task dependency edge (migration 0020): `taskId` is blocked by
 * `dependsOnTaskId`. Unique per ordered pair; a task can't depend on itself.
 */
export const appTaskDependency = pgTable(
  'app_task_dependency',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => appTask.id, { onDelete: 'cascade' }),
    dependsOnTaskId: uuid('depends_on_task_id')
      .notNull()
      .references(() => appTask.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => ({
    pairUq: uniqueIndex('app_task_dependency_pair_uq').on(t.taskId, t.dependsOnTaskId),
  }),
);

// ---------- Deliveries ----------

export const deliveryDirection = pgEnum('app_delivery_direction', ['outbound', 'inbound']);
export const deliveryStatus = pgEnum('app_delivery_status', [
  'draft',
  'dispatched',
  'delivered',
  'cancelled',
]);

export const appDelivery = pgTable('app_delivery', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  docNumber: varchar('doc_number', { length: 50 }),
  direction: deliveryDirection('direction').notNull(),
  status: deliveryStatus('status').notNull().default('draft'),
  docDate: timestamp('doc_date', { mode: 'date' }).notNull(),
  refDocType: varchar('ref_doc_type', { length: 50 }).notNull(),
  refDocId: uuid('ref_doc_id').notNull(),
  refDocNumber: varchar('ref_doc_number', { length: 50 }),
  toFromName: varchar('to_from_name', { length: 255 }).notNull(),
  toFromAddress: text('to_from_address'),
  vehicleNumber: varchar('vehicle_number', { length: 50 }),
  transporterName: varchar('transporter_name', { length: 255 }),
  eWayBillNumber: varchar('e_way_bill_number', { length: 50 }),
  notes: text('notes'),
  deliveredAt: timestamp('delivered_at', { mode: 'date' }),
  receivedBy: varchar('received_by', { length: 255 }),
  proofAttachmentPath: varchar('proof_attachment_path', { length: 255 }),
  challanAttachmentPath: varchar('challan_attachment_path', { length: 255 }),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const appDeliveryLine = pgTable('app_delivery_line', {
  id: uuid('id').primaryKey().defaultRandom(),
  deliveryId: uuid('delivery_id')
    .notNull()
    .references(() => appDelivery.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id').references(() => appItem.id),
  description: varchar('description', { length: 500 }).notNull(),
  hsnSac: varchar('hsn_sac', { length: 20 }).notNull(),
  qty: decimal('qty', { precision: 12, scale: 3 }).notNull(),
  unit: varchar('unit', { length: 20 }).notNull().default('Nos'),
  rate: decimal('rate', { precision: 12, scale: 2 }),
  position: integer('position').notNull().default(1),
});

// ---------- Client project portal — deliverables & updates ----------

/**
 * Deliverable kind drives which in-browser viewer the portal renders:
 *   gerber   → tracespace SVG board render (fab output, usually a zip)
 *   step     → 3D viewer (Online3DViewer in-browser, or a converted glb)
 *   glb      → optimised web 3D preview generated from step
 *   kicad    → KiCanvas native render (.kicad_pcb / .kicad_sch)
 *   pdf      → react-pdf (schematics, datasheets, reports)
 *   image    → render previews (png/jpg)
 *   document → generic download (no inline preview)
 */
export const deliverableKind = pgEnum('app_deliverable_kind', [
  'gerber',
  'step',
  'glb',
  'kicad',
  'pdf',
  'image',
  'document',
]);

export const deliverableStatus = pgEnum('app_deliverable_status', [
  'draft',
  'published',
  'archived',
]);

/**
 * A client-facing project deliverable. The binary lives in blob storage
 * (`storagePath`); `previewPath` optionally points at a lighter web preview
 * (e.g. a Draco-GLB generated from a STEP). Downloads are gated + audited
 * through an app route, never handed out as a raw signed URL.
 */
export const appDeliverable = pgTable('app_deliverable', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  projectId: uuid('project_id')
    .notNull()
    .references(() => appProject.id, { onDelete: 'cascade' }),
  milestoneId: uuid('milestone_id').references(() => appProjectMilestone.id, {
    onDelete: 'set null',
  }),
  // Denormalised client org for fast, RLS-friendly portal scoping.
  organizationId: uuid('organization_id').references(() => appOrganization.id),
  title: varchar('title', { length: 255 }).notNull(),
  kind: deliverableKind('kind').notNull().default('document'),
  storagePath: text('storage_path').notNull(),
  previewPath: text('preview_path'),
  fileName: varchar('file_name', { length: 255 }).notNull(),
  fileSize: integer('file_size'),
  contentType: varchar('content_type', { length: 128 }),
  version: integer('version').notNull().default(1),
  status: deliverableStatus('status').notNull().default('draft'),
  clientVisible: boolean('client_visible').notNull().default(true),
  uploadedBy: text('uploaded_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

/**
 * Append-only audit of deliverable downloads (who/what/when/IP). Only an
 * app-mediated download route can capture re-downloads — a raw signed URL
 * is fetched directly from storage and never hits the app again.
 */
export const appDeliverableDownload = pgTable('app_deliverable_download', {
  id: uuid('id').primaryKey().defaultRandom(),
  deliverableId: uuid('deliverable_id')
    .notNull()
    .references(() => appDeliverable.id, { onDelete: 'cascade' }),
  userId: text('user_id').references(() => users.id),
  organizationId: uuid('organization_id').references(() => appOrganization.id),
  ip: varchar('ip', { length: 64 }),
  userAgent: text('user_agent'),
  downloadedAt: timestamp('downloaded_at').notNull().defaultNow(),
});

/**
 * Human-authored project update posted to the client timeline (a short note,
 * optionally tied to a milestone). Distinct from milestone status changes.
 */
export const appProjectUpdate = pgTable('app_project_update', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  projectId: uuid('project_id')
    .notNull()
    .references(() => appProject.id, { onDelete: 'cascade' }),
  milestoneId: uuid('milestone_id').references(() => appProjectMilestone.id, {
    onDelete: 'set null',
  }),
  title: varchar('title', { length: 255 }).notNull(),
  body: text('body'),
  clientVisible: boolean('client_visible').notNull().default(true),
  authorUserId: text('author_user_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});
