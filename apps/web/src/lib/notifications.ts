import 'server-only';
import { logger } from '@/lib/logger';
import { sendCustomerDocEmail } from '@/lib/mailer';
import { generateSalesDocPdf } from '@/lib/pdf/generate';

export interface CustomerContact {
  legalName: string;
  tradeName?: string | null;
  primaryEmail?: string | null;
}

export interface SalesDocNotifyInput {
  docType: 'quotation' | 'proforma' | 'tax_invoice';
  docNumber: string;
  docDate: Date;
  validUntil?: Date | null;
  total: number;
  lines: Array<{ description: string; qty: number; unitRate: number; lineTotal: number }>;
  notes?: string | null;
  customer: CustomerContact;
  orgName?: string;
  orgEmail?: string;
  docActionUrl?: string;
  docActionLabel?: string;
  docId?: string;
  orgId?: string;
}

export interface StatusNotifyInput {
  docType: string;
  docNumber: string;
  newStatus: string;
  total: number;
  customer: CustomerContact;
  orgEmail?: string;
}

const INR = (n: number) =>
  n.toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export async function notifyCustomerDocCreated(input: SalesDocNotifyInput): Promise<void> {
  const { customer } = input;

  if (!customer.primaryEmail) {
    logger.warn('Customer has no email — notification skipped', {
      docNumber: input.docNumber,
      customer: customer.legalName,
    });
    return;
  }

  const pdfResult =
    input.docId && input.orgId
      ? await generateSalesDocPdf(input.docId, input.orgId).catch(() => null)
      : null;

  void sendCustomerDocEmail({
    to: customer.primaryEmail,
    customerName: customer.tradeName ?? customer.legalName,
    docType: input.docType,
    docNumber: input.docNumber,
    docDate: input.docDate,
    validUntil: input.validUntil,
    total: input.total,
    lines: input.lines,
    notes: input.notes,
    orgName: input.orgName,
    orgEmail: input.orgEmail,
    docActionUrl: input.docActionUrl,
    docActionLabel: input.docActionLabel,
    pdfBuffer: pdfResult?.buffer,
    pdfFilename: pdfResult?.filename,
  }).catch((err) =>
    logger.error('notifyCustomerDocCreated email failed', {
      docNumber: input.docNumber,
      error: err,
    }),
  );
}

const STATUS_LABELS: Record<string, string> = {
  submitted: 'submitted for payment',
  advance_received: 'advance payment received',
  accepted: 'accepted',
  cancelled: 'cancelled',
};

const DOC_LABELS_STATUS: Record<string, string> = {
  quotation: 'Quotation',
  proforma: 'Proforma Invoice',
  tax_invoice: 'Tax Invoice',
};

export async function notifyCustomerStatusChange(input: StatusNotifyInput): Promise<void> {
  const { customer } = input;
  const customerEmail = customer.primaryEmail;

  if (!customerEmail) {
    logger.warn('Customer has no email — status notification skipped', {
      docNumber: input.docNumber,
    });
    return;
  }

  const name = customer.tradeName ?? customer.legalName;
  const docLabel = DOC_LABELS_STATUS[input.docType] ?? input.docType;
  const statusLabel = STATUS_LABELS[input.newStatus] ?? input.newStatus;
  const orgEmail = input.orgEmail ?? 'accounts@rapidcircuitry.com';

  const subject = `${docLabel} ${input.docNumber} — ${statusLabel}`;
  const bodyHtml = `
    <div style="font-family:sans-serif;color:#0f172a;max-width:600px;margin:0 auto">
      <div style="background:#0f172a;padding:20px 28px;border-radius:8px 8px 0 0">
        <span style="font-weight:800;font-size:18px"><span style="color:#fff">RAPID</span><span style="color:#10B981">CIRCUITRY</span></span>
      </div>
      <div style="background:#fff;padding:24px 28px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 8px 8px">
        <p style="font-size:15px">Dear <strong>${name}</strong>,</p>
        <p style="font-size:14px;color:#475569">Your <strong>${docLabel} ${input.docNumber}</strong> for <strong>${INR(input.total)}</strong> has been <strong>${statusLabel}</strong>.</p>
        <p style="font-size:13px;color:#94a3b8;margin-top:24px">For queries: <a href="mailto:${orgEmail}" style="color:#10B981">${orgEmail}</a></p>
      </div>
    </div>`;

  void import('@/lib/mailer')
    .then(({ sendRawEmail }) => sendRawEmail({ to: customerEmail, subject, html: bodyHtml }))
    .then((result) => {
      if (result.ok)
        logger.info('Status change email sent', {
          docNumber: input.docNumber,
          to: customer.primaryEmail,
          status: input.newStatus,
        });
      else
        logger.error('Status change email failed', {
          docNumber: input.docNumber,
          error: result.error,
        });
    })
    .catch((err) =>
      logger.error('Status change email exception', { docNumber: input.docNumber, error: err }),
    );
}
