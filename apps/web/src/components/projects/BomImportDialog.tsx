// apps/web/src/components/projects/BomImportDialog.tsx
'use client';

import { type ParsedBomRow, parseBomCsv } from '@/lib/bom-csv-parser';
import { type MpnMatch, importEbom, matchMpns } from '@/server/actions/bom-import';
import type { BomItemOption } from '@/server/queries/project-bom';
import { Upload } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';

interface Props {
  projectId: string;
  items: BomItemOption[];
  onImported: () => void;
}

type Step = 'idle' | 'preview' | 'importing' | 'done';

export function BomImportDialog({ projectId, items, onImported }: Props) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('idle');
  const [rows, setRows] = useState<ParsedBomRow[]>([]);
  const [matches, setMatches] = useState<MpnMatch[]>([]);
  const [overrides, setOverrides] = useState<Record<string, string>>({}); // lowercase(mpn) → itemId
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const itemById = new Map(items.map((i) => [i.id, i]));
  const matchByMpn = new Map(matches.map((m) => [m.mpn.toLowerCase(), m]));

  function resolvedItemId(mpn: string | null): string | null {
    if (!mpn) return null;
    const key = mpn.toLowerCase();
    return overrides[key] ?? matchByMpn.get(key)?.itemId ?? null;
  }

  async function handleFile(file: File) {
    setError(null);
    const text = await file.text();
    const { rows: parsed, warnings: w } = parseBomCsv(text);
    if (parsed.length === 0) {
      setError('No valid rows found in this CSV. Check the file has header + data rows.');
      return;
    }
    setRows(parsed);
    setWarnings(w);
    setStep('preview');

    // Kick off MPN matching asynchronously — UI shows while this runs.
    const mpns = [...new Set(parsed.map((r) => r.mpn).filter((m): m is string => !!m))];
    if (mpns.length > 0) {
      startTransition(async () => {
        try {
          const result = await matchMpns(projectId, mpns);
          setMatches(result);
        } catch {
          // Non-fatal — user can set overrides manually.
        }
      });
    }
  }

  function handleImport() {
    setStep('importing');
    setError(null);
    startTransition(async () => {
      try {
        await importEbom(projectId, rows, overrides);
        setStep('done');
        onImported();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Import failed.');
        setStep('preview');
      }
    });
  }

  function reset() {
    setStep('idle');
    setRows([]);
    setMatches([]);
    setOverrides({});
    setWarnings([]);
    setError(null);
    setOpen(false);
    if (fileRef.current) fileRef.current.value = '';
  }

  const matchedCount = rows.filter((r) => resolvedItemId(r.mpn) !== null).length;
  const unmatchedCount = rows.filter((r) => r.mpn && resolvedItemId(r.mpn) === null).length;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-card transition-colors hover:bg-accent"
      >
        <Upload className="size-3.5" />
        Import CSV BOM
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) reset();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') reset();
          }}
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-border bg-background shadow-xl">
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">Import EBOM from CSV</h2>
                <p className="text-xs text-muted-foreground">
                  Exported from KiCad, Altium, or any EDA tool
                </p>
              </div>
              <button
                type="button"
                onClick={reset}
                aria-label="Close"
                className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5">
              {/* IDLE — file picker */}
              {step === 'idle' && (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Supported column names:{' '}
                    <code className="rounded bg-muted px-1 py-0.5 text-xs">
                      Reference · MPN / Part Number · Manufacturer · Qty · Description
                    </code>
                  </p>
                  {error && <p className="text-sm font-medium text-destructive">{error}</p>}
                  <label
                    className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border p-12 text-sm text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const f = e.dataTransfer.files[0];
                      if (f) void handleFile(f);
                    }}
                  >
                    <Upload className="size-8 text-muted-foreground/50" />
                    <span>Drop a CSV file here or click to browse</span>
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".csv,text/csv"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleFile(f);
                      }}
                    />
                  </label>
                </div>
              )}

              {/* PREVIEW */}
              {(step === 'preview' || step === 'importing') && (
                <div className="space-y-3">
                  {[...new Set(warnings)].map((w) => (
                    <p key={w} className="text-xs font-medium text-amber-600">
                      {w}
                    </p>
                  ))}

                  <div className="flex flex-wrap gap-4 text-xs">
                    <span className="text-muted-foreground">{rows.length} components</span>
                    {matchedCount > 0 && (
                      <span className="text-emerald-600">{matchedCount} matched to inventory</span>
                    )}
                    {unmatchedCount > 0 && (
                      <span className="text-amber-600">
                        {unmatchedCount} unmatched — select manually below
                      </span>
                    )}
                    {isPending && step === 'preview' && (
                      <span className="text-muted-foreground italic">Matching MPNs…</span>
                    )}
                  </div>

                  {error && <p className="text-sm font-medium text-destructive">{error}</p>}

                  <div className="overflow-auto rounded-lg border border-border">
                    <table className="w-full min-w-[640px] text-xs">
                      <thead>
                        <tr className="border-b border-border bg-muted/50">
                          <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                            RefDes
                          </th>
                          <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                            MPN
                          </th>
                          <th className="px-3 py-2 text-right font-medium text-muted-foreground">
                            Qty
                          </th>
                          <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                            Description
                          </th>
                          <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                            Inventory item
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {rows.map((r) => {
                          const itemId = resolvedItemId(r.mpn);
                          const item = itemId ? itemById.get(itemId) : undefined;
                          const mpnKey = r.mpn?.toLowerCase() ?? '';
                          return (
                            <tr
                              key={[r.refDes, r.mpn, r.manufacturer, r.qty, r.description].join(
                                '\u0000',
                              )}
                              className="hover:bg-muted/20"
                            >
                              <td className="px-3 py-1.5 font-mono text-muted-foreground">
                                {r.refDes ?? '—'}
                              </td>
                              <td className="px-3 py-1.5 font-mono">{r.mpn ?? '—'}</td>
                              <td className="px-3 py-1.5 text-right tabular-nums">{r.qty}</td>
                              <td className="max-w-[160px] truncate px-3 py-1.5 text-muted-foreground">
                                {r.description ?? '—'}
                              </td>
                              <td className="px-3 py-1.5">
                                {r.mpn ? (
                                  <select
                                    className="w-full rounded border border-border/70 bg-background py-0.5 px-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40"
                                    value={overrides[mpnKey] ?? item?.id ?? ''}
                                    disabled={step === 'importing'}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setOverrides((prev) =>
                                        val
                                          ? { ...prev, [mpnKey]: val }
                                          : Object.fromEntries(
                                              Object.entries(prev).filter(([k]) => k !== mpnKey),
                                            ),
                                      );
                                    }}
                                  >
                                    <option value="">— unmatched —</option>
                                    {item && (
                                      <option value={item.id}>
                                        {item.code} · {item.name}
                                      </option>
                                    )}
                                    {items
                                      .filter((it) => it.id !== item?.id)
                                      .map((it) => (
                                        <option key={it.id} value={it.id}>
                                          {it.code} · {it.name}
                                        </option>
                                      ))}
                                  </select>
                                ) : (
                                  <span className="italic text-muted-foreground">
                                    free-text line
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* DONE */}
              {step === 'done' && (
                <div className="flex flex-col items-center gap-3 py-10 text-center">
                  <span className="text-5xl">✅</span>
                  <p className="text-base font-semibold text-foreground">
                    EBOM imported successfully
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {rows.length} components added as Engineering BOM
                  </p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 py-4">
              <button
                type="button"
                onClick={reset}
                className="rounded-lg px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {step === 'done' ? 'Close' : 'Cancel'}
              </button>
              {step === 'preview' && (
                <button
                  type="button"
                  onClick={handleImport}
                  disabled={isPending || rows.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-opacity disabled:opacity-50"
                >
                  {isPending ? 'Importing…' : `Import ${rows.length} rows as EBOM`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
