import 'server-only';

import { getCompanyConfig } from '@/lib/company-config';
import { amountInWordsIndian } from '@/lib/utils';
import { getCertificate } from '@/server/queries/certificates';
import { getDeliveryFull } from '@/server/queries/deliveries';
import { getPurchaseOrderFull } from '@/server/queries/purchase-orders';
import { getSalesDocWithLines } from '@/server/queries/sales-docs';
import { type DocumentProps, renderToBuffer } from '@react-pdf/renderer';
import QRCode from 'qrcode';
import { type ReactElement, createElement } from 'react';
import { CertificatePdf } from './certificate';
import { DeliveryChallanPdf } from './delivery-challan';
import { PurchaseOrderPdf } from './purchase-order';
import { SalesDocPdf } from './sales-doc';
import type { PdfCustomerSnapshot } from './sales-doc';

async function companyBlock() {
  const cfg = await getCompanyConfig();
  return {
    legalName: cfg.legalEntity.tradeName ?? cfg.legalEntity.name,
    subtitle: `(A brand of ${cfg.legalEntity.name})`,
    addressLines: [
      cfg.registeredAddress.line1,
      `${cfg.registeredAddress.city}, ${cfg.registeredAddress.state} ${cfg.registeredAddress.pincode}`.trim(),
      cfg.contact.phone
        ? `State : ${cfg.registeredAddress.stateCode} - ${cfg.registeredAddress.state}   ·   Phone : ${cfg.contact.phone}`
        : `State : ${cfg.registeredAddress.stateCode} - ${cfg.registeredAddress.state}`,
      `${cfg.contact.ceoEmail}   ·   ${cfg.contact.website}`,
      cfg.gst.gstin
        ? `GST No : ${cfg.gst.gstin}   ·   PAN No : ${cfg.legalEntity.pan || '—'}`
        : null,
    ].filter(Boolean) as string[],
  };
}

export async function generateSalesDocPdf(
  docId: string,
  orgId: string,
): Promise<{ buffer: Buffer; filename: string } | null> {
  const doc = await getSalesDocWithLines(docId, orgId);
  if (!doc) return null;

  const cfg = await getCompanyConfig();
  const snap = (doc.customerSnapshot ?? {}) as PdfCustomerSnapshot;

  const props = {
    docType: doc.type as 'quotation' | 'proforma' | 'tax_invoice',
    docNumber: doc.docNumber,
    docDate: doc.docDate instanceof Date ? doc.docDate : new Date(doc.docDate),
    validUntil: doc.validUntil
      ? doc.validUntil instanceof Date
        ? doc.validUntil
        : new Date(doc.validUntil)
      : null,
    placeOfSupplyKind: doc.placeOfSupplyKind,
    customer: snap,
    lines: doc.lines.map((l) => ({
      position: l.position,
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
    })),
    subtotal: doc.subtotal,
    cgst: doc.cgst,
    sgst: doc.sgst,
    igst: doc.igst,
    total: doc.total,
    amountInWords: amountInWordsIndian(Number(doc.total)),
    notes: doc.notes,
    company: {
      legalName: cfg.legalEntity.tradeName ?? cfg.legalEntity.name,
      subtitle: `(A brand of ${cfg.legalEntity.name})`,
      addressLines: [
        cfg.registeredAddress.line1,
        `${cfg.registeredAddress.city}, ${cfg.registeredAddress.state} ${cfg.registeredAddress.pincode}`.trim(),
        cfg.contact.phone
          ? `State : ${cfg.registeredAddress.stateCode} - ${cfg.registeredAddress.state}   ·   Phone : ${cfg.contact.phone}`
          : `State : ${cfg.registeredAddress.stateCode} - ${cfg.registeredAddress.state}`,
        `${cfg.contact.ceoEmail}   ·   ${cfg.contact.website}`,
        cfg.gst.gstin
          ? `GST No : ${cfg.gst.gstin}   ·   PAN No : ${cfg.legalEntity.pan || '—'}`
          : null,
      ].filter(Boolean) as string[],
    },
  };

  const buffer = await renderToBuffer(
    createElement(SalesDocPdf, props) as ReactElement<DocumentProps>,
  );

  const label: Record<string, string> = {
    quotation: 'Quotation',
    proforma: 'Proforma',
    tax_invoice: 'Invoice',
  };

  return {
    buffer,
    filename: `${label[doc.type] ?? 'Document'}-${doc.docNumber}.pdf`,
  };
}

export async function generatePoPdf(
  poId: string,
  orgId: string,
): Promise<{
  buffer: Buffer;
  filename: string;
  po: Awaited<ReturnType<typeof getPurchaseOrderFull>>;
} | null> {
  const po = await getPurchaseOrderFull(poId, orgId);
  if (!po) return null;

  const sup = po.supplierSnapshot as {
    legalName?: string;
    tradeName?: string;
    gstin?: string;
    billingAddress?: {
      line1?: string;
      city?: string;
      state?: string;
      stateCode?: string;
      pincode?: string;
    };
    contact?: { name?: string };
  };

  const props = {
    docNumber: po.docNumber,
    docDate: po.docDate instanceof Date ? po.docDate : new Date(po.docDate),
    expectedDeliveryDate: po.expectedDeliveryDate
      ? po.expectedDeliveryDate instanceof Date
        ? po.expectedDeliveryDate
        : new Date(po.expectedDeliveryDate)
      : null,
    supplier: {
      legalName: sup.legalName ?? po.supplierName,
      tradeName: sup.tradeName,
      gstin: sup.gstin,
      billingAddress: sup.billingAddress,
    },
    contactName: sup.contact?.name ?? null,
    lines: po.lines,
    subtotal: po.subtotal,
    cgst: po.cgst,
    sgst: po.sgst,
    igst: po.igst,
    total: po.total,
    amountInWords: amountInWordsIndian(Number(po.total)),
    notes: po.notes,
    company: await companyBlock(),
  };

  const buffer = await renderToBuffer(
    createElement(PurchaseOrderPdf, props) as ReactElement<DocumentProps>,
  );

  return { buffer, filename: `PO-${po.docNumber}.pdf`, po };
}

export async function generateDeliveryChallanPdf(
  deliveryId: string,
  orgId: string,
): Promise<{ buffer: Buffer; filename: string } | null> {
  const delivery = await getDeliveryFull(deliveryId, orgId);
  if (!delivery) return null;
  if (delivery.direction !== 'outbound') return null;
  if (!delivery.docNumber) return null;

  const cfg = await getCompanyConfig();

  const props: import('./delivery-challan').DeliveryChallanPdfProps = {
    docNumber: delivery.docNumber,
    docDate: delivery.docDate instanceof Date ? delivery.docDate : new Date(delivery.docDate),
    consignee: {
      name: delivery.toFromName,
      address: delivery.toFromAddress ?? '',
    },
    transport: {
      vehicleNumber: delivery.vehicleNumber,
      transporterName: delivery.transporterName,
      eWayBillNumber: delivery.eWayBillNumber,
      refDocNumber: delivery.refDocNumber,
    },
    lines: delivery.lines,
    notes: delivery.notes,
    company: {
      legalName: cfg.legalEntity.tradeName ?? cfg.legalEntity.name,
      subtitle: `(A brand of ${cfg.legalEntity.name})`,
      gstin: cfg.gst.gstin,
      addressLines: [
        cfg.registeredAddress.line1,
        `${cfg.registeredAddress.city}, ${cfg.registeredAddress.state} ${cfg.registeredAddress.pincode}`.trim(),
        cfg.contact.phone
          ? `State : ${cfg.registeredAddress.stateCode} - ${cfg.registeredAddress.state}   ·   Phone : ${cfg.contact.phone}`
          : `State : ${cfg.registeredAddress.stateCode} - ${cfg.registeredAddress.state}`,
        `${cfg.contact.ceoEmail}   ·   ${cfg.contact.website}`,
        cfg.gst.gstin
          ? `GST No : ${cfg.gst.gstin}   ·   PAN No : ${cfg.legalEntity.pan || '—'}`
          : '',
      ].filter(Boolean) as string[],
    },
  };

  const buffer = await renderToBuffer(
    createElement(DeliveryChallanPdf, props) as ReactElement<DocumentProps>,
  );

  const safe = delivery.docNumber.replace(/\//g, '-');
  return { buffer, filename: `DC-${safe}.pdf` };
}

export async function generateCertificatePdf(
  certificateId: string,
  orgId: string,
): Promise<{ buffer: Buffer; filename: string } | null> {
  const row = await getCertificate(certificateId, orgId);
  if (!row) return null;
  const cfg = await getCompanyConfig();
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://erp.rapidcircuitry.com').replace(
    /\/$/,
    '',
  );
  const verifyUrl = `${baseUrl}/verify/certificate/${row.certificate.verificationCode}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    margin: 0,
    width: 180,
    errorCorrectionLevel: 'M',
  });
  const buffer = await renderToBuffer(
    createElement(CertificatePdf, {
      recipientName: row.certificate.recipientName,
      title: row.certificate.title,
      description: row.certificate.description,
      certificateNumber: row.certificate.certificateNumber,
      issuedAt: row.certificate.issuedAt,
      validUntil: row.certificate.validUntil,
      issuerName: cfg.legalEntity.tradeName ?? cfg.legalEntity.name,
      verifyUrl,
      qrDataUrl,
    }) as ReactElement<DocumentProps>,
  );
  return { buffer, filename: `${row.certificate.certificateNumber}.pdf` };
}
