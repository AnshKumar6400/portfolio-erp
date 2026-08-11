import { auth } from '@/lib/auth';
import { getCompanyConfig } from '@/lib/company-config';
import { currentFy, fyLabel, recentFys } from '@/lib/fy';
import { FinancialReportPdf } from '@/lib/pdf/financial-report';
import { ADMIN_ROLES } from '@/lib/roles';
import { getFinancialReport } from '@/server/queries/finance';
import { type DocumentProps, renderToBuffer } from '@react-pdf/renderer';
import { type ReactElement, createElement } from 'react';

const ALLOWED = new Set<string>(ADMIN_ROLES);

export async function GET(req: Request) {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (!session?.user) return new Response('Unauthorized', { status: 401 });
  if (!role || !ALLOWED.has(role)) return new Response('Forbidden', { status: 403 });

  const url = new URL(req.url);
  const fyParam = url.searchParams.get('fy');
  const fy = fyParam && recentFys(6).includes(fyParam) ? fyParam : currentFy();

  const report = await getFinancialReport(fy);
  const cfg = await getCompanyConfig();

  const company = {
    legalName: cfg.legalEntity.tradeName ?? cfg.legalEntity.name,
    subtitle: `(A brand of ${cfg.legalEntity.name})`,
    addressLines: [
      cfg.registeredAddress.line1,
      `${cfg.registeredAddress.city}, ${cfg.registeredAddress.state} ${cfg.registeredAddress.pincode}`.trim(),
      cfg.gst.gstin
        ? `GST No : ${cfg.gst.gstin}   ·   PAN No : ${cfg.legalEntity.pan || '—'}`
        : null,
    ].filter(Boolean) as string[],
  };

  const generatedAt = new Date(report.generatedAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const buffer = await renderToBuffer(
    createElement(FinancialReportPdf, {
      report,
      fyLabel: fyLabel(fy),
      generatedAt,
      company,
    }) as ReactElement<DocumentProps>,
  );

  return new Response(buffer, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="Financial-Report-${fy}.pdf"`,
    },
  });
}
