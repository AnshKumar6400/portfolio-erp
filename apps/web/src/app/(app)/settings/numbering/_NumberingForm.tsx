'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { SequenceRow } from '@/server/queries/document-sequence';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { updateSequence } from './actions';

interface NumberingFormProps {
  rows: SequenceRow[];
  orgId: string;
  fy: string;
}

const SERIES_KEYS = [
  'quotation',
  'proforma',
  'tax_invoice',
  'purchase_order',
  'credit_note',
] as const;

export function NumberingForm({ rows, orgId, fy }: NumberingFormProps) {
  const [isPending, startTransition] = useTransition();

  const [selectedKey, setSelectedKey] = useState<string>(SERIES_KEYS[0]);
  const existing = rows.find((r) => r.docType === selectedKey);

  const [prefix, setPrefix] = useState(existing?.prefix ?? '');
  const [nextSeq, setNextSeq] = useState(existing?.nextSeq ?? 1);
  const [padding, setPadding] = useState(existing?.padding ?? 4);

  function handleKeyChange(key: string) {
    setSelectedKey(key);
    const row = rows.find((r) => r.docType === key);
    setPrefix(row?.prefix ?? '');
    setNextSeq(row?.nextSeq ?? 1);
    setPadding(row?.padding ?? 4);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    startTransition(async () => {
      const result = await updateSequence(orgId, selectedKey, fy, prefix, nextSeq, padding);
      if (!result.ok) {
        toast.error('error' in result ? result.error : 'Failed to update series.');
        return;
      }
      toast.success(`Series "${selectedKey}" updated.`);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Edit a series</CardTitle>
        <CardDescription>
          Adjust the prefix, next sequence number, and zero-padding for a document series.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="series-key">Series</Label>
              <select
                id="series-key"
                value={selectedKey}
                onChange={(e) => handleKeyChange(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm shadow-sm outline-none transition-[color,box-shadow,border-color] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {SERIES_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="series-prefix">Prefix</Label>
              <Input
                id="series-prefix"
                type="text"
                required
                maxLength={16}
                placeholder="e.g. QT"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                className="font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="series-nextSeq">Next sequence number</Label>
              <Input
                id="series-nextSeq"
                type="number"
                required
                min={1}
                value={nextSeq}
                onChange={(e) => setNextSeq(Number(e.target.value))}
                className="font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="series-padding">Padding (3–6)</Label>
              <Input
                id="series-padding"
                type="number"
                required
                min={3}
                max={6}
                value={padding}
                onChange={(e) => setPadding(Number(e.target.value))}
                className="font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={isPending} aria-disabled={isPending}>
              {isPending ? 'Updating…' : 'Update series'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
