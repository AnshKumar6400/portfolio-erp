import { Card, CardContent } from '@/components/ui/card';
import { appSalesDoc, appSalesDocLine } from '@/db/schema';
import { db } from '@/lib/db';
import { verifyDocActionToken } from '@/lib/doc-action-token';
import { getPaidAmount } from '@/server/queries/sales-docs';
import { and, eq } from 'drizzle-orm';
import { AlertTriangle } from 'lucide-react';
import type { Metadata } from 'next';
import { PaymentPage } from './PaymentPage';

export const metadata: Metadata = { title: 'Pay Invoice — Rapid Circuitry' };

const ORG_ID = '4f62ee3f-3726-4392-bb05-f2c40a4871b8';

function ErrorPage({ heading, message }: { heading: string; message: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md text-center">
        <div className="mb-6 text-lg font-extrabold tracking-wide">
          <span className="text-foreground">RAPID</span>
          <span className="text-emerald-600">CIRCUITRY</span>
        </div>
        <Card className="shadow-pop">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <AlertTriangle className="size-6" />
            </span>
            <h1 className="text-xl font-bold text-foreground">{heading}</h1>
            <p className="text-sm leading-relaxed text-muted-foreground">{message}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default async function Page({
  searchParams,
}: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;

  if (!token) {
    return (
      <ErrorPage
        heading="Invalid Link"
        message="This payment link is missing required information. Please use the link from your email."
      />
    );
  }

  const verified = verifyDocActionToken(token);
  if (!verified || verified.action !== 'pay') {
    return (
      <ErrorPage
        heading="Link Expired"
        message="This payment link has expired or is invalid. Please contact Rapid Circuitry at accounts@rapidcircuitry.com."
      />
    );
  }

  const { docId } = verified;

  const [doc] = await db
    .select({
      id: appSalesDoc.id,
      type: appSalesDoc.type,
      docNumber: appSalesDoc.docNumber,
      docDate: appSalesDoc.docDate,
      status: appSalesDoc.status,
      total: appSalesDoc.total,
      subtotal: appSalesDoc.subtotal,
      cgst: appSalesDoc.cgst,
      sgst: appSalesDoc.sgst,
      igst: appSalesDoc.igst,
      customerSnapshot: appSalesDoc.customerSnapshot,
      notes: appSalesDoc.notes,
    })
    .from(appSalesDoc)
    .where(and(eq(appSalesDoc.id, docId), eq(appSalesDoc.orgId, ORG_ID)))
    .limit(1);

  if (!doc) {
    return (
      <ErrorPage
        heading="Not Found"
        message="We could not find this document. Please contact Rapid Circuitry."
      />
    );
  }

  if (['cancelled', 'rejected', 'expired'].includes(doc.status)) {
    return (
      <ErrorPage
        heading="Document Closed"
        message={`This document has been ${doc.status} and cannot be paid. Please contact Rapid Circuitry.`}
      />
    );
  }

  const [lines, paidAmount] = await Promise.all([
    db
      .select({
        description: appSalesDocLine.description,
        qty: appSalesDocLine.qty,
        unitRate: appSalesDocLine.unitRate,
        lineTotal: appSalesDocLine.lineTotal,
      })
      .from(appSalesDocLine)
      .where(eq(appSalesDocLine.docId, docId))
      .orderBy(appSalesDocLine.position),
    getPaidAmount(docId, ORG_ID),
  ]);

  const snap = doc.customerSnapshot as { legalName?: string; tradeName?: string } | null;
  const customerName = snap?.tradeName ?? snap?.legalName ?? 'Customer';

  const total = Number(doc.total);
  const paid = Math.round(paidAmount * 100) / 100;
  const balance = Math.max(0, Math.round((total - paid) * 100) / 100);

  return (
    <PaymentPage
      docId={docId}
      doc={{
        docNumber: doc.docNumber,
        docType: doc.type,
        customerName,
        total,
        paid,
        balance,
        subtotal: Number(doc.subtotal),
        cgst: Number(doc.cgst),
        sgst: Number(doc.sgst),
        igst: Number(doc.igst),
        status: doc.status,
        notes: doc.notes ?? null,
        lines: lines.map((l) => ({
          description: l.description,
          qty: Number(l.qty),
          lineTotal: Number(l.lineTotal),
        })),
      }}
    />
  );
}
