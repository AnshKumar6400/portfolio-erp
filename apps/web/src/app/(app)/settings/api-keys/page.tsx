import { PageHeader } from '@/components/ui';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { requireRole } from '@/lib/auth';
import { ADMIN_ROLES } from '@/lib/roles';
import { KeyRound, ShieldAlert } from 'lucide-react';
import { redirect } from 'next/navigation';

export const metadata = { title: 'API Keys — Settings' };
export const dynamic = 'force-dynamic';

type EnvVar = {
  name: string;
  label: string;
  description: string;
};

const FRAPPE_VARS: EnvVar[] = [
  { name: 'FRAPPE_BASE_URL', label: 'Base URL', description: 'Frappe Cloud instance URL' },
  { name: 'FRAPPE_API_KEY', label: 'API Key', description: 'Frappe API key (user token)' },
  { name: 'FRAPPE_API_SECRET', label: 'API Secret', description: 'Frappe API secret' },
  {
    name: 'FRAPPE_WEBHOOK_SECRET',
    label: 'Webhook Secret',
    description: 'HMAC secret for inbound Frappe webhooks',
  },
];

const IRP_VARS: EnvVar[] = [
  { name: 'IRP_CLIENT_ID', label: 'Client ID', description: 'IRP / e-Invoice portal client ID' },
  {
    name: 'IRP_CLIENT_SECRET',
    label: 'Client Secret',
    description: 'IRP / e-Invoice portal client secret',
  },
];

function EnvRow({ variable }: { variable: EnvVar }) {
  const isSet = Boolean(process.env[variable.name]);
  return (
    <div className="flex flex-col gap-3 border-b border-border/60 py-4 last:border-0 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{variable.label}</p>
        <p className="text-xs text-muted-foreground">{variable.description}</p>
        <code className="text-xs font-mono text-muted-foreground/70">{variable.name}</code>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <input
          type="password"
          readOnly
          value={isSet ? '••••••••••••••••' : ''}
          placeholder="not configured"
          className="w-44 rounded-md border border-input bg-muted px-3 py-1.5 font-mono text-sm text-muted-foreground outline-none"
          aria-label={variable.label}
        />
        <Badge variant={isSet ? 'success' : 'secondary'} className="w-20 justify-center">
          {isSet ? 'Set' : 'Not set'}
        </Badge>
      </div>
    </div>
  );
}

export default async function ApiKeysPage() {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  return (
    <div className="space-y-6 pb-20 sm:pb-0">
      <PageHeader
        eyebrow="Settings"
        title="API keys"
        description="Credentials for Frappe Cloud and the IRP e-Invoice portal."
      />

      <div className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
        <span>
          These values are set via environment variables. Contact your developer to add or rotate
          them. They are never displayed in full.
        </span>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-primary" aria-hidden="true" />
            Frappe Cloud
          </CardTitle>
          <CardDescription>
            Used for ERP sync — sales orders, purchase orders, stock ledger, and GL entries.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {FRAPPE_VARS.map((v) => (
            <EnvRow key={v.name} variable={v} />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-primary" aria-hidden="true" />
            IRP / e-Invoice
          </CardTitle>
          <CardDescription>
            Required for generating IRN and QR codes under GST e-invoicing.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {IRP_VARS.map((v) => (
            <EnvRow key={v.name} variable={v} />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
