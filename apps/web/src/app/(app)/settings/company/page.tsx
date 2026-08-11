import { PageHeader } from '@/components/ui';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { auth } from '@/lib/auth';
import { getCompanyConfig } from '@/lib/company-config';
import { Info } from 'lucide-react';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Company — Settings' };
export const dynamic = 'force-dynamic';

const READ_ONLY_TIP = 'Contact your developer to change this field.';

export default async function CompanySettingsPage() {
  const session = await auth();
  if (session?.user?.role !== 'ceo') redirect('/dashboard');

  const cfg = await getCompanyConfig();

  return (
    <>
      <div className="space-y-6 pb-20 sm:pb-0">
        {/* Skip-link */}
        <a
          href="#company-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:ring-2 focus:ring-primary"
        >
          Jump to settings content
        </a>

        <PageHeader
          eyebrow="Settings"
          title="Company"
          description="Legal entity and address. All fields are read-only — contact your developer to change these."
        />

        <div id="company-content" className="grid gap-4 md:grid-cols-2">
          {/* Legal entity */}
          <Card>
            <CardHeader>
              <CardTitle>Legal entity</CardTitle>
              <CardDescription>{cfg.legalEntity.type}</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <ReadOnlyField label="Legal name" value={cfg.legalEntity.name} />
              <ReadOnlyField label="Trade name" value={cfg.legalEntity.tradeName} />
              <ReadOnlyField label="CIN" value={cfg.legalEntity.cin} mono />
              <ReadOnlyField label="PAN" value={cfg.legalEntity.pan} mono />
              <ReadOnlyField
                label="Incorporation state"
                value={cfg.legalEntity.incorporationState}
              />
              <ReadOnlyField
                label="Incorporated"
                value={String(cfg.legalEntity.incorporationYear)}
              />
            </CardContent>
          </Card>

          {/* Registered address */}
          <Card>
            <CardHeader>
              <CardTitle>Registered address</CardTitle>
              <CardDescription>As per MCA records</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <ReadOnlyField label="Line 1" value={cfg.registeredAddress.line1} />
              {cfg.registeredAddress.line2 && (
                <ReadOnlyField label="Line 2" value={cfg.registeredAddress.line2} />
              )}
              <ReadOnlyField label="City" value={cfg.registeredAddress.city} />
              <ReadOnlyField label="State" value={cfg.registeredAddress.state} />
              <ReadOnlyField label="State code" value={cfg.registeredAddress.stateCode} mono />
              <ReadOnlyField label="Pincode" value={cfg.registeredAddress.pincode} mono />
              <ReadOnlyField label="Country" value={cfg.registeredAddress.country ?? 'India'} />
            </CardContent>
          </Card>

          {/* GST overview (read-only; editable fields live in /settings/gst) */}
          <Card>
            <CardHeader>
              <CardTitle>GST registration</CardTitle>
              <CardDescription>
                {cfg.gst.registrationType} · Editable fields are in{' '}
                <a href="/settings/gst" className="underline underline-offset-2">
                  GST settings
                </a>
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <ReadOnlyField label="GSTIN" value={cfg.gst.gstin} mono />
              <ReadOnlyField label="Registration state" value={cfg.gst.registrationState} />
              <ReadOnlyField label="State code" value={cfg.gst.stateCode} mono />
              <ReadOnlyField
                label="Composition scheme"
                value={cfg.gst.compositionScheme ? 'Yes' : 'No'}
              />
              <ReadOnlyField
                label="E-way bill"
                value={cfg.gst.ewayBillEnabled ? 'Enabled' : 'Disabled'}
              />
              <ReadOnlyField label="TDS applicable" value={cfg.gst.tdsApplicable ? 'Yes' : 'No'} />
            </CardContent>
          </Card>

          {/* Business units */}
          <Card>
            <CardHeader>
              <CardTitle>Business units</CardTitle>
              <CardDescription>Used to discriminate revenue recognition</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-2 text-sm">
                {cfg.businessUnits.map((bu) => (
                  <li
                    key={bu.code}
                    className="rounded-xl border border-border/60 bg-muted/30 p-3 transition-colors hover:bg-muted/50"
                  >
                    <div className="font-medium text-foreground">{bu.code}</div>
                    <div className="text-xs text-muted-foreground">{bu.name}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Type: <span className="font-mono text-foreground">{bu.type}</span>
                      {' · '}
                      Rev:{' '}
                      <span className="font-mono text-foreground">{bu.revenueRecognition}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        <p className="text-xs text-muted-foreground">
          Source:{' '}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono">/config/company.json</code> ·
          No DB override applied to this section.
        </p>
      </div>
    </>
  );
}

function ReadOnlyField({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string | undefined | null;
  mono?: boolean;
}) {
  return (
    <div>
      <div className="mb-0.5 flex items-center gap-1">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </span>
        <span title={READ_ONLY_TIP}>
          <Info className="size-3 text-muted-foreground/60" aria-label={READ_ONLY_TIP} />
        </span>
      </div>
      <div className={mono ? 'font-mono text-sm' : 'text-sm'}>{value || '—'}</div>
    </div>
  );
}
