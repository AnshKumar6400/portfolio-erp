import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { auth } from '@/lib/auth';
import { type AppRole, isManagerOrAbove } from '@/lib/roles';
import { ArrowUpRight, BarChart3, BookOpen, FileText, Shield } from 'lucide-react';
import { redirect } from 'next/navigation';

export const metadata = { title: 'CA portal' };

const CA_MODULES = [
  {
    icon: BarChart3,
    title: 'GST returns preview',
    description: 'GSTR-1, 3B, and 2B summary before filing.',
    status: 'available' as const,
    href: '/gst',
  },
  {
    icon: FileText,
    title: 'Tax invoices',
    description: 'Read-only view of all issued tax invoices.',
    status: 'available' as const,
    href: '/sales/invoices',
  },
  {
    icon: BookOpen,
    title: 'Financial reports',
    description: 'Fiscal-year P&L, cash flow, working capital and GST summary.',
    status: 'available' as const,
    href: '/finance',
  },
  {
    icon: Shield,
    title: 'Balance sheet',
    description: 'Point-in-time balance sheet with working capital breakdown.',
    status: 'available' as const,
    href: '/finance/balance-sheet',
  },
];

export default async function CAPortalPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const role = (session.user as { role?: string }).role;
  if (!isManagerOrAbove(role as AppRole)) redirect('/dashboard');

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CA portal"
        title={
          <span className="flex items-center gap-3">
            CA read-only portal
            <Badge variant="secondary">Read-only</Badge>
          </span>
        }
        description="Financial statements, GST returns preview, and audit-ready reports."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {CA_MODULES.map(({ icon: Icon, title, description, status, href }) => {
          const available = status === 'available';
          return (
            <a
              key={title}
              href={available ? href : undefined}
              aria-disabled={!available}
              className={
                available
                  ? 'group block rounded-xl border border-border/70 bg-card p-5 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-pop'
                  : 'block cursor-not-allowed rounded-xl border border-border/70 bg-card p-5 opacity-60 shadow-card'
              }
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                    <Icon className="size-5" />
                  </span>
                  <div>
                    <h3 className="flex items-center gap-1 font-semibold text-foreground">
                      {title}
                      {available && (
                        <ArrowUpRight className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                      )}
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">{description}</p>
                  </div>
                </div>
                <Badge variant={available ? 'success' : 'outline'}>
                  {available ? 'Live' : 'Pending'}
                </Badge>
              </div>
            </a>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Access policy</CardTitle>
          <CardDescription>
            CA users have read-only access. No documents can be created, edited, or approved.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">
            Role: <span className="font-mono">{role}</span> — session expires on browser close.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
