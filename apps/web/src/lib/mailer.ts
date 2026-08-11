import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '@/lib/env';
import { escapeHtml } from '@/lib/escape-html';
import { logger } from '@/lib/logger';
import nodemailer from 'nodemailer';

function createTransport() {
  return nodemailer.createTransport({
    host: env.EMAIL_SERVER_HOST,
    port: env.EMAIL_SERVER_PORT,
    // Port 465 requires an implicit TLS connection (e.g. Gmail); 587/1025 use STARTTLS or plain.
    secure: env.EMAIL_SERVER_PORT === 465,
    auth: env.EMAIL_SERVER_USER
      ? { user: env.EMAIL_SERVER_USER, pass: env.EMAIL_SERVER_PASSWORD }
      : undefined,
    tls: { rejectUnauthorized: false },
  });
}

export interface PoEmailLine {
  description: string;
  hsnSac: string;
  qty: number;
  unitRate: number;
  lineTotal: number;
}

export interface SendPoApprovalEmailInput {
  to: string;
  poNumber: string;
  supplierName: string;
  total: number;
  docDate: Date;
  expectedDeliveryDate?: Date | null;
  lines: PoEmailLine[];
  notes?: string | null;
  orgName?: string;
  /** PDF buffer to attach (the PO document). */
  pdfBuffer?: Buffer;
  pdfFilename?: string;
  /** Override the email heading — e.g. "Purchase Order" instead of "Approved". */
  heading?: string;
}

const INR = (n: number) =>
  n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

function buildPoHtml(input: SendPoApprovalEmailInput): string {
  const dateStr = input.docDate.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const deliveryStr = input.expectedDeliveryDate
    ? input.expectedDeliveryDate.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';

  // Purchase orders are quantity-only documents — no pricing is captured, so the
  // email omits Rate/Amount columns and the total (they would always be 0).
  const lineRows = input.lines
    .map(
      (l, i) => `
    <tr style="background:${i % 2 === 0 ? '#f9fafb' : '#ffffff'}">
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb">${l.description}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:center">${l.hsnSac}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right">${l.qty}</td>
    </tr>`,
    )
    .join('');

  const org = input.orgName ?? 'RapidCircuitry';

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Purchase Order ${input.poNumber}</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#111827;margin:0;padding:0;background:#f3f4f6">
  <div style="max-width:680px;margin:32px auto;background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.1)">
    <div style="background:#10B981;padding:24px 32px">
      <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:700">${input.heading ?? 'Purchase Order Approved'}</h1>
      <p style="color:#d1fae5;margin:4px 0 0;font-size:14px">${org}</p>
    </div>

    <div style="padding:24px 32px">
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
        <tr>
          <td style="padding:6px 0;font-size:14px;color:#6b7280;width:160px">PO Number</td>
          <td style="padding:6px 0;font-size:14px;font-weight:600;font-family:monospace">${input.poNumber}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;font-size:14px;color:#6b7280">Supplier</td>
          <td style="padding:6px 0;font-size:14px;font-weight:600">${input.supplierName}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;font-size:14px;color:#6b7280">Date</td>
          <td style="padding:6px 0;font-size:14px">${dateStr}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;font-size:14px;color:#6b7280">Expected delivery</td>
          <td style="padding:6px 0;font-size:14px">${deliveryStr}</td>
        </tr>
      </table>

      <h2 style="font-size:15px;font-weight:600;margin:0 0 12px">Line Items</h2>
      <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden">
        <thead>
          <tr style="background:#f3f4f6">
            <th style="padding:10px 12px;text-align:left;font-weight:600;border-bottom:2px solid #e5e7eb">Description</th>
            <th style="padding:10px 12px;text-align:center;font-weight:600;border-bottom:2px solid #e5e7eb">HSN/SAC</th>
            <th style="padding:10px 12px;text-align:right;font-weight:600;border-bottom:2px solid #e5e7eb">Qty</th>
          </tr>
        </thead>
        <tbody>${lineRows}</tbody>
      </table>

      ${input.notes ? `<div style="margin-top:20px;padding:12px 16px;background:#f9fafb;border-radius:6px;font-size:13px;color:#374151"><strong>Notes:</strong> ${input.notes}</div>` : ''}

      <p style="margin-top:24px;font-size:13px;color:#6b7280">
        Please arrange dispatch as per the expected delivery date. For any queries, reply to this email or contact ${org} accounts team.
      </p>
    </div>

    <div style="padding:16px 32px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af">
      This is an automated message from ${org} accounting system. Do not reply to this address.
    </div>
  </div>
</body>
</html>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Customer notification emails
// ─────────────────────────────────────────────────────────────────────────────

export interface CustomerDocEmailInput {
  to: string;
  customerName: string;
  docType: 'quotation' | 'proforma' | 'tax_invoice';
  docNumber: string;
  docDate: Date;
  validUntil?: Date | null;
  total: number;
  lines: Array<{ description: string; qty: number; unitRate: number; lineTotal: number }>;
  notes?: string | null;
  /** PDF buffer to attach — when present the email body is simplified to a cover note. */
  pdfBuffer?: Buffer;
  pdfFilename?: string;
  orgName?: string;
  orgEmail?: string;
  orgPhone?: string;
  /** URL embedded in the email as a one-click action button. */
  docActionUrl?: string;
  /** Button label, e.g. "Accept Quotation" or "Confirm Advance Payment". */
  docActionLabel?: string;
}

const DOC_LABELS: Record<CustomerDocEmailInput['docType'], string> = {
  quotation: 'Quotation',
  proforma: 'Proforma Invoice',
  tax_invoice: 'Tax Invoice',
};

const DOC_TAGLINE: Record<CustomerDocEmailInput['docType'], string> = {
  quotation: 'Please review this quotation and let us know if you would like to proceed.',
  proforma: 'Please use this proforma invoice for advance payment reference.',
  tax_invoice: 'This is your official tax invoice. Please retain it for your records.',
};

function buildCustomerDocHtml(input: CustomerDocEmailInput): string {
  const label = DOC_LABELS[input.docType];
  const org = input.orgName ?? 'Rapid Circuitry';
  const dateStr = input.docDate.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const validStr = input.validUntil
    ? input.validUntil.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : null;

  // When a PDF is attached, use a clean cover-note body instead of repeating all line items
  const body = input.pdfBuffer
    ? `
      <p style="margin:0 0 20px;font-size:15px;color:#334155">
        Dear <strong>${input.customerName}</strong>,
      </p>
      <p style="margin:0 0 20px;font-size:14px;color:#475569;line-height:1.7">
        ${DOC_TAGLINE[input.docType]}
      </p>
      <p style="margin:0 0 24px;font-size:14px;color:#475569;line-height:1.7">
        Please find attached <strong>${label} ${input.docNumber}</strong> dated ${dateStr}
        for <strong style="color:#0f172a">${INR(input.total)}</strong>${validStr ? `, valid until ${validStr}` : ''}.
      </p>
      ${input.notes ? `<div style="margin-bottom:24px;padding:12px 16px;background:#f8fafc;border-left:3px solid #10B981;border-radius:0 6px 6px 0;font-size:13px;color:#475569"><strong style="color:#0f172a">Notes:</strong> ${input.notes}</div>` : ''}
    `
    : `
      <p style="margin:0 0 20px;font-size:15px;color:#334155">
        Dear <strong>${input.customerName}</strong>,
      </p>
      <p style="margin:0 0 24px;font-size:14px;color:#64748b;line-height:1.6">
        ${DOC_TAGLINE[input.docType]}
      </p>
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px;background:#f8fafc;border-radius:8px;border:1px solid #e2e8f0">
        <tr><td style="padding:10px 16px;font-size:13px;color:#64748b;width:140px;border-bottom:1px solid #e2e8f0">Document No.</td>
            <td style="padding:10px 16px;font-size:13px;font-weight:600;font-family:monospace;border-bottom:1px solid #e2e8f0">${input.docNumber}</td></tr>
        <tr><td style="padding:10px 16px;font-size:13px;color:#64748b;border-bottom:${validStr ? '1px solid #e2e8f0' : 'none'}">Date</td>
            <td style="padding:10px 16px;font-size:13px;border-bottom:${validStr ? '1px solid #e2e8f0' : 'none'}">${dateStr}</td></tr>
        ${
          validStr
            ? `<tr><td style="padding:10px 16px;font-size:13px;color:#64748b">Valid Until</td>
            <td style="padding:10px 16px;font-size:13px">${validStr}</td></tr>`
            : ''
        }
      </table>
      <div style="overflow-x:auto;-webkit-overflow-scrolling:touch;margin-bottom:4px">
      <table style="min-width:480px;width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden">
        <thead><tr style="background:#0f172a">
          <th style="padding:10px 14px;text-align:left;font-weight:600;color:#ffffff;font-size:12px">Description</th>
          <th style="padding:10px 14px;text-align:right;font-weight:600;color:#ffffff;font-size:12px">Qty</th>
          <th style="padding:10px 14px;text-align:right;font-weight:600;color:#ffffff;font-size:12px">Rate</th>
          <th style="padding:10px 14px;text-align:right;font-weight:600;color:#ffffff;font-size:12px">Amount</th>
        </tr></thead>
        <tbody>${input.lines
          .map(
            (l, i) => `
          <tr style="background:${i % 2 === 0 ? '#f8fafc' : '#ffffff'}">
            <td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#1e293b">${l.description}</td>
            <td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;text-align:right;color:#475569">${l.qty}</td>
            <td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;text-align:right;color:#475569">${INR(l.unitRate)}</td>
            <td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;text-align:right;font-weight:600;color:#0f172a">${INR(l.lineTotal)}</td>
          </tr>`,
          )
          .join('')}</tbody>
        <tfoot><tr style="background:#0f172a">
          <td colspan="3" style="padding:12px 14px;font-weight:700;text-align:right;color:#ffffff;font-size:14px">Total</td>
          <td style="padding:12px 14px;font-weight:700;text-align:right;color:#10B981;font-size:16px">${INR(input.total)}</td>
        </tr></tfoot>
      </table></div>
      ${input.notes ? `<div style="margin-top:16px;padding:12px 16px;background:#f8fafc;border-left:3px solid #10B981;border-radius:0 6px 6px 0;font-size:13px;color:#475569"><strong style="color:#0f172a">Notes:</strong> ${input.notes}</div>` : ''}
    `;

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${label} ${input.docNumber}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,sans-serif;color:#0f172a">
  <div style="max-width:660px;margin:32px auto;background:#ffffff;border-radius:10px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08)">
    <div style="background:#0f172a;padding:28px 32px;display:flex;align-items:center">
      <div>
        <div style="font-size:20px;font-weight:800;letter-spacing:0.06em">
          <span style="color:#ffffff">RAPID</span><span style="color:#10B981">CIRCUITRY</span>
        </div>
        <div style="color:#94a3b8;font-size:12px;margin-top:2px">Electronics &amp; Engineering</div>
      </div>
      <div style="margin-left:auto;text-align:right">
        <div style="background:#10B981;color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.1em;padding:4px 12px;border-radius:4px;text-transform:uppercase">${label}</div>
        <div style="color:#64748b;font-size:11px;font-family:monospace;margin-top:6px">${input.docNumber}</div>
      </div>
    </div>
    <div style="padding:28px 32px">
      ${body}
      ${
        input.docActionUrl
          ? `
      <div style="margin-top:32px;text-align:center">
        <a href="${input.docActionUrl}" style="display:inline-block;background:#10B981;color:#ffffff;font-weight:700;font-size:15px;padding:14px 36px;border-radius:8px;text-decoration:none;letter-spacing:0.02em">
          ${input.docActionLabel ?? 'Take Action'}
        </a>
        <p style="margin-top:10px;font-size:11px;color:#94a3b8">
          Clicking this button automatically records your response — no login required.<br>This link is valid for 30 days.
        </p>
      </div>`
          : ''
      }
      <p style="margin-top:28px;font-size:13px;color:#94a3b8;line-height:1.6">
        For queries, reply to this email${input.orgEmail ? ` or write to <a href="mailto:${input.orgEmail}" style="color:#10B981">${input.orgEmail}</a>` : ''}.
        ${input.orgPhone ? `Call us at ${input.orgPhone}.` : ''}
      </p>
    </div>
    <div style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;text-align:center">
      This is an automated message from ${org}. Please do not reply directly to this email.
    </div>
  </div>

</body>
</html>`;
}

export async function sendCustomerDocEmail(
  input: CustomerDocEmailInput,
): Promise<{ ok: boolean; error?: string }> {
  const label = DOC_LABELS[input.docType];
  const subject = `${label} ${input.docNumber} — ${INR(input.total)}`;

  try {
    const transport = createTransport();
    await transport.sendMail({
      from: env.EMAIL_FROM,
      to: input.to,
      subject,
      html: buildCustomerDocHtml(input),
      attachments: input.pdfBuffer
        ? [
            {
              filename: input.pdfFilename ?? `${DOC_LABELS[input.docType]}-${input.docNumber}.pdf`,
              content: input.pdfBuffer,
              contentType: 'application/pdf',
            },
          ]
        : undefined,
    });
    logger.info('Customer doc email sent', {
      docNumber: input.docNumber,
      to: input.to,
      type: input.docType,
      hasPdf: !!input.pdfBuffer,
    });
    return { ok: true };
  } catch (err) {
    logger.error('Customer doc email failed', {
      docNumber: input.docNumber,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, error: err instanceof Error ? err.message : 'Email send failed' };
  }
}

export interface MilestoneEmailInput {
  to: string;
  customerName: string;
  projectName: string;
  milestoneName: string;
  percentComplete: number;
  /** Public, no-login project-progress link. */
  viewUrl?: string;
  orgName?: string;
  orgEmail?: string;
  orgPhone?: string;
}

/**
 * Shared branded shell for project client emails — same chrome (header / card /
 * progress bar / action button / footer) as the customer quotation & proforma
 * emails, so milestone + share emails are visually identical.
 */
function buildProjectEmailHtml(opts: {
  title: string;
  badge: string;
  customerName: string;
  bodyHtml: string;
  percentComplete: number;
  viewUrl?: string;
  viewLabel?: string;
  orgName?: string;
  orgEmail?: string;
  orgPhone?: string;
}): string {
  const org = opts.orgName ?? 'Rapid Circuitry';
  const customer = escapeHtml(opts.customerName);
  const pct = Math.max(0, Math.min(100, Math.round(opts.percentComplete)));

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(opts.title)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,sans-serif;color:#0f172a">
  <div style="max-width:660px;margin:32px auto;background:#ffffff;border-radius:10px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08)">
    <div style="background:#0f172a;padding:28px 32px;display:flex;align-items:center">
      <div>
        <div style="font-size:20px;font-weight:800;letter-spacing:0.06em">
          <span style="color:#ffffff">RAPID</span><span style="color:#10B981">CIRCUITRY</span>
        </div>
        <div style="color:#94a3b8;font-size:12px;margin-top:2px">Electronics &amp; Engineering</div>
      </div>
      <div style="margin-left:auto;text-align:right">
        <div style="background:#10B981;color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.1em;padding:4px 12px;border-radius:4px;text-transform:uppercase">${escapeHtml(opts.badge)}</div>
      </div>
    </div>
    <div style="padding:28px 32px">
      <p style="margin:0 0 20px;font-size:15px;color:#334155">Dear <strong>${customer}</strong>,</p>
      ${opts.bodyHtml}
      <table style="width:100%;border-collapse:collapse;margin-bottom:8px;background:#f8fafc;border-radius:8px;border:1px solid #e2e8f0">
        <tr><td style="padding:10px 16px;font-size:13px;color:#64748b;width:160px">Overall progress</td>
            <td style="padding:10px 16px;font-size:13px;font-weight:700;color:#0f172a">${pct}% complete</td></tr>
      </table>
      <div style="height:8px;width:100%;background:#e2e8f0;border-radius:9999px;overflow:hidden;margin-bottom:4px">
        <div style="height:8px;width:${pct}%;background:#10B981"></div>
      </div>
      ${
        opts.viewUrl
          ? `
      <div style="margin-top:32px;text-align:center">
        <a href="${escapeHtml(opts.viewUrl)}" style="display:inline-block;background:#10B981;color:#ffffff;font-weight:700;font-size:15px;padding:14px 36px;border-radius:8px;text-decoration:none;letter-spacing:0.02em">
          ${escapeHtml(opts.viewLabel ?? 'View Project Progress')}
        </a>
        <p style="margin-top:10px;font-size:11px;color:#94a3b8">
          Opens your live project dashboard — no login required.<br>This link is valid for 90 days.
        </p>
      </div>`
          : ''
      }
      <p style="margin-top:28px;font-size:13px;color:#94a3b8;line-height:1.6">
        For queries, reply to this email${opts.orgEmail ? ` or write to <a href="mailto:${escapeHtml(opts.orgEmail)}" style="color:#10B981">${escapeHtml(opts.orgEmail)}</a>` : ''}.
        ${opts.orgPhone ? `Call us at ${escapeHtml(opts.orgPhone)}.` : ''}
      </p>
    </div>
    <div style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;text-align:center">
      This is an automated message from ${escapeHtml(org)}. Please do not reply directly to this email.
    </div>
  </div>
</body>
</html>`;
}

export async function sendMilestoneEmail(
  input: MilestoneEmailInput,
): Promise<{ ok: boolean; error?: string }> {
  const subject = `${input.projectName} — milestone reached: ${input.milestoneName}`;
  const html = buildProjectEmailHtml({
    title: `${input.projectName} — milestone reached`,
    badge: 'Milestone',
    customerName: input.customerName,
    bodyHtml: `
      <p style="margin:0 0 20px;font-size:14px;color:#475569;line-height:1.7">
        Good news — your project <strong style="color:#0f172a">${escapeHtml(input.projectName)}</strong> has reached a new milestone:
      </p>
      <div style="margin:0 0 24px;padding:14px 16px;background:#f8fafc;border-left:3px solid #10B981;border-radius:0 6px 6px 0;font-size:15px;font-weight:600;color:#0f172a">
        ✅ ${escapeHtml(input.milestoneName)}
      </div>`,
    percentComplete: input.percentComplete,
    viewUrl: input.viewUrl,
    orgName: input.orgName,
    orgEmail: input.orgEmail,
    orgPhone: input.orgPhone,
  });
  try {
    const transport = createTransport();
    await transport.sendMail({ from: env.EMAIL_FROM, to: input.to, subject, html });
    logger.info('Milestone email sent', { to: input.to, project: input.projectName });
    return { ok: true };
  } catch (err) {
    logger.error('Milestone email failed', {
      project: input.projectName,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, error: err instanceof Error ? err.message : 'Email send failed' };
  }
}

export interface ProjectShareEmailInput {
  to: string;
  customerName: string;
  projectName: string;
  percentComplete: number;
  /** Public, no-login project-progress link. */
  viewUrl?: string;
  orgName?: string;
  orgEmail?: string;
  orgPhone?: string;
}

/**
 * "Your project is now online" email, sent when a project is first published to
 * the client. Same branded chrome as the milestone/quotation emails.
 */
export async function sendProjectShareEmail(
  input: ProjectShareEmailInput,
): Promise<{ ok: boolean; error?: string }> {
  const subject = `${input.projectName} — follow your project progress`;
  const html = buildProjectEmailHtml({
    title: `${input.projectName} — project progress`,
    badge: 'Project',
    customerName: input.customerName,
    bodyHtml: `
      <p style="margin:0 0 24px;font-size:14px;color:#475569;line-height:1.7">
        We’ve set up a live progress page for your project
        <strong style="color:#0f172a">${escapeHtml(input.projectName)}</strong>. You can check
        milestones, deliverables and updates any time — here’s where it stands today:
      </p>`,
    percentComplete: input.percentComplete,
    viewUrl: input.viewUrl,
    viewLabel: 'Open Project Dashboard',
    orgName: input.orgName,
    orgEmail: input.orgEmail,
    orgPhone: input.orgPhone,
  });
  try {
    const transport = createTransport();
    await transport.sendMail({ from: env.EMAIL_FROM, to: input.to, subject, html });
    logger.info('Project share email sent', { to: input.to, project: input.projectName });
    return { ok: true };
  } catch (err) {
    logger.error('Project share email failed', {
      project: input.projectName,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, error: err instanceof Error ? err.message : 'Email send failed' };
  }
}

export async function sendRawEmail(input: {
  to: string;
  subject: string;
  html: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const transport = createTransport();
    await transport.sendMail({
      from: env.EMAIL_FROM,
      to: input.to,
      subject: input.subject,
      html: input.html,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Email send failed' };
  }
}

export async function sendPoApprovalEmail(
  input: SendPoApprovalEmailInput,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const transport = createTransport();
    await transport.sendMail({
      from: env.EMAIL_FROM,
      to: input.to,
      subject: `Purchase Order ${input.poNumber} — ${input.heading ?? 'Approved'}`,
      html: buildPoHtml(input),
      attachments: input.pdfBuffer
        ? [
            {
              filename: input.pdfFilename ?? `PO-${input.poNumber}.pdf`.replace(/[/\\]/g, '-'),
              content: input.pdfBuffer,
              contentType: 'application/pdf',
            },
          ]
        : undefined,
    });

    logger.info('PO email sent', {
      poNumber: input.poNumber,
      to: input.to,
      hasPdf: !!input.pdfBuffer,
    });
    return { ok: true };
  } catch (err) {
    logger.error('PO approval email exception', {
      poNumber: input.poNumber,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, error: err instanceof Error ? err.message : 'Email send failed' };
  }
}

/* ─── Task completion email ─────────────────────────────────────────────── */

export interface SendTaskCompletionEmailInput {
  to: string;
  customerName: string | null;
  orgName: string;
  task: {
    title: string;
    description?: string;
    completionNote: string;
    attachments: Array<{ path: string; name: string; mimeType: string }>;
  };
}

function buildTaskEmailHtml(input: SendTaskCompletionEmailInput, imageCids: string[]): string {
  const imageBlocks = imageCids
    .map(
      (cid, i) =>
        `<div style="margin-top:12px"><img src="cid:${cid}" alt="Attachment ${i + 1}" style="max-width:100%;border-radius:6px;border:1px solid #e2e8f0"></div>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,sans-serif;color:#0f172a">
  <div style="max-width:660px;margin:32px auto;background:#ffffff;border-radius:10px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08)">

    <!-- Header -->
    <div style="background:#0f172a;padding:28px 32px;display:flex;align-items:center">
      <div>
        <div style="font-size:20px;font-weight:800;letter-spacing:0.06em">
          <span style="color:#ffffff">RAPID</span><span style="color:#10B981">CIRCUITRY</span>
        </div>
        <div style="color:#94a3b8;font-size:12px;margin-top:2px">Electronics &amp; Engineering</div>
      </div>
      <div style="margin-left:auto">
        <div style="background:#10B981;color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.1em;padding:4px 12px;border-radius:4px;text-transform:uppercase">Task Update</div>
      </div>
    </div>

    <!-- Body -->
    <div style="padding:28px 32px">
      <p style="margin:0 0 20px;font-size:15px;color:#334155">
        Dear <strong>${input.customerName ?? input.orgName}</strong>,
      </p>
      <p style="margin:0 0 24px;font-size:14px;color:#64748b;line-height:1.6">
        We're pleased to inform you that the following task has been completed.
      </p>

      <!-- Task card -->
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:20px;margin-bottom:24px">
        <div style="font-size:16px;font-weight:700;color:#0f172a;margin-bottom:8px">${input.task.title}</div>
        ${input.task.description ? `<div style="font-size:13px;color:#64748b;margin-bottom:12px;line-height:1.6">${input.task.description}</div>` : ''}
        <div style="border-top:1px solid #e2e8f0;padding-top:12px;margin-top:4px">
          <div style="font-size:12px;font-weight:600;color:#64748b;letter-spacing:0.06em;margin-bottom:6px">COMPLETION NOTE</div>
          <div style="font-size:14px;color:#0f172a;line-height:1.6">${input.task.completionNote}</div>
        </div>
        ${imageBlocks}
      </div>

      <p style="margin-top:28px;font-size:13px;color:#94a3b8;line-height:1.6">
        For queries, reply to this email or write to <a href="mailto:accounts@rapidcircuitry.com" style="color:#10B981">accounts@rapidcircuitry.com</a>.
      </p>
    </div>

    <!-- Footer -->
    <div style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;text-align:center">
      This is an automated message from Rapid Circuitry. Please do not reply directly to this email.
    </div>
  </div>
</body>
</html>`;
}

export async function sendTaskCompletionEmail(
  input: SendTaskCompletionEmailInput,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const rawUploadsDir = process.env.UPLOADS_DIR ?? '/tmp/uploads';
    if (!fs.existsSync(rawUploadsDir)) fs.mkdirSync(rawUploadsDir, { recursive: true });
    const uploadsDir = fs.realpathSync(rawUploadsDir);

    // Build nodemailer attachments + collect cids for inline images
    const imageAttachments: nodemailer.SendMailOptions['attachments'] = [];
    const imageCids: string[] = [];

    for (let i = 0; i < input.task.attachments.length; i++) {
      const att = input.task.attachments[i];
      if (!att) continue;
      // Path traversal guard: resolve and confirm the file stays within uploadsDir
      let filePath: string;
      try {
        filePath = fs.realpathSync(path.join(uploadsDir, att.path));
      } catch {
        continue; // file doesn't exist or path is invalid — skip
      }
      if (!filePath.startsWith(uploadsDir + path.sep)) continue; // outside uploads — skip

      if (att.mimeType.startsWith('image/')) {
        const cid = `task-img-${i}@rapidcircuitry`;
        imageCids.push(cid);
        imageAttachments.push({
          filename: att.name,
          path: filePath,
          cid,
          contentType: att.mimeType,
        });
      } else {
        imageAttachments.push({ filename: att.name, path: filePath, contentType: att.mimeType });
      }
    }

    const transport = createTransport();
    await transport.sendMail({
      from: env.EMAIL_FROM,
      to: input.to,
      subject: `Task Completed: ${input.task.title} — ${input.orgName}`,
      html: buildTaskEmailHtml(input, imageCids),
      attachments: imageAttachments,
    });

    logger.info('Task completion email sent', { to: input.to, task: input.task.title });
    return { ok: true };
  } catch (err) {
    logger.error('Task email failed', { error: err instanceof Error ? err.message : String(err) });
    return { ok: false, error: err instanceof Error ? err.message : 'Email send failed' };
  }
}
