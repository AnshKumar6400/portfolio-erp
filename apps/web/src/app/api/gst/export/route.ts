// apps/web/src/app/api/gst/export/route.ts
import { appSalesDoc } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { MANAGER_ROLES } from '@/lib/roles';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { type NextRequest, NextResponse } from 'next/server';

function currentFy(): string {
  const now = new Date();
  const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${fyStart}-${String(fyStart + 1).slice(-2)}`;
}

function csvEscape(v: string | number | null | undefined): string {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  let orgId: string;
  try {
    const session = await requireRole(MANAGER_ROLES);
    if (!session.user.orgId) {
      return NextResponse.json({ error: 'No organisation' }, { status: 403 });
    }
    orgId = session.user.orgId;
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const fy = req.nextUrl.searchParams.get('fy') ?? currentFy();

  const rows = await db
    .select({
      docNumber: appSalesDoc.docNumber,
      docDate: appSalesDoc.docDate,
      customerSnapshot: appSalesDoc.customerSnapshot,
      organizationId: appSalesDoc.organizationId,
      placeOfSupplyStateCode: appSalesDoc.placeOfSupplyStateCode,
      subtotal: appSalesDoc.subtotal,
      cgst: appSalesDoc.cgst,
      sgst: appSalesDoc.sgst,
      igst: appSalesDoc.igst,
      total: appSalesDoc.total,
      irn: appSalesDoc.irn,
    })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, 'tax_invoice'),
        inArray(appSalesDoc.status, ['submitted']),
        eq(appSalesDoc.fy, fy),
      ),
    )
    .orderBy(asc(appSalesDoc.docDate));

  const header = [
    'Invoice No.',
    'Invoice Date',
    'Customer',
    'GSTIN',
    'Place of Supply',
    'Taxable Value',
    'CGST',
    'SGST',
    'IGST',
    'Total',
    'IRN',
  ].join(',');

  const lines = rows.map((r) => {
    const snap = r.customerSnapshot as Record<string, string>;
    const date = r.docDate
      ? new Date(r.docDate).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })
      : '';
    return [
      csvEscape(r.docNumber),
      csvEscape(date),
      csvEscape(snap?.legalName ?? snap?.tradeName ?? ''),
      csvEscape(snap?.gstin ?? ''),
      csvEscape(r.placeOfSupplyStateCode),
      csvEscape(r.subtotal),
      csvEscape(r.cgst),
      csvEscape(r.sgst),
      csvEscape(r.igst),
      csvEscape(r.total),
      csvEscape(r.irn ?? ''),
    ].join(',');
  });

  const csv = [header, ...lines].join('\r\n');
  const filename = `GSTR1-FY${fy}.csv`;

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
