'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { preCleanDescription } from '@/lib/normalize/canonical';
import { confirmInventoryImport } from '@/server/actions/inventory-import';
import { normalizeDescriptions } from '@/server/actions/normalize-descriptions';
import { FileUp, Loader2, Trash2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

interface ParsedRow {
  description: string;
  qty: number;
  unitRate?: number;
  hsnSac?: string;
  mpn?: string;
  manufacturer?: string;
}

interface ReviewRow extends ParsedRow {
  canonicalName: string;
  match: 'existing' | 'new';
}

type ImportResponse =
  | {
      ok: true;
      source: 'parser' | 'manual';
      lines: ParsedRow[];
      existingNames: string[];
      attachmentPath: string;
    }
  | { ok: false; error: string };

/**
 * UUID v4 that also works in non-secure contexts. `crypto.randomUUID` requires
 * a secure context (HTTPS or localhost); this app is often served over plain
 * HTTP on a LAN IP, where it is undefined. `crypto.getRandomValues` IS available
 * there, so derive a v4 UUID from it as a fallback.
 */
function randomUuid(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = c.getRandomValues(new Uint8Array(16));
  let hex = '';
  for (let i = 0; i < 16; i++) {
    let v = bytes[i] ?? 0;
    if (i === 6) v = (v & 0x0f) | 0x40; // version 4
    if (i === 8) v = (v & 0x3f) | 0x80; // variant 10xx
    hex += v.toString(16).padStart(2, '0');
    if (i === 3 || i === 5 || i === 7 || i === 9) hex += '-';
  }
  return hex;
}

export function InventoryImportClient() {
  const router = useRouter();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [stage, setStage] = React.useState<'upload' | 'normalizing' | 'review'>('upload');
  const [progress, setProgress] = React.useState<string>('');
  const [rows, setRows] = React.useState<ReviewRow[]>([]);
  const [_existingNames, setExistingNames] = React.useState<string[]>([]);
  const [existingKeys, setExistingKeys] = React.useState<Set<string>>(new Set());
  const [attachmentPath, setAttachmentPath] = React.useState<string>('');
  const [importRef] = React.useState(() => randomUuid());
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function recomputeMatch(name: string): 'existing' | 'new' {
    return existingKeys.has(name.trim().toLowerCase().replace(/\s+/g, ' ')) ? 'existing' : 'new';
  }

  async function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Please select a PDF file.');
      return;
    }
    setStage('normalizing');
    setProgress('Reading PDF…');

    let data: ImportResponse;
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/inventory/import', { method: 'POST', body: fd });
      data = (await res.json()) as ImportResponse;
    } catch {
      setError('Upload failed. Please try again.');
      setStage('upload');
      return;
    }
    if (!data.ok) {
      setError(data.error);
      setStage('upload');
      return;
    }

    setExistingNames(data.existingNames);
    const keys = new Set(
      data.existingNames.map((n) => n.trim().toLowerCase().replace(/\s+/g, ' ')),
    );
    setExistingKeys(keys);
    setAttachmentPath(data.attachmentPath);

    // Normalize via server-side HuggingFace API.
    let suggestions = data.lines.map((l) => preCleanDescription(l.description));

    if (data.lines.length > 0) {
      try {
        setProgress('Normalizing item names…');
        suggestions = await normalizeDescriptions(
          data.lines.map((l) => l.description),
          data.existingNames,
        );
      } catch {
        toast.message(
          'AI normalization unavailable — using raw descriptions. Edit names as needed.',
        );
      }
    }

    setRows(
      data.lines.map((l, i) => {
        const canonicalName = suggestions[i] ?? preCleanDescription(l.description);
        return {
          ...l,
          canonicalName,
          match: keys.has(canonicalName.trim().toLowerCase().replace(/\s+/g, ' '))
            ? 'existing'
            : 'new',
        };
      }),
    );
    setStage('review');
  }

  function updateName(idx: number, name: string) {
    setRows((prev) =>
      prev.map((r, i) =>
        i === idx ? { ...r, canonicalName: name, match: recomputeMatch(name) } : r,
      ),
    );
  }
  function updateQty(idx: number, qty: string) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, qty: Number(qty) } : r)));
  }
  function updateField(idx: number, field: 'mpn' | 'manufacturer', value: string) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  }
  function removeRow(idx: number) {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  }
  function addRow() {
    setRows((prev) => [
      ...prev,
      { description: '', qty: 1, canonicalName: '', match: 'new', mpn: '', manufacturer: '' },
    ]);
  }

  /** Start a review with no PDF — purely manual stock entry. */
  async function enterManual() {
    setError(null);
    // Load existing canonical names so the match badges are accurate. Non-fatal if
    // it fails — the server still groups by normalized name on confirm.
    try {
      const res = await fetch('/api/inventory/import', { method: 'GET' });
      const data = (await res.json()) as { ok: boolean; existingNames?: string[] };
      if (data.ok && data.existingNames) {
        setExistingNames(data.existingNames);
        setExistingKeys(
          new Set(data.existingNames.map((n) => n.trim().toLowerCase().replace(/\s+/g, ' '))),
        );
      }
    } catch {
      /* ignore — badges may show "new"; confirm still dedupes by name */
    }
    setRows([
      { description: '', qty: 1, canonicalName: '', match: 'new', mpn: '', manufacturer: '' },
    ]);
    setStage('review');
  }

  async function handleConfirm() {
    setError(null);
    const clean = rows.filter((r) => r.canonicalName.trim() && Number(r.qty) > 0);
    if (clean.length === 0) {
      setError('Add at least one row with a name and quantity.');
      return;
    }
    setIsSaving(true);
    try {
      const result = await confirmInventoryImport({
        importRef,
        attachmentPath,
        rows: clean.map((r) => ({
          canonicalName: r.canonicalName.trim(),
          qty: Number(r.qty),
          unitRate: r.unitRate,
          hsnSac: r.hsnSac,
          mpn: r.mpn?.trim() || undefined,
          manufacturer: r.manufacturer?.trim() || undefined,
        })),
      });
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success(`Stock added for ${result.itemsTouched} item(s).`);
      router.push('/inventory');
      router.refresh();
    } catch (err) {
      // Surface any server-action failure instead of hanging on "Posting…".
      const msg = err instanceof Error ? err.message : 'Posting failed. Please try again.';
      setError(msg);
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  }

  if (stage === 'upload' || stage === 'normalizing') {
    return (
      <Card className="group relative overflow-hidden transition-all duration-300 hover:border-emerald-400/40 hover:shadow-pop">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/60 to-transparent opacity-70"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -right-8 -top-8 size-28 rounded-full bg-emerald-400/10 blur-3xl opacity-0 transition-opacity duration-500 group-hover:opacity-100"
          aria-hidden
        />
        <CardHeader className="relative">
          <CardTitle className="flex items-center gap-3 text-base">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500/15 to-emerald-500/5 text-emerald-600 ring-1 ring-inset ring-emerald-500/20 [&_svg]:size-[18px] dark:text-emerald-300">
              <FileUp />
            </span>
            Upload invoice PDF
          </CardTitle>
        </CardHeader>
        <CardContent className="relative">
          <form
            onSubmit={handleUpload}
            className="flex flex-col gap-3 rounded-lg border border-border/70 border-dashed bg-muted/20 p-4 sm:flex-row sm:items-end"
          >
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf"
              disabled={stage === 'normalizing'}
              className="block text-sm text-muted-foreground file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-input file:bg-background file:text-sm file:font-medium file:cursor-pointer hover:file:border-emerald-400/40 hover:file:bg-accent disabled:opacity-50"
            />
            <Button
              type="submit"
              variant="outline"
              disabled={stage === 'normalizing'}
              className="gap-2 shrink-0"
            >
              {stage === 'normalizing' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              {stage === 'normalizing' ? 'Working…' : 'Upload'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={stage === 'normalizing'}
              onClick={enterManual}
              className="shrink-0"
            >
              Enter manually (no PDF)
            </Button>
          </form>
          {stage === 'normalizing' && (
            <p className="mt-3 flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
              <Loader2 className="size-3.5 animate-spin" />
              {progress}
            </p>
          )}
          {error && (
            <p
              className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {error}
            </p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Supported vendors: Mouser, DigiKey, Evelta, Robu/Macfos. Names are refined locally in
            your browser; unrecognised invoices let you add rows manually.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="relative overflow-hidden">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/60 to-transparent opacity-70"
        aria-hidden
      />
      <CardHeader className="relative flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-3 text-base">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500/15 to-emerald-500/5 text-emerald-600 ring-1 ring-inset ring-emerald-500/20 [&_svg]:size-[18px] dark:text-emerald-300">
            <FileUp />
          </span>
          Review &amp; confirm
        </CardTitle>
        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          Add row
        </Button>
      </CardHeader>
      <CardContent className="relative space-y-3">
        <div className="overflow-x-auto rounded-lg border border-border/70">
          <table className="w-full text-sm">
            <thead className="border-b border-border/70 bg-muted/30 text-left text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">Original</th>
                <th className="px-3 py-2.5 font-medium">Canonical name</th>
                <th className="px-3 py-2.5 font-medium">Mfg# (ref)</th>
                <th className="px-3 py-2.5 font-medium">Manufacturer (ref)</th>
                <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr
                  // biome-ignore lint/suspicious/noArrayIndexKey: positional review rows
                  key={idx}
                  className="border-b border-border/60 align-top transition-colors last:border-0 hover:bg-muted/20"
                >
                  <td className="max-w-[16rem] px-3 py-2.5 text-xs text-muted-foreground">
                    {row.description || '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    <Input
                      value={row.canonicalName}
                      onChange={(e) => updateName(idx, e.target.value)}
                      className="h-8 min-w-[10rem] focus-visible:ring-emerald-400/50"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <Input
                      value={row.mpn ?? ''}
                      onChange={(e) => updateField(idx, 'mpn', e.target.value)}
                      placeholder="—"
                      className="h-8 w-32 font-mono text-xs focus-visible:ring-emerald-400/50"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <Input
                      value={row.manufacturer ?? ''}
                      onChange={(e) => updateField(idx, 'manufacturer', e.target.value)}
                      placeholder="—"
                      className="h-8 w-32 text-xs focus-visible:ring-emerald-400/50"
                    />
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <Input
                      type="number"
                      min="0"
                      step="0.001"
                      value={String(row.qty)}
                      onChange={(e) => updateQty(idx, e.target.value)}
                      className="h-8 w-24 text-right tabular-nums focus-visible:ring-emerald-400/50"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={
                        row.match === 'existing'
                          ? 'inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400'
                          : 'inline-flex items-center rounded-full border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-xs font-medium text-blue-600 dark:text-blue-400'
                      }
                    >
                      {row.match === 'existing' ? 'matches existing ✓' : 'new item'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      onClick={() => removeRow(idx)}
                      aria-label={`Remove row ${idx + 1}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {error && (
          <p
            className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            role="alert"
          >
            {error}
          </p>
        )}

        <div className="flex justify-end gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push('/inventory')}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button type="button" onClick={handleConfirm} disabled={isSaving}>
            {isSaving ? 'Posting…' : 'Confirm & add stock'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
