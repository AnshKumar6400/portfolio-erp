import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  StatCard,
} from '@/components/ui';
import { getCompanyConfig } from '@/lib/company-config';
import { Percent, Receipt } from 'lucide-react';

export const metadata = { title: 'Tax rates' };
export const dynamic = 'force-dynamic';

export default async function TaxSettingsPage() {
  const cfg = await getCompanyConfig();
  const tds = (cfg.compliance as { tdsRates?: Record<string, number> } | undefined)?.tdsRates ?? {};
  const tdsEntries = Object.entries(tds).filter(([k]) => !k.startsWith('_'));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Settings"
        title="GST & TDS rates"
        description="Quarterly review checklist — confirm rates against latest CGST notifications."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Percent className="size-4 text-primary" aria-hidden="true" />
            GST rates (default)
          </CardTitle>
          <CardDescription>Applied when no item-level override exists.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3">
            {Object.entries(cfg.defaults.gstRates).map(([k, v]) => (
              <StatCard key={k} label={k} value={`${v}%`} icon={<Percent />} />
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Receipt className="size-4 text-primary" aria-hidden="true" />
            TDS sections
          </CardTitle>
          <CardDescription>Tax deducted at source, by section.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3">
            {tdsEntries.map(([k, v]) => (
              <StatCard key={k} label={k} value={`${v as number}%`} icon={<Receipt />} />
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
