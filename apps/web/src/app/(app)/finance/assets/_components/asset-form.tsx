'use client';

import { ASSET_CATEGORIES, type DepMethod, getAssetCategory } from '@/lib/depreciation';
import { cn } from '@/lib/utils';
import { createFixedAsset } from '@/server/actions/fixed-assets';
import { Loader2, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { toast } from 'sonner';

const FIELD =
  'h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40';

export function AssetForm() {
  const router = useRouter();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  const [name, setName] = useState('');
  const [category, setCategory] = useState('plant_machinery');
  const [acquisitionDate, setAcquisitionDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [cost, setCost] = useState('');
  const [salvageValue, setSalvageValue] = useState('');
  const [usefulLifeYears, setUsefulLifeYears] = useState(() =>
    String(getAssetCategory('plant_machinery')?.lifeYears ?? 15),
  );
  const [method, setMethod] = useState<DepMethod>(
    () => getAssetCategory('plant_machinery')?.method ?? 'wdv',
  );
  const [notes, setNotes] = useState('');

  function onCategory(key: string) {
    setCategory(key);
    const c = getAssetCategory(key);
    if (c) {
      setUsefulLifeYears(String(c.lifeYears));
      setMethod(c.method);
    }
  }

  function reset() {
    setName('');
    setCost('');
    setSalvageValue('');
    setNotes('');
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const c = Number(cost);
    if (!name.trim()) {
      toast.error('Name is required');
      return;
    }
    if (!Number.isFinite(c) || c <= 0) {
      toast.error('Enter a cost greater than zero');
      return;
    }
    start(async () => {
      try {
        await createFixedAsset({
          name,
          category,
          acquisitionDate,
          cost: c,
          salvageValue: Number(salvageValue) || 0,
          usefulLifeYears: Number(usefulLifeYears),
          method,
          notes: notes || undefined,
        });
        toast.success('Asset added to the register');
        reset();
        setOpen(false);
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not add asset');
      }
    });
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Plus className="size-4 text-emerald-600" />
          Capitalise an asset
        </span>
        <span className="text-xs text-muted-foreground">
          {open ? 'Close' : 'Add to the fixed-asset register →'}
        </span>
      </button>

      {open && (
        <form
          onSubmit={submit}
          className="grid grid-cols-1 gap-3 border-t border-border/70 p-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <Field label="Asset name" htmlFor={`${uid}-n`}>
            <input
              id={`${uid}-n`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={FIELD}
              required
            />
          </Field>
          <Field label="Category" htmlFor={`${uid}-c`}>
            <select
              id={`${uid}-c`}
              value={category}
              onChange={(e) => onCategory(e.target.value)}
              className={FIELD}
            >
              {ASSET_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Acquired on" htmlFor={`${uid}-d`}>
            <input
              id={`${uid}-d`}
              type="date"
              value={acquisitionDate}
              onChange={(e) => setAcquisitionDate(e.target.value)}
              className={FIELD}
            />
          </Field>
          <Field label="Cost (₹)" htmlFor={`${uid}-cost`}>
            <input
              id={`${uid}-cost`}
              type="number"
              min="0"
              step="any"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              className={cn(FIELD, 'text-right tabular-nums')}
              required
            />
          </Field>
          <Field label="Salvage value (₹)" htmlFor={`${uid}-sv`}>
            <input
              id={`${uid}-sv`}
              type="number"
              min="0"
              step="any"
              value={salvageValue}
              onChange={(e) => setSalvageValue(e.target.value)}
              className={cn(FIELD, 'text-right tabular-nums')}
              placeholder="0"
            />
          </Field>
          <Field label="Useful life (years)" htmlFor={`${uid}-l`}>
            <input
              id={`${uid}-l`}
              type="number"
              min="0"
              step="any"
              value={usefulLifeYears}
              onChange={(e) => setUsefulLifeYears(e.target.value)}
              className={cn(FIELD, 'text-right tabular-nums')}
            />
          </Field>
          <Field label="Method" htmlFor={`${uid}-m`}>
            <select
              id={`${uid}-m`}
              value={method}
              onChange={(e) => setMethod(e.target.value as DepMethod)}
              className={FIELD}
            >
              <option value="wdv">Written-down value (WDV)</option>
              <option value="slm">Straight-line (SLM)</option>
            </select>
          </Field>
          <Field label="Notes (optional)" htmlFor={`${uid}-no`}>
            <input
              id={`${uid}-no`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={FIELD}
            />
          </Field>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={pending}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-60"
            >
              {pending && <Loader2 className="size-4 animate-spin" />}
              Add asset
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground sm:col-span-2 lg:col-span-3">
            Useful life and method default to Schedule II for the chosen class — override if needed.
            WDV applies a 5% residual floor.
          </p>
        </form>
      )}
    </div>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label
        htmlFor={htmlFor}
        className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
      >
        {label}
      </label>
      {children}
    </div>
  );
}
