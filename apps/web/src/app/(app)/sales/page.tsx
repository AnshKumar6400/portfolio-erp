import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES } from '@/lib/roles';
import { ArrowRight, FileText, Info, Plus, Receipt, ScrollText } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Sales' };

export default async function SalesPage() {
  await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));

  const cards = [
    {
      title: 'Quotations',
      description:
        'Create and manage price proposals for customers. Convert accepted quotations to proforma invoices.',
      href: '/sales/quotations',
      newHref: '/sales/quotations/new',
      badge: 'QT/2026-27/NNNN',
      icon: FileText,
    },
    {
      title: 'Proforma Invoices',
      description:
        'Convert accepted quotations into advance payment requests. Includes bank details and Kotak UPI QR.',
      href: '/sales/proformas',
      newHref: null,
      badge: 'PI/2026-27/NNNN',
      icon: ScrollText,
    },
    {
      title: 'Tax Invoices',
      description:
        'GST-compliant tax invoices with CGST/SGST or IGST breakup, amount-in-words, and bank details.',
      href: '/sales/invoices',
      newHref: null,
      badge: 'RC/2026-27/NNNN',
      icon: Receipt,
    },
  ] as const;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Sales"
        title="Sales"
        description="Quotation → Proforma Invoice → Tax Invoice workflow."
      />

      <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm text-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
        <p>
          <strong className="font-semibold">E-Invoice (IRN):</strong> IRN generation via the IRP
          portal requires IRP credentials. Configure them in{' '}
          <strong className="font-semibold">Settings → API Keys</strong>. Tax invoices issued
          without IRN will display a placeholder notice on the PDF.
        </p>
      </div>

      {/* Doc-type cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Card
              key={card.href}
              className="flex flex-col shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-pop"
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground [&_svg]:size-5">
                    <Icon aria-hidden="true" />
                  </span>
                  <span className="inline-flex shrink-0 items-center rounded-full border bg-muted px-2.5 py-0.5 font-mono text-xs font-medium text-muted-foreground">
                    {card.badge}
                  </span>
                </div>
                <CardTitle className="mt-3 text-base">{card.title}</CardTitle>
                <CardDescription>{card.description}</CardDescription>
              </CardHeader>
              <CardContent className="mt-auto flex gap-2 pt-0">
                <Button asChild variant="outline" size="sm" className="min-h-[44px]">
                  <Link href={card.href}>
                    View all
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                {card.newHref && (
                  <Button asChild size="sm" className="min-h-[44px]">
                    <Link href={card.newHref}>
                      <Plus className="size-4" />
                      New
                    </Link>
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
