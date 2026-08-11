'use server';

import 'server-only';
import {
  appAuditLog,
  appContact,
  appCustomerPayment,
  appErpSyncQueue,
  appOrganization,
  appSalesDoc,
  appSalesDocLine,
} from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { generateDocActionToken } from '@/lib/doc-action-token';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { MANAGER_ROLES } from '@/lib/roles';
import {
  type SalesDocType as SeqDocType,
  allocateDocumentNumber,
} from '@/server/document-sequence';
import { getPrimaryContact } from '@/server/queries/contacts';
import { getPaidAmount } from '@/server/queries/sales-docs';
import { computeDocTotals, computeLineGst } from '@/server/sales-doc-calc';
import {
  type PosKind,
  type RecordPaymentInput,
  type SalesDocInput,
  type SalesDocStatus,
  type SalesDocType,
  recordPaymentSchema,
  salesDocInputSchema,
} from '@/server/schemas/sales-doc';
import { amountInWordsFromRupees } from '@rapidcircuitry/gst';
import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

/**
 * revalidatePath that never throws. When a conversion runs from a detached
 * (fire-and-forget) context — e.g. customer accepts a quotation in the portal
 * and we auto-convert to proforma — Next.js forbids revalidatePath "during
 * render" and throws. Swallowing it keeps the DB work + notification intact;
 * the cache simply isn't revalidated in that edge case (the next navigation
 * fetches fresh data anyway).
 */
function safeRevalidate(path: string): void {
  try {
    revalidatePath(path);
  } catch {
    // ignore — called outside a request/render scope
  }
}

// ---------------------------------------------------------------------------
// Allowed roles for sales document mutation
// ---------------------------------------------------------------------------
const SALES_DOC_ROLES = MANAGER_ROLES;

// ---------------------------------------------------------------------------
// Org state code for Rapid Circuitry (Telangana)
// ---------------------------------------------------------------------------
const ORG_STATE_CODE = '36';

// ---------------------------------------------------------------------------
// Internal: derive place-of-supply kind from customer state code vs org state
// ---------------------------------------------------------------------------
function derivePosKind(customerStateCode: string | null | undefined): PosKind {
  if (!customerStateCode) return 'inter_state';
  return customerStateCode === ORG_STATE_CODE ? 'intra_state' : 'inter_state';
}

// ---------------------------------------------------------------------------
// Internal: derive Indian FY string — e.g. "2026-27" from any Date
// ---------------------------------------------------------------------------
function deriveFy(date: Date): string {
  const month = date.getMonth() + 1; // 1-12
  const year = date.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  return `${fyStart}-${String(fyStart + 1).slice(-2)}`;
}

// ---------------------------------------------------------------------------
// Internal: map SalesDocType to allocateDocumentNumber docType key.
// The sequence allocator's `SeqDocType` is a wider enum (9 values including
// purchase_order, delivery_challan, receipt, export_invoice) so this mapping
// must produce a value typed against that enum, not bare `string`.
// ---------------------------------------------------------------------------
function docTypeToSeqKey(type: SalesDocType): SeqDocType {
  const map: Record<SalesDocType, SeqDocType> = {
    quotation: 'quotation',
    proforma: 'proforma',
    tax_invoice: 'tax_invoice',
    credit_note: 'credit_note',
    debit_note: 'debit_note',
  };
  return map[type];
}

// ---------------------------------------------------------------------------
// Internal: unwrap amountInWordsFromRupees Result; never throws.
// ---------------------------------------------------------------------------
function safeAmountInWords(rupees: number): string {
  const r = amountInWordsFromRupees(rupees);
  return r.ok ? r.value : '';
}

// ---------------------------------------------------------------------------
// Internal: write audit log — best-effort, never throws
// ---------------------------------------------------------------------------
async function writeAuditLog(args: {
  orgId: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  beforeJson?: Record<string, unknown>;
  afterJson?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(appAuditLog).values({
      orgId: args.orgId,
      userId: args.userId,
      action: args.action,
      entityType: args.entityType,
      entityId: args.entityId,
      metadata: args.metadata ?? {},
      beforeJson: args.beforeJson,
      afterJson: args.afterJson,
    });
  } catch (err) {
    logger.error('writeAuditLog failed', { error: err });
  }
}

// ---------------------------------------------------------------------------
// Internal: enqueue ERP sync — best-effort, never throws
// ---------------------------------------------------------------------------
async function enqueueErpSyncBestEffort(args: {
  entityId: string;
  payload: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(appErpSyncQueue).values({
      // entity_kind "customer" is the only enum value available until
      // SPRINT_03 adds "sales_doc" to the pg enum
      entityKind: 'customer',
      entityId: args.entityId,
      payload: args.payload,
    });
  } catch (err) {
    logger.error('enqueueErpSyncBestEffort failed', { error: err });
  }
}

// ---------------------------------------------------------------------------
// Return-type discriminated unions
// ---------------------------------------------------------------------------

/**
 * Server-action error shape compatible with `ActionResult` consumed by
 * SalesDocForm. `fieldErrors` carries only `string[]` (no undefined) so it
 * is assignable to UI's narrower `Record<string, string[]>`.
 */
export type CreateSalesDocResult =
  | { ok: true; id: string; docNumber: string }
  | { ok: false; fieldErrors?: Record<string, string[]>; error?: string };

export type MutateSalesDocResult =
  | { ok: true; id: string; docNumber: string }
  | { ok: false; fieldErrors?: Record<string, string[]>; error?: string };

/**
 * Convert-flow result. No Zod input validation, so no `fieldErrors` variant —
 * only success or a top-level error message. Matches `ConvertButton`'s prop.
 */
export type ConvertResult =
  | { ok: true; id: string; docNumber: string }
  | { ok: false; error: string };

export type SimpleResult = { ok: true; id: string } | { ok: false; error: string };

export type RecordPaymentResult =
  | { ok: true; paid: number; due: number }
  | { ok: false; error: string };

/** Convert Zod's `Record<string, string[] | undefined>` into `Record<string, string[]>`. */
function compactFieldErrors(raw: Record<string, string[] | undefined>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Internal: compute lines + totals from raw input + posKind
// ---------------------------------------------------------------------------
function computeLinesAndTotals(lines: SalesDocInput['lines'], posKind: PosKind) {
  const computedLines = lines.map((line, idx) => {
    const taxableValue = Math.round(line.qty * line.unitRate * 100) / 100;
    const gst = computeLineGst({ taxableValue, gstRate: line.gstRate, posKind });
    return { ...line, ...gst, position: idx + 1 };
  });
  const totals = computeDocTotals(computedLines, posKind);
  return { computedLines, totals };
}

// ---------------------------------------------------------------------------
// createSalesDoc
// ---------------------------------------------------------------------------
export async function createSalesDoc(
  input: SalesDocInput,
  options?: { orgId?: string },
): Promise<CreateSalesDocResult> {
  const session = await requireRole(SALES_DOC_ROLES);
  const orgId = options?.orgId ?? (session as { user: { orgId?: string } }).user.orgId;
  if (!orgId) return { ok: false, error: 'orgId is required' };

  const parsed = salesDocInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: compactFieldErrors(parsed.error.flatten().fieldErrors),
    };
  }

  const data = parsed.data;

  const [organization] = await db
    .select()
    .from(appOrganization)
    .where(and(eq(appOrganization.id, data.organizationId), eq(appOrganization.orgId, orgId)))
    .limit(1);
  if (!organization) return { ok: false, error: 'Organization not found' };

  const [contact] = await db
    .select()
    .from(appContact)
    .where(
      and(
        eq(appContact.id, data.contactId),
        eq(appContact.organizationId, organization.id),
        eq(appContact.orgId, orgId),
      ),
    )
    .limit(1);
  if (!contact) return { ok: false, error: 'Contact not found for this organization' };

  const primaryContact = (await getPrimaryContact(organization.id, orgId)) ?? contact;

  const posKind = derivePosKind(organization.placeOfSupplyStateCode);
  const placeOfSupplyStateCode = organization.placeOfSupplyStateCode ?? ORG_STATE_CODE;

  const { computedLines, totals } = computeLinesAndTotals(data.lines, posKind);
  const aiw = safeAmountInWords(totals.total);
  const docDate = new Date(data.docDate);
  const fy = deriveFy(docDate);

  const customerSnapshot = {
    id: organization.id,
    legalName: organization.legalName,
    tradeName: organization.tradeName,
    gstin: organization.gstin,
    pan: organization.pan,
    billingAddress: organization.billingAddress,
    shippingAddress: organization.shippingAddress,
    placeOfSupplyStateCode: organization.placeOfSupplyStateCode,
    contact: {
      id: contact.id,
      name: contact.name,
      email: contact.email,
      phone: contact.phone,
      designation: contact.designation,
    },
    primaryContact: {
      name: primaryContact.name,
      email: primaryContact.email,
      phone: primaryContact.phone,
    },
  };

  try {
    const seq = await allocateDocumentNumber({
      orgId,
      docType: docTypeToSeqKey(data.type),
      on: docDate,
      clientName: organization.legalName,
    });

    const result = await db.transaction(async (tx) => {
      const [doc] = await tx
        .insert(appSalesDoc)
        .values({
          orgId,
          type: data.type,
          docNumber: seq.docNumber,
          fy,
          organizationId: data.organizationId,
          contactId: data.contactId,
          customerSnapshot,
          docDate,
          validUntil: data.validUntil ? new Date(data.validUntil) : null,
          placeOfSupplyStateCode,
          placeOfSupplyKind: posKind,
          subtotal: String(totals.subtotal),
          cgst: String(totals.cgst),
          sgst: String(totals.sgst),
          igst: String(totals.igst),
          total: String(totals.total),
          amountInWords: aiw,
          status: 'draft',
          notes: data.notes ?? null,
          createdBy: session.user.id,
        })
        .returning();

      if (!doc) throw new Error('Insert sales doc returned no rows');

      await tx.insert(appSalesDocLine).values(
        computedLines.map((l) => ({
          docId: doc.id,
          itemId: l.itemId ?? null,
          description: l.description,
          hsnSac: l.hsnSac,
          qty: String(l.qty),
          unitRate: String(l.unitRate),
          taxableValue: String(l.taxableValue),
          gstRate: String(l.gstRate),
          cgstAmount: String(l.cgstAmount),
          sgstAmount: String(l.sgstAmount),
          igstAmount: String(l.igstAmount),
          lineTotal: String(l.lineTotal),
          position: l.position,
        })),
      );

      return doc;
    });

    await enqueueErpSyncBestEffort({
      entityId: result.id,
      payload: {
        doctype: data.type === 'tax_invoice' ? 'Sales Invoice' : 'Quotation',
        doc_number: seq.docNumber,
        customer: organization.legalName,
        posting_date: data.docDate,
        grand_total: totals.total,
      },
    });

    await writeAuditLog({
      orgId,
      userId: session.user.id,
      action: `sales_doc.created.${data.type}`,
      entityType: 'sales_doc',
      entityId: result.id,
      metadata: {
        docNumber: seq.docNumber,
        type: data.type,
        total: totals.total,
      },
    });

    safeRevalidate('/sales');
    logger.info('Sales doc created', {
      actor: session.user.id,
      docId: result.id,
      docNumber: seq.docNumber,
    });

    // NOTE: No customer notification on creation — only on explicit "sent" transition.

    return { ok: true, id: result.id, docNumber: seq.docNumber };
  } catch (err) {
    logger.error('createSalesDoc failed', { error: err });
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}

// ---------------------------------------------------------------------------
// updateSalesDoc — only when status === "draft"
// ---------------------------------------------------------------------------
export async function updateSalesDoc(
  id: string,
  input: SalesDocInput,
  options?: { orgId?: string },
): Promise<MutateSalesDocResult> {
  const session = await requireRole(SALES_DOC_ROLES);
  const orgId = options?.orgId ?? (session as { user: { orgId?: string } }).user.orgId;
  if (!orgId) return { ok: false, error: 'orgId is required' };

  const parsed = salesDocInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: compactFieldErrors(parsed.error.flatten().fieldErrors),
    };
  }

  const data = parsed.data;

  const existing = await db
    .select({ status: appSalesDoc.status, docNumber: appSalesDoc.docNumber })
    .from(appSalesDoc)
    .where(and(eq(appSalesDoc.id, id), eq(appSalesDoc.orgId, orgId)))
    .limit(1);

  const doc = existing[0];
  if (!doc) return { ok: false, error: 'Sales document not found' };
  if (doc.status !== 'draft') {
    return {
      ok: false,
      error: `Cannot edit a document in status "${doc.status}"`,
    };
  }

  const [organization] = await db
    .select()
    .from(appOrganization)
    .where(and(eq(appOrganization.id, data.organizationId), eq(appOrganization.orgId, orgId)))
    .limit(1);
  if (!organization) return { ok: false, error: 'Organization not found' };

  const [contact] = await db
    .select()
    .from(appContact)
    .where(
      and(
        eq(appContact.id, data.contactId),
        eq(appContact.organizationId, organization.id),
        eq(appContact.orgId, orgId),
      ),
    )
    .limit(1);
  if (!contact) return { ok: false, error: 'Contact not found for this organization' };

  const primaryContact = (await getPrimaryContact(organization.id, orgId)) ?? contact;

  const posKind = derivePosKind(organization.placeOfSupplyStateCode);
  const placeOfSupplyStateCode = organization.placeOfSupplyStateCode ?? ORG_STATE_CODE;

  const { computedLines, totals } = computeLinesAndTotals(data.lines, posKind);
  const aiw = safeAmountInWords(totals.total);

  const customerSnapshot = {
    id: organization.id,
    legalName: organization.legalName,
    tradeName: organization.tradeName,
    gstin: organization.gstin,
    pan: organization.pan,
    billingAddress: organization.billingAddress,
    shippingAddress: organization.shippingAddress,
    placeOfSupplyStateCode: organization.placeOfSupplyStateCode,
    contact: {
      id: contact.id,
      name: contact.name,
      email: contact.email,
      phone: contact.phone,
      designation: contact.designation,
    },
    primaryContact: {
      name: primaryContact.name,
      email: primaryContact.email,
      phone: primaryContact.phone,
    },
  };

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(appSalesDoc)
        .set({
          organizationId: data.organizationId,
          contactId: data.contactId,
          customerSnapshot,
          docDate: new Date(data.docDate),
          validUntil: data.validUntil ? new Date(data.validUntil) : null,
          placeOfSupplyStateCode,
          placeOfSupplyKind: posKind,
          subtotal: String(totals.subtotal),
          cgst: String(totals.cgst),
          sgst: String(totals.sgst),
          igst: String(totals.igst),
          total: String(totals.total),
          amountInWords: aiw,
          notes: data.notes ?? null,
          updatedAt: new Date(),
        })
        .where(and(eq(appSalesDoc.id, id), eq(appSalesDoc.orgId, orgId)));

      // Replace lines atomically
      await tx.delete(appSalesDocLine).where(eq(appSalesDocLine.docId, id));

      await tx.insert(appSalesDocLine).values(
        computedLines.map((l) => ({
          docId: id,
          itemId: l.itemId ?? null,
          description: l.description,
          hsnSac: l.hsnSac,
          qty: String(l.qty),
          unitRate: String(l.unitRate),
          taxableValue: String(l.taxableValue),
          gstRate: String(l.gstRate),
          cgstAmount: String(l.cgstAmount),
          sgstAmount: String(l.sgstAmount),
          igstAmount: String(l.igstAmount),
          lineTotal: String(l.lineTotal),
          position: l.position,
        })),
      );
    });

    await writeAuditLog({
      orgId,
      userId: session.user.id,
      action: 'sales_doc.updated',
      entityType: 'sales_doc',
      entityId: id,
      metadata: { total: totals.total },
    });

    safeRevalidate('/sales');
    safeRevalidate(`/sales/${id}`);
    logger.info('Sales doc updated', { actor: session.user.id, docId: id });

    return { ok: true, id, docNumber: doc.docNumber };
  } catch (err) {
    logger.error('updateSalesDoc failed', { error: err });
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}

// ---------------------------------------------------------------------------
// Valid status transitions (adjacency map)
// ---------------------------------------------------------------------------
const VALID_TRANSITIONS: Readonly<Record<SalesDocStatus, readonly SalesDocStatus[]>> = {
  draft: ['sent', 'submitted', 'advance_received'],
  sent: ['sent', 'accepted', 'rejected', 'expired', 'advance_received'],
  accepted: ['advance_received', 'submitted'],
  rejected: [],
  expired: [],
  advance_received: ['submitted', 'cancelled'],
  submitted: ['cancelled'],
  cancelled: [],
};

// ---------------------------------------------------------------------------
// transitionStatus
// ---------------------------------------------------------------------------
export async function transitionStatus(
  id: string,
  newStatus: SalesDocStatus,
  options?: { orgId?: string },
): Promise<SimpleResult> {
  const session = await requireRole(SALES_DOC_ROLES);
  const orgId = options?.orgId ?? (session as { user: { orgId?: string } }).user.orgId;
  if (!orgId) return { ok: false, error: 'orgId is required' };

  const rows = await db
    .select({
      status: appSalesDoc.status,
      type: appSalesDoc.type,
      docNumber: appSalesDoc.docNumber,
      docDate: appSalesDoc.docDate,
      validUntil: appSalesDoc.validUntil,
      notes: appSalesDoc.notes,
      customerSnapshot: appSalesDoc.customerSnapshot,
      placeOfSupplyStateCode: appSalesDoc.placeOfSupplyStateCode,
      subtotal: appSalesDoc.subtotal,
      cgst: appSalesDoc.cgst,
      sgst: appSalesDoc.sgst,
      igst: appSalesDoc.igst,
      total: appSalesDoc.total,
    })
    .from(appSalesDoc)
    .where(and(eq(appSalesDoc.id, id), eq(appSalesDoc.orgId, orgId)))
    .limit(1);

  const doc = rows[0];
  if (!doc) return { ok: false, error: 'Sales document not found' };

  const allowed = VALID_TRANSITIONS[doc.status] ?? [];
  if (!allowed.includes(newStatus)) {
    return {
      ok: false,
      error: `Transition from "${doc.status}" to "${newStatus}" is not allowed`,
    };
  }

  // Submitting a tax invoice queues it for e-invoice (IRN) generation.
  const queueIrn = newStatus === 'submitted' && doc.type === 'tax_invoice';

  try {
    await db
      .update(appSalesDoc)
      .set({
        status: newStatus,
        ...(queueIrn ? { irnPending: true } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(appSalesDoc.id, id), eq(appSalesDoc.orgId, orgId)));

    await writeAuditLog({
      orgId,
      userId: session.user.id,
      action: `sales_doc.status.${doc.status}_to_${newStatus}`,
      entityType: 'sales_doc',
      entityId: id,
      metadata: { previousStatus: doc.status, newStatus },
    });

    // Best-effort inline IRN generation; the /api/irn-retry cron is the safety net.
    if (queueIrn) {
      const { tryGenerateIrn } = await import('@/lib/irn-service');
      await tryGenerateIrn(id);
    }

    safeRevalidate('/sales');
    safeRevalidate(`/sales/${id}`);
    logger.info('Sales doc status transitioned', {
      actor: session.user.id,
      docId: id,
      from: doc.status,
      to: newStatus,
    });

    // When explicitly sent, fire the full doc-created email (with action link)
    if (newStatus === 'sent') {
      const snap = doc.customerSnapshot as {
        legalName?: string;
        tradeName?: string;
        primaryContact?: { email?: string | null; phone?: string | null };
      } | null;
      const notifiableType =
        doc.type === 'quotation' || doc.type === 'proforma' || doc.type === 'tax_invoice'
          ? doc.type
          : null;
      if (snap && notifiableType) {
        const appUrl = env.NEXT_PUBLIC_APP_URL;
        const total = Number(doc.total);
        const formatINR = (n: number) =>
          `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        let docActionUrl: string | undefined;
        let docActionLabel: string | undefined;
        if (notifiableType === 'quotation') {
          docActionUrl = `${appUrl}/api/doc-action?token=${generateDocActionToken(id, 'accept')}`;
          docActionLabel = 'Accept Quotation';
        } else if (notifiableType === 'proforma') {
          docActionUrl = `${appUrl}/pay?token=${generateDocActionToken(id, 'pay')}`;
          docActionLabel = `Pay Advance — ${formatINR(total)}`;
        }
        // Load lines for the email
        const docLines = await db
          .select()
          .from(appSalesDocLine)
          .where(eq(appSalesDocLine.docId, id))
          .orderBy(appSalesDocLine.position);

        void import('@/lib/notifications').then(({ notifyCustomerDocCreated }) =>
          notifyCustomerDocCreated({
            docType: notifiableType,
            docNumber: doc.docNumber,
            docDate: doc.docDate,
            validUntil: doc.validUntil,
            total,
            lines: docLines.map((l) => ({
              description: l.description,
              qty: Number(l.qty),
              unitRate: Number(l.unitRate),
              lineTotal: Number(l.lineTotal),
            })),
            notes: doc.notes,
            customer: {
              legalName: snap.legalName ?? '',
              tradeName: snap.tradeName,
              primaryEmail: snap.primaryContact?.email,
            },
            orgName: 'Rapid Circuitry',
            orgEmail: 'accounts@rapidcircuitry.com',
            docActionUrl,
            docActionLabel,
            docId: id,
            orgId,
          }).catch(() => undefined),
        );
      }
    }

    // Notify customer on significant status changes.
    // NOTE: 'submitted' is intentionally excluded — submitting a tax invoice to
    // the IRN portal is an internal step; the customer doesn't need an email for it.
    const notifyStatuses = ['advance_received', 'accepted'];
    if (notifyStatuses.includes(newStatus)) {
      const snap = doc.customerSnapshot as {
        legalName?: string;
        tradeName?: string;
        primaryContact?: { email?: string; phone?: string };
      } | null;
      if (snap) {
        void import('@/lib/notifications').then(({ notifyCustomerStatusChange }) =>
          notifyCustomerStatusChange({
            docType: doc.type,
            docNumber: doc.docNumber,
            newStatus,
            total: Number(doc.total),
            customer: {
              legalName: snap.legalName ?? '',
              tradeName: snap.tradeName,
              primaryEmail: snap.primaryContact?.email,
            },
            orgEmail: 'accounts@rapidcircuitry.com',
          }).catch(() => undefined),
        );
      }
    }

    return { ok: true, id };
  } catch (err) {
    logger.error('transitionStatus failed', { error: err });
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}

// ---------------------------------------------------------------------------
// Internal helper: fire notifyCustomerDocCreated for a created child doc
// ---------------------------------------------------------------------------
function fireDocCreatedNotification(args: {
  docId: string;
  orgId: string;
  docType: 'quotation' | 'proforma' | 'tax_invoice';
  docNumber: string;
  docDate: Date;
  total: number;
  lines: Array<{ description: string; qty: string; unitRate: string; lineTotal: string }>;
  notes: string | null;
  customerSnapshot: unknown;
}): void {
  const snap = args.customerSnapshot as {
    legalName?: string;
    tradeName?: string;
    primaryContact?: { email?: string | null; phone?: string | null };
  } | null;
  if (!snap) return;

  const appUrl = env.NEXT_PUBLIC_APP_URL;
  const formatINR = (n: number) =>
    `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  let docActionUrl: string | undefined;
  let docActionLabel: string | undefined;
  if (args.docType === 'quotation') {
    docActionUrl = `${appUrl}/api/doc-action?token=${generateDocActionToken(args.docId, 'accept')}`;
    docActionLabel = 'Accept Quotation';
  } else if (args.docType === 'proforma') {
    docActionUrl = `${appUrl}/pay?token=${generateDocActionToken(args.docId, 'pay')}`;
    docActionLabel = `Pay Advance — ${formatINR(args.total)}`;
  }

  void import('@/lib/notifications').then(({ notifyCustomerDocCreated }) =>
    notifyCustomerDocCreated({
      docType: args.docType,
      docNumber: args.docNumber,
      docDate: args.docDate,
      total: args.total,
      lines: args.lines.map((l) => ({
        description: l.description,
        qty: Number(l.qty),
        unitRate: Number(l.unitRate),
        lineTotal: Number(l.lineTotal),
      })),
      notes: args.notes,
      customer: {
        legalName: snap.legalName ?? '',
        tradeName: snap.tradeName,
        primaryEmail: snap.primaryContact?.email,
      },
      orgName: 'Rapid Circuitry',
      orgEmail: 'accounts@rapidcircuitry.com',
      docActionUrl,
      docActionLabel,
      docId: args.docId,
      orgId: args.orgId,
    }).catch(() => undefined),
  );
}

// ---------------------------------------------------------------------------
// Internal: convert accepted quotation → new proforma (idempotent, auto-sent)
// No auth — takes orgId directly; createdBy is null for system-triggered calls.
// Used by both convertToProforma (staff UI) and autoConvertAcceptedQuotation (public/client).
// ---------------------------------------------------------------------------
async function _convertToProformaInternal(
  quotationId: string,
  orgId: string,
): Promise<ConvertResult> {
  const parentRows = await db
    .select()
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.id, quotationId),
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, 'quotation'),
      ),
    )
    .limit(1);

  const parent = parentRows[0];
  if (!parent) return { ok: false, error: 'Quotation not found' };
  if (parent.status !== 'accepted') {
    return {
      ok: false,
      error: 'Only an accepted quotation can be converted to proforma',
    };
  }

  // Idempotency: skip if a child proforma already exists
  const existingChild = await db
    .select({ id: appSalesDoc.id, docNumber: appSalesDoc.docNumber })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.parentDocId, quotationId),
        eq(appSalesDoc.type, 'proforma'),
        eq(appSalesDoc.orgId, orgId),
      ),
    )
    .limit(1);
  if (existingChild[0]) {
    return { ok: true, id: existingChild[0].id, docNumber: existingChild[0].docNumber };
  }

  const parentLines = await db
    .select()
    .from(appSalesDocLine)
    .where(eq(appSalesDocLine.docId, quotationId))
    .orderBy(appSalesDocLine.position);

  try {
    const today = new Date();
    const seq = await allocateDocumentNumber({
      orgId,
      docType: 'proforma',
      on: today,
      clientName: (parent.customerSnapshot as { legalName?: string } | null)?.legalName ?? '',
    });
    const fy = deriveFy(today);

    const result = await db.transaction(async (tx) => {
      const [newDoc] = await tx
        .insert(appSalesDoc)
        .values({
          orgId,
          type: 'proforma',
          docNumber: seq.docNumber,
          fy,
          organizationId: parent.organizationId,
          contactId: parent.contactId,
          customerSnapshot: parent.customerSnapshot,
          docDate: today,
          validUntil: null,
          placeOfSupplyStateCode: parent.placeOfSupplyStateCode,
          placeOfSupplyKind: parent.placeOfSupplyKind,
          subtotal: parent.subtotal,
          cgst: parent.cgst,
          sgst: parent.sgst,
          igst: parent.igst,
          total: parent.total,
          amountInWords: parent.amountInWords,
          status: 'sent',
          notes: parent.notes,
          parentDocId: quotationId,
          createdBy: null,
        })
        .returning();

      if (!newDoc) throw new Error('Insert proforma returned no rows');

      if (parentLines.length > 0) {
        await tx.insert(appSalesDocLine).values(
          parentLines.map((l) => ({
            docId: newDoc.id,
            itemId: l.itemId ?? null,
            itemCode: l.itemCode ?? null,
            description: l.description,
            hsnSac: l.hsnSac,
            qty: l.qty,
            unitRate: l.unitRate,
            taxableValue: l.taxableValue,
            gstRate: l.gstRate,
            cgstAmount: l.cgstAmount,
            sgstAmount: l.sgstAmount,
            igstAmount: l.igstAmount,
            lineTotal: l.lineTotal,
            position: l.position,
          })),
        );
      }

      return newDoc;
    });

    await writeAuditLog({
      orgId,
      userId: null,
      action: 'sales_doc.converted.quotation_to_proforma',
      entityType: 'sales_doc',
      entityId: result.id,
      metadata: { parentDocId: quotationId, docNumber: seq.docNumber },
    });

    logger.info('Quotation converted to proforma', {
      actor: 'system',
      parentId: quotationId,
      newId: result.id,
      docNumber: seq.docNumber,
    });

    // Auto-send notification (PDF email) — fire before revalidate so a
    // revalidate edge-case can never abort the customer notification
    fireDocCreatedNotification({
      docId: result.id,
      orgId,
      docType: 'proforma',
      docNumber: seq.docNumber,
      docDate: today,
      total: Number(parent.total),
      lines: parentLines,
      notes: parent.notes,
      customerSnapshot: parent.customerSnapshot,
    });

    safeRevalidate('/sales');

    return { ok: true, id: result.id, docNumber: seq.docNumber };
  } catch (err) {
    logger.error('_convertToProformaInternal failed', { error: err });
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}

// ---------------------------------------------------------------------------
// convertToProforma — clone accepted quotation → new proforma (auto-sent)
// Staff-only: requires SALES_DOC_ROLES session. Delegates to internal.
// ---------------------------------------------------------------------------
export async function convertToProforma(
  quotationId: string,
  options?: { orgId?: string },
): Promise<ConvertResult> {
  const session = await requireRole(SALES_DOC_ROLES);
  const orgId = options?.orgId ?? (session as { user: { orgId?: string } }).user.orgId;
  if (!orgId) return { ok: false, error: 'orgId is required' };

  return _convertToProformaInternal(quotationId, orgId);
}

// ---------------------------------------------------------------------------
// convertToTaxInvoice — accepts proforma (advance_received) or quotation (accepted)
// (auto-sent)
// ---------------------------------------------------------------------------
export async function convertToTaxInvoice(
  parentId: string,
  options?: { orgId?: string },
): Promise<ConvertResult> {
  const session = await requireRole(SALES_DOC_ROLES);
  const orgId = options?.orgId ?? (session as { user: { orgId?: string } }).user.orgId;
  if (!orgId) return { ok: false, error: 'orgId is required' };

  return _convertToTaxInvoiceInternal(parentId, orgId, session.user.id);
}

// ---------------------------------------------------------------------------
// Internal: convert parent → tax invoice (idempotent, draft)
// No auth — takes orgId and optional userId directly.
// Used by both convertToTaxInvoice (staff UI) and recordSalesDocPayment (auto).
// createdBy is null when triggered by a system/public flow.
// ---------------------------------------------------------------------------
export async function _convertToTaxInvoiceInternal(
  parentId: string,
  orgId: string,
  userId: string | null,
): Promise<ConvertResult> {
  const parentRows = await db
    .select()
    .from(appSalesDoc)
    .where(and(eq(appSalesDoc.id, parentId), eq(appSalesDoc.orgId, orgId)))
    .limit(1);

  const parent = parentRows[0];
  if (!parent) return { ok: false, error: 'Source document not found' };

  const allowedSource =
    (parent.type === 'proforma' && parent.status === 'advance_received') ||
    (parent.type === 'quotation' && parent.status === 'accepted');

  if (!allowedSource) {
    return {
      ok: false,
      error:
        'Tax invoice can only be created from an accepted quotation or an advance-received proforma',
    };
  }

  // A proforma may only be converted to a tax invoice once it is FULLY paid.
  // (Auto-conversion in recordSalesDocPayment already only fires on full payment;
  // this guard blocks the manual convert path when a balance is still due.)
  if (parent.type === 'proforma') {
    const paid = await getPaidAmount(parentId, orgId);
    const due = Math.round((Number(parent.total) - paid) * 100) / 100;
    if (due > 0.001) {
      return {
        ok: false,
        error: `Cannot convert to tax invoice until the proforma is fully paid (₹${due.toFixed(2)} still due)`,
      };
    }
  }

  // Idempotency: skip if a child tax_invoice already exists
  const existingChild = await db
    .select({ id: appSalesDoc.id, docNumber: appSalesDoc.docNumber })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.parentDocId, parentId),
        eq(appSalesDoc.type, 'tax_invoice'),
        eq(appSalesDoc.orgId, orgId),
      ),
    )
    .limit(1);
  if (existingChild[0]) {
    return { ok: true, id: existingChild[0].id, docNumber: existingChild[0].docNumber };
  }

  const parentLines = await db
    .select()
    .from(appSalesDocLine)
    .where(eq(appSalesDocLine.docId, parentId))
    .orderBy(appSalesDocLine.position);

  try {
    const today = new Date();
    const seq = await allocateDocumentNumber({
      orgId,
      docType: 'tax_invoice',
      on: today,
      clientName: (parent.customerSnapshot as { legalName?: string } | null)?.legalName ?? '',
    });
    const fy = deriveFy(today);

    const result = await db.transaction(async (tx) => {
      const [newDoc] = await tx
        .insert(appSalesDoc)
        .values({
          orgId,
          type: 'tax_invoice',
          docNumber: seq.docNumber,
          fy,
          organizationId: parent.organizationId,
          contactId: parent.contactId,
          customerSnapshot: parent.customerSnapshot,
          docDate: today,
          validUntil: null,
          placeOfSupplyStateCode: parent.placeOfSupplyStateCode,
          placeOfSupplyKind: parent.placeOfSupplyKind,
          subtotal: parent.subtotal,
          cgst: parent.cgst,
          sgst: parent.sgst,
          igst: parent.igst,
          total: parent.total,
          amountInWords: parent.amountInWords,
          // Issued directly as 'submitted' (= Invoiced). Payment is already done
          // and IRN submission is an internal step handled on our end.
          status: 'submitted',
          // Queue e-invoice (IRN) generation — attempted inline below, with the
          // /api/irn-retry cron as the safety net.
          irnPending: true,
          notes: parent.notes,
          parentDocId: parentId,
          createdBy: userId,
        })
        .returning();

      if (!newDoc) throw new Error('Insert tax invoice returned no rows');

      if (parentLines.length > 0) {
        await tx.insert(appSalesDocLine).values(
          parentLines.map((l) => ({
            docId: newDoc.id,
            itemId: l.itemId ?? null,
            itemCode: l.itemCode ?? null,
            description: l.description,
            hsnSac: l.hsnSac,
            qty: l.qty,
            unitRate: l.unitRate,
            taxableValue: l.taxableValue,
            gstRate: l.gstRate,
            cgstAmount: l.cgstAmount,
            sgstAmount: l.sgstAmount,
            igstAmount: l.igstAmount,
            lineTotal: l.lineTotal,
            position: l.position,
          })),
        );
      }

      return newDoc;
    });

    await writeAuditLog({
      orgId,
      userId,
      action: `sales_doc.converted.${parent.type}_to_tax_invoice`,
      entityType: 'sales_doc',
      entityId: result.id,
      metadata: { parentDocId: parentId, docNumber: seq.docNumber },
    });

    safeRevalidate('/sales');
    logger.info('Document converted to tax invoice', {
      actor: userId,
      parentId,
      newId: result.id,
      docNumber: seq.docNumber,
    });

    // Auto-send notification (no action link for tax_invoice)
    fireDocCreatedNotification({
      docId: result.id,
      orgId,
      docType: 'tax_invoice',
      docNumber: seq.docNumber,
      docDate: today,
      total: Number(parent.total),
      lines: parentLines,
      notes: parent.notes,
      customerSnapshot: parent.customerSnapshot,
    });

    // Best-effort inline IRN generation; the /api/irn-retry cron is the safety net.
    const { tryGenerateIrn } = await import('@/lib/irn-service');
    await tryGenerateIrn(result.id);

    return { ok: true, id: result.id, docNumber: seq.docNumber };
  } catch (err) {
    logger.error('convertToTaxInvoice failed', { error: err });
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}

// ---------------------------------------------------------------------------
// autoConvertAcceptedQuotation — idempotent; called after accept
// ---------------------------------------------------------------------------
export async function autoConvertAcceptedQuotation(
  quotationId: string,
  orgId: string,
): Promise<void> {
  // Check quotation exists and is accepted
  const rows = await db
    .select({ status: appSalesDoc.status, type: appSalesDoc.type })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.id, quotationId),
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, 'quotation'),
      ),
    )
    .limit(1);

  const doc = rows[0];
  if (!doc || doc.status !== 'accepted') return;

  // Idempotency: skip if a child proforma already exists
  const existingChild = await db
    .select({ id: appSalesDoc.id })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.parentDocId, quotationId),
        eq(appSalesDoc.type, 'proforma'),
        eq(appSalesDoc.orgId, orgId),
      ),
    )
    .limit(1);

  if (existingChild[0]) {
    logger.info('autoConvertAcceptedQuotation: proforma already exists, skipping', {
      quotationId,
      existingProformaId: existingChild[0].id,
    });
    return;
  }

  // Use internal (no-auth) helper — convertToProforma requires a staff session
  // which is not available from the public doc-action route or client portal.
  const result = await _convertToProformaInternal(quotationId, orgId);
  if (!result.ok) {
    logger.error('autoConvertAcceptedQuotation: _convertToProformaInternal failed', {
      quotationId,
      error: result.error,
    });
  } else {
    logger.info('autoConvertAcceptedQuotation: proforma created+sent', {
      quotationId,
      proformaId: result.id,
    });
  }
}

// ---------------------------------------------------------------------------
// recordSalesDocPayment — record a manual (partial or full) payment
// ---------------------------------------------------------------------------
export async function recordSalesDocPayment(
  docId: string,
  input: RecordPaymentInput,
  options?: { orgId?: string },
): Promise<RecordPaymentResult> {
  const session = await requireRole(SALES_DOC_ROLES);
  const orgId = options?.orgId ?? (session as { user: { orgId?: string } }).user.orgId;
  if (!orgId) return { ok: false, error: 'orgId is required' };

  const parsed = recordPaymentSchema.safeParse(input);
  if (!parsed.success) {
    const msg = parsed.error.errors.map((e) => e.message).join('; ');
    return { ok: false, error: msg };
  }
  const data = parsed.data;

  try {
    const settlement = await db.transaction(async (tx) => {
      // Serialize all manual payments for one document. The balance check must
      // run while holding this lock, otherwise concurrent requests can record
      // more than the document total.
      const locked = await tx.execute(sql`
        SELECT status, type, organization_id, total
        FROM app_sales_doc
        WHERE id = ${docId} AND org_id = ${orgId}
        FOR UPDATE
      `);
      const doc = locked.rows[0] as
        | { status: string; type: string; organization_id: string; total: string | number }
        | undefined;
      if (!doc) throw new Error('Sales document not found');
      if (doc.status === 'cancelled' || doc.status === 'rejected') {
        throw new Error(`Cannot record payment for a ${doc.status} document`);
      }

      const [paidRow] = await tx
        .select({ total: sql<string>`coalesce(sum(${appCustomerPayment.amount}), 0)` })
        .from(appCustomerPayment)
        .where(and(eq(appCustomerPayment.salesDocId, docId), eq(appCustomerPayment.orgId, orgId)));
      const total = Number(doc.total);
      const alreadyPaid = Number(paidRow?.total ?? 0);
      const balance = Math.round((total - alreadyPaid) * 100) / 100;
      if (data.amount > balance + 0.001) {
        throw new Error(
          `Payment amount (₹${data.amount.toFixed(2)}) exceeds amount due (₹${balance.toFixed(2)})`,
        );
      }

      await tx.insert(appCustomerPayment).values({
        orgId,
        organizationId: doc.organization_id,
        salesDocId: docId,
        amount: data.amount.toFixed(2),
        paymentDate: new Date(data.paymentDate),
        paymentMethod: data.method ?? null,
        notes: data.reference ?? null,
        currency: 'INR',
      });

      if (['draft', 'sent', 'accepted'].includes(doc.status)) {
        await tx
          .update(appSalesDoc)
          .set({ status: 'advance_received', updatedAt: new Date() })
          .where(and(eq(appSalesDoc.id, docId), eq(appSalesDoc.orgId, orgId)));
      }
      const paid = Math.round((alreadyPaid + data.amount) * 100) / 100;
      return {
        type: doc.type,
        total,
        paid,
        due: Math.max(0, Math.round((total - paid) * 100) / 100),
      };
    });

    const { paid: newPaid, due: newDue } = settlement;

    // Auto-convert proforma to tax invoice on full payment
    if (newPaid >= settlement.total - 0.001 && settlement.type === 'proforma') {
      // Best-effort — don't fail payment if convert errors
      try {
        await _convertToTaxInvoiceInternal(docId, orgId, session.user.id);
      } catch (convertErr) {
        logger.error('recordSalesDocPayment: auto invoice conversion failed', {
          docId,
          error: convertErr,
        });
      }
    }

    await writeAuditLog({
      orgId,
      userId: session.user.id,
      action: 'sales_doc.payment_recorded',
      entityType: 'sales_doc',
      entityId: docId,
      metadata: {
        amount: data.amount.toFixed(2),
        paymentDate: data.paymentDate,
        method: data.method,
        reference: data.reference,
        newPaid: newPaid.toFixed(2),
        newDue: newDue.toFixed(2),
      },
    });

    safeRevalidate('/sales');
    safeRevalidate(`/sales/proformas/${docId}`);
    logger.info('Payment recorded', {
      actor: session.user.id,
      docId,
      amount: data.amount,
      newPaid,
      newDue,
    });

    return { ok: true, paid: newPaid, due: newDue };
  } catch (err) {
    logger.error('recordSalesDocPayment failed', { error: err });
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}

// ---------------------------------------------------------------------------
// cancelTaxInvoice — only submitted tax invoices; creates credit note stub
// ---------------------------------------------------------------------------
export async function cancelTaxInvoice(
  id: string,
  options?: { orgId?: string },
): Promise<SimpleResult> {
  const session = await requireRole(MANAGER_ROLES);
  const orgId = options?.orgId ?? (session as { user: { orgId?: string } }).user.orgId;
  if (!orgId) return { ok: false, error: 'orgId is required' };

  const rows = await db
    .select()
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.id, id),
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, 'tax_invoice'),
      ),
    )
    .limit(1);

  const doc = rows[0];
  if (!doc) return { ok: false, error: 'Tax invoice not found' };
  if (doc.status !== 'submitted') {
    return {
      ok: false,
      error: `Only a submitted tax invoice can be cancelled (current status: "${doc.status}")`,
    };
  }

  try {
    const today = new Date();
    const seq = await allocateDocumentNumber({
      orgId,
      docType: 'credit_note',
      on: today,
      clientName: (doc.customerSnapshot as { legalName?: string } | null)?.legalName ?? '',
    });
    const fy = deriveFy(today);

    await db.transaction(async (tx) => {
      await tx
        .update(appSalesDoc)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(and(eq(appSalesDoc.id, id), eq(appSalesDoc.orgId, orgId)));

      // Credit note stub — header only, ₹0 amounts; SPRINT_03 fills line items
      await tx.insert(appSalesDoc).values({
        orgId,
        type: 'credit_note',
        docNumber: seq.docNumber,
        fy,
        organizationId: doc.organizationId,
        contactId: doc.contactId,
        customerSnapshot: doc.customerSnapshot,
        docDate: today,
        placeOfSupplyStateCode: doc.placeOfSupplyStateCode,
        placeOfSupplyKind: doc.placeOfSupplyKind,
        subtotal: '0',
        cgst: '0',
        sgst: '0',
        igst: '0',
        total: '0',
        amountInWords: 'Rupees Zero Only',
        status: 'draft',
        notes: `Credit note against ${doc.docNumber}`,
        parentDocId: id,
        createdBy: session.user.id,
      });
    });

    await writeAuditLog({
      orgId,
      userId: session.user.id,
      action: 'sales_doc.tax_invoice.cancelled',
      entityType: 'sales_doc',
      entityId: id,
      metadata: { creditNoteDocNumber: seq.docNumber },
    });

    safeRevalidate('/sales');
    safeRevalidate(`/sales/${id}`);
    logger.info('Tax invoice cancelled; credit note stub created', {
      actor: session.user.id,
      invoiceId: id,
      creditNoteDocNumber: seq.docNumber,
    });

    return { ok: true, id };
  } catch (err) {
    logger.error('cancelTaxInvoice failed', { error: err });
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}
