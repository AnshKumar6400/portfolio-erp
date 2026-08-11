import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { auth } from '@/lib/auth';
import { AlertCircle } from 'lucide-react';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Vendor portal' };

export default async function VendorPortalPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  if (session.user.role !== 'vendor') redirect('/dashboard');

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Vendor portal"
        title={
          <span className="flex items-center gap-3">
            Vendor portal
            <Badge variant="secondary">Self-service</Badge>
          </span>
        }
        description="Vendors submit invoices against POs, track payment status, and download remittances."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Vendor bill submission</CardTitle>
          <CardDescription>
            Vendors reference their PO number when submitting invoices. Bills above ₹50,000 are
            routed for CEO approval before payment.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>
              Vendor invoice submission is handled via the Vendor Bills module. Direct vendor access
              links are generated per vendor from the Vendors master.
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
