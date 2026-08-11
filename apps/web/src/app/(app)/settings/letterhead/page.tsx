import { PageHeader } from '@/components/ui';
import { Badge } from '@/components/ui/badge';
import { requireRole } from '@/lib/auth';
import { getCompanyConfig, updateCompanyConfig } from '@/lib/company-config';
import { ADMIN_ROLES } from '@/lib/roles';
import { CheckCircle2 } from 'lucide-react';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Letterhead — Settings' };
export const dynamic = 'force-dynamic';

const TEMPLATES = [
  {
    value: 'minimal',
    label: 'Minimal',
    preview: [
      '┌──────────────────────────┐',
      '│  COMPANY NAME            │',
      '│  ─────────────────────   │',
      '│                          │',
      '│  [content area]          │',
      '│                          │',
      '│  ─────────────────────   │',
      '│  footer · page 1         │',
      '└──────────────────────────┘',
    ].join('\n'),
  },
  {
    value: 'premium',
    label: 'Premium',
    preview: [
      '┌──────────────────────────┐',
      '│██████████████████████████│',
      '│  COMPANY NAME  [logo]    │',
      '│██████████████████████████│',
      '│                          │',
      '│  [content area]          │',
      '│                          │',
      '│██████████████████████████│',
      '│  footer · page 1         │',
      '└──────────────────────────┘',
    ].join('\n'),
  },
  {
    value: 'modern_startup',
    label: 'Modern startup',
    preview: [
      '┌──────────────────────────┐',
      '│ [logo]   COMPANY NAME    │',
      '│          subtitle text   │',
      '│  ╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌  │',
      '│                          │',
      '│  [content area]          │',
      '│                          │',
      '│  ╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌  │',
      '│  website · email · phone │',
      '└──────────────────────────┘',
    ].join('\n'),
  },
] as const;

async function saveLetterhead(formData: FormData) {
  'use server';
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));
  const template = formData.get('template') as string;
  const valid = TEMPLATES.map((t) => t.value);
  if (!valid.includes(template as (typeof valid)[number])) redirect('/settings/letterhead?error=1');

  const cfg = await getCompanyConfig();
  await updateCompanyConfig({
    branding: { ...cfg.branding, letterheadTemplate: template } as typeof cfg.branding,
  });
  revalidatePath('/settings/letterhead');
  redirect('/settings/letterhead?saved=1');
}

export default async function LetterheadPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const cfg = await getCompanyConfig();
  const params = await searchParams;
  // letterheadTemplate is not in the base schema; fall back to "minimal"
  const current: string =
    ((cfg.branding as Record<string, unknown>).letterheadTemplate as string) ?? 'minimal';

  return (
    <div className="space-y-6 pb-20 sm:pb-0">
      <PageHeader
        eyebrow="Settings"
        title="Letterhead"
        description="Choose the PDF template applied to every document — invoices, quotations, purchase orders, and engineering reports."
      />

      {params.saved === '1' && (
        <div className="flex items-start gap-3 rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-sm text-foreground">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
          <span>Letterhead template saved.</span>
        </div>
      )}
      {params.error === '1' && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Invalid template selection. Please try again.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {TEMPLATES.map((tpl) => {
          const selected = current === tpl.value;
          return (
            <form key={tpl.value} action={saveLetterhead}>
              <input type="hidden" name="template" value={tpl.value} />
              <button
                type="submit"
                className={[
                  'group w-full rounded-xl border bg-card p-4 text-left shadow-card outline-none transition-all duration-200 hover:-translate-y-0.5 hover:shadow-pop focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                  selected
                    ? 'border-primary ring-2 ring-primary/60'
                    : 'border-border/70 hover:border-border',
                ].join(' ')}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-semibold text-foreground">{tpl.label}</span>
                  {selected && (
                    <Badge variant="success" className="gap-1">
                      <CheckCircle2 className="size-3" aria-hidden="true" />
                      Active
                    </Badge>
                  )}
                </div>
                <pre className="overflow-x-auto rounded-lg bg-muted px-3 py-2 font-mono text-[10px] leading-[1.4] text-muted-foreground">
                  {tpl.preview}
                </pre>
              </button>
            </form>
          );
        })}
      </div>
    </div>
  );
}
