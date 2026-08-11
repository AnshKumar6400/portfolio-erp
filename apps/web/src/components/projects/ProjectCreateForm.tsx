'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createProject } from '@/server/actions/projects';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';
import { toast } from 'sonner';

const PROJECT_TYPES = [
  { value: 'design', label: 'PCB Design' },
  { value: 'ems', label: 'EMS / Manufacturing' },
  { value: 'consulting', label: 'IoT Consulting' },
] as const;

const BILLING_MODES = [
  { value: 'fixed_fee', label: 'Fixed Fee' },
  { value: 'time_and_material', label: 'Time & Material' },
  { value: 'milestone', label: 'Milestone-based' },
] as const;

type ProjectType = (typeof PROJECT_TYPES)[number]['value'];
type BillingMode = (typeof BILLING_MODES)[number]['value'];

export interface OrgOption {
  id: string;
  name: string;
  contactName?: string | null;
  contactEmail?: string | null;
}

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export function ProjectCreateForm({ organizations }: { organizations: OrgOption[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<ProjectType>('design');
  const [billingMode, setBillingMode] = useState<BillingMode>('fixed_fee');
  const [organizationId, setOrganizationId] = useState('');
  const [description, setDescription] = useState('');

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const res = await createProject({
          name,
          type,
          billingMode,
          organizationId: organizationId || undefined,
          description: description || undefined,
        });
        if (res.ok) {
          // Confirm immediately — the push to the detail page can lag, and
          // without feedback a user may assume it failed and resubmit,
          // creating a duplicate project. Matches the org/sales/expense forms.
          toast.success('Project created.');
          router.push(`/projects/${res.id}`);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create project');
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="max-w-xl space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="name">Project name</Label>
        <Input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Smart energy meter — main board"
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="type">Type</Label>
          <select
            id="type"
            className={SELECT_CLASS}
            value={type}
            onChange={(e) => setType(e.target.value as ProjectType)}
          >
            {PROJECT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="billing">Billing</Label>
          <select
            id="billing"
            className={SELECT_CLASS}
            value={billingMode}
            onChange={(e) => setBillingMode(e.target.value as BillingMode)}
          >
            {BILLING_MODES.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="org">
          Client organization <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <select
          id="org"
          className={SELECT_CLASS}
          value={organizationId}
          onChange={(e) => setOrganizationId(e.target.value)}
        >
          <option value="">— None —</option>
          {organizations.map((o) => (
            <option key={o.id} value={o.id}>
              {o.contactName ? `${o.name} — ${o.contactName}` : o.name}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
          Link a client so they can follow progress in the portal.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="description">
          Description <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <textarea
          id="description"
          className="min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Scope, key requirements, notes…"
        />
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending || name.trim().length < 2}>
          {pending ? 'Creating…' : 'Create project'}
        </Button>
      </div>
    </form>
  );
}
