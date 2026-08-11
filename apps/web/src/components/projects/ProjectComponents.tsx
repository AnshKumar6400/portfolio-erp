'use client';

import { cn, formatINR } from '@/lib/utils';
import { promoteEbomToMbom } from '@/server/actions/bom-import';
import {
  addBomComponent,
  issueBomLine,
  releaseBomLine,
  removeBomLine,
  reserveBomLine,
  updateBomLineQty,
} from '@/server/actions/project-bom';
import type { BomItemOption, MaterialsLedgerRow, ProjectBom } from '@/server/queries/project-bom';
import { ChevronDown, ChevronRight, Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { BomImportDialog } from './BomImportDialog';

const numFmt = (n: number): string =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(n);

/**
 * Project components / BOM — Phase 1a. Internal only (never rendered in the
 * client portal). Read-only for non-editor roles; editors (ceo/pm/engineer) get
 * the item picker + inline qty edit + remove. Planned cost = Σ(qty × unit cost).
 */
export function ProjectComponents({
  projectId,
  bom,
  ebom = null,
  items,
  canEdit,
  ledger = [],
}: {
  projectId: string;
  bom: ProjectBom;
  ebom?: ProjectBom | null;
  items: BomItemOption[];
  canEdit: boolean;
  ledger?: MaterialsLedgerRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [isPromoting, startPromoteTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Add-component form state.
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<BomItemOption | null>(null);
  const [qty, setQty] = useState('1');
  const [refDes, setRefDes] = useState('');

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return items
      .filter(
        (it) =>
          it.code.toLowerCase().includes(q) ||
          it.name.toLowerCase().includes(q) ||
          (it.mpn?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 8);
  }, [items, query]);

  function run(fn: () => Promise<void>) {
    setError(null);
    startTransition(async () => {
      try {
        await fn();
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Something went wrong');
      }
    });
  }

  function onAdd() {
    if (!selected) {
      setError('Pick an item first');
      return;
    }
    const n = Number(qty);
    if (!Number.isFinite(n) || n <= 0) {
      setError('Quantity must be greater than zero');
      return;
    }
    run(async () => {
      await addBomComponent({
        projectId,
        itemId: selected.id,
        qty: n,
        refDes: refDes.trim() || undefined,
      });
      setSelected(null);
      setQuery('');
      setQty('1');
      setRefDes('');
    });
  }

  return (
    <div className="space-y-6">
      {/* Engineering BOM (EBOM) — from CSV import */}
      <EbomPanel
        ebom={ebom}
        canEdit={canEdit}
        projectId={projectId}
        items={items}
        isPromoting={isPromoting}
        onImported={() => router.refresh()}
        onPromote={() =>
          startPromoteTransition(async () => {
            if (ebom?.versionId) await promoteEbomToMbom(ebom.versionId, projectId);
            router.refresh();
          })
        }
      />

      {/* Manufacturing BOM (MBOM) — existing */}
      <div className="space-y-3">
        {/* Lines */}
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
          <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              Bill of Materials
              {bom.versionLabel && (
                <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                  {bom.versionLabel}
                </span>
              )}
            </div>
            <div className="flex gap-5 text-right">
              <div>
                <p className="text-xs text-muted-foreground">Planned</p>
                <p className="text-base font-bold tabular-nums text-foreground">
                  {formatINR(bom.plannedCost)}
                </p>
              </div>
              {bom.actualCost > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground">Actual (issued)</p>
                  <p className="text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatINR(bom.actualCost)}
                  </p>
                </div>
              )}
            </div>
          </div>

          {bom.lines.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              No components yet.{' '}
              {canEdit ? 'Add inventory items below to build this project’s BOM.' : ''}
            </p>
          ) : (
            <div className="divide-y divide-border/70">
              <div className="hidden grid-cols-[1fr_auto_auto_auto_auto] gap-3 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:grid">
                <span>Component</span>
                <span className="w-20 text-right">Qty</span>
                <span className="w-28 text-right">Unit cost</span>
                <span className="w-28 text-right">Line cost</span>
                <span className="w-8" />
              </div>
              {bom.lines.map((l) => (
                <div
                  key={l.id}
                  className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-[1fr_auto_auto_auto_auto] sm:items-center sm:gap-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {l.itemName ?? l.description ?? l.mpn ?? 'Component'}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[l.itemCode, l.refDes && `Ref ${l.refDes}`, l.mpn]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </p>
                    {l.itemId && bom.availabilityKnown && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-muted-foreground">
                          on-hand {numFmt(l.onHand ?? 0)}
                        </span>
                        {l.reservedQty > 0 && (
                          <span className="rounded-full bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                            reserved {numFmt(l.reservedQty)}
                          </span>
                        )}
                        {l.issuedQty > 0 && (
                          <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                            issued {numFmt(l.issuedQty)}
                          </span>
                        )}
                        {l.short > 0 && (
                          <span className="rounded-full bg-amber-50 px-1.5 py-0.5 font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                            short {numFmt(l.short)}
                          </span>
                        )}
                        {canEdit && (
                          <>
                            {l.reservedQty < l.qty - l.issuedQty && (
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() => run(() => reserveBomLine(l.id, projectId))}
                                className="rounded border px-1.5 py-0.5 font-medium text-foreground hover:bg-accent disabled:opacity-50"
                              >
                                Reserve
                              </button>
                            )}
                            {l.reservedQty > 0 && (
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() => run(() => releaseBomLine(l.id, projectId))}
                                className="rounded border px-1.5 py-0.5 text-muted-foreground hover:bg-accent disabled:opacity-50"
                              >
                                Release
                              </button>
                            )}
                            {l.issuedQty < l.qty && (
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() => run(() => issueBomLine(l.id, projectId))}
                                className="rounded border border-emerald-500/40 px-1.5 py-0.5 font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-300"
                              >
                                Issue
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="sm:w-20 sm:text-right">
                    {canEdit ? (
                      <input
                        type="number"
                        min="0"
                        step="any"
                        defaultValue={l.qty}
                        disabled={pending}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v > 0 && v !== l.qty) {
                            run(() => updateBomLineQty(l.id, projectId, v));
                          }
                        }}
                        className="h-8 w-full rounded-md border border-border bg-background px-2 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/40 sm:w-20"
                        aria-label="Quantity"
                      />
                    ) : (
                      <span className="text-sm tabular-nums text-foreground">{l.qty}</span>
                    )}
                  </div>
                  <div className="text-sm tabular-nums text-muted-foreground sm:w-28 sm:text-right">
                    {formatINR(l.unitCost)}
                    <span className="text-xs"> /{l.uom ?? 'Nos'}</span>
                  </div>
                  <div className="text-sm font-medium tabular-nums text-foreground sm:w-28 sm:text-right">
                    {formatINR(l.lineCost)}
                  </div>
                  <div className="sm:w-8 sm:text-right">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => run(() => removeBomLine(l.id, projectId))}
                        disabled={pending}
                        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                        aria-label="Remove component"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Add component */}
        {canEdit && (
          <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
              <div className="relative flex-1">
                {selected ? (
                  <div className="flex h-9 items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-50/60 px-3">
                    <span className="truncate text-sm font-medium text-foreground">
                      <span className="font-mono text-xs text-muted-foreground">
                        {selected.code}
                      </span>{' '}
                      {selected.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelected(null)}
                      className="shrink-0 text-muted-foreground hover:text-foreground"
                      aria-label="Clear selection"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search inventory by code, name or MPN…"
                      className="h-9 w-full rounded-lg border border-border bg-background pl-8 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                    />
                    {matches.length > 0 && (
                      <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-border bg-card py-1 shadow-pop">
                        {matches.map((it) => (
                          <li key={it.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelected(it);
                                setQuery('');
                              }}
                              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-medium text-foreground">
                                  {it.name}
                                </span>
                                <span className="block truncate text-xs text-muted-foreground">
                                  <span className="font-mono">{it.code}</span>
                                  {it.mpn ? ` · ${it.mpn}` : ''}
                                </span>
                              </span>
                              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                {formatINR(it.defaultRate)}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>

              <input
                value={refDes}
                onChange={(e) => setRefDes(e.target.value)}
                placeholder="RefDes (opt)"
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 sm:w-28"
              />
              <input
                type="number"
                min="0"
                step="any"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder="Qty"
                aria-label="Quantity"
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/40 sm:w-24"
              />
              <button
                type="button"
                onClick={onAdd}
                disabled={pending || !selected}
                className={cn(
                  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold text-white shadow-sm transition-colors',
                  pending || !selected
                    ? 'bg-emerald-600/50'
                    : 'bg-emerald-600 hover:bg-emerald-700',
                )}
              >
                {pending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Plus className="size-4" />
                )}
                Add
              </button>
            </div>
            {error && <p className="mt-2 text-xs font-medium text-red-600">{error}</p>}
            {items.length === 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                No inventory items found. Add items under Inventory first.
              </p>
            )}
          </div>
        )}

        {ledger.length > 0 && <MaterialsLedger rows={ledger} />}
      </div>
      {/* end MBOM */}
    </div>
  );
}

function MaterialsLedger({ rows }: { rows: MaterialsLedgerRow[] }) {
  const [open, setOpen] = useState(false);
  const total = rows.reduce((s, r) => s + r.lineCost, 0);
  const fmt = (d: Date) =>
    new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  return (
    <div className="mt-4 rounded-xl border border-border">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold hover:bg-muted/40"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2">
          {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          Materials Ledger
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
            {rows.length}
          </span>
        </span>
        <span className="tabular-nums text-muted-foreground">Actual {formatINR(total)}</span>
      </button>

      {open && (
        <div className="border-t border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="px-4 py-2 text-left font-medium text-muted-foreground">Item</th>
                <th className="px-4 py-2 text-right font-medium text-muted-foreground">Qty</th>
                <th className="px-4 py-2 text-right font-medium text-muted-foreground">
                  Unit Cost
                </th>
                <th className="px-4 py-2 text-right font-medium text-muted-foreground">Total</th>
                <th className="px-4 py-2 text-left font-medium text-muted-foreground">Note</th>
                <th className="px-4 py-2 text-right font-medium text-muted-foreground">Date</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0 hover:bg-muted/20">
                  <td className="px-4 py-2">
                    {r.itemCode && (
                      <span className="mr-1.5 font-mono text-xs text-muted-foreground">
                        {r.itemCode}
                      </span>
                    )}
                    {r.itemName ?? '—'}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{numFmt(r.qty)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatINR(r.unitCost)}</td>
                  <td className="px-4 py-2 text-right tabular-nums font-medium">
                    {formatINR(r.lineCost)}
                  </td>
                  <td className="px-4 py-2 text-xs text-muted-foreground">{r.note ?? ''}</td>
                  <td className="px-4 py-2 text-right text-xs text-muted-foreground">
                    {fmt(r.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border bg-muted/30">
                <td
                  colSpan={3}
                  className="px-4 py-2 text-right text-xs font-semibold text-muted-foreground"
                >
                  Total actual cost
                </td>
                <td className="px-4 py-2 text-right tabular-nums font-bold">{formatINR(total)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

interface EbomPanelProps {
  ebom: ProjectBom | null;
  canEdit: boolean;
  projectId: string;
  items: BomItemOption[];
  isPromoting: boolean;
  onImported: () => void;
  onPromote: () => void;
}

function EbomPanel({
  ebom,
  canEdit,
  projectId,
  items,
  isPromoting,
  onImported,
  onPromote,
}: EbomPanelProps) {
  const hasLines = (ebom?.lineCount ?? 0) > 0;

  return (
    <div className="rounded-xl border border-border/70 bg-card shadow-card">
      <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-foreground">Engineering BOM</span>
          {ebom?.versionLabel && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
              {ebom.versionLabel}
            </span>
          )}
          {hasLines && (
            <span className="text-xs text-muted-foreground">{ebom?.lineCount} parts</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {canEdit && (
            <BomImportDialog projectId={projectId} items={items} onImported={onImported} />
          )}
          {canEdit && hasLines && (
            <button
              type="button"
              disabled={isPromoting}
              onClick={onPromote}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-sm transition-opacity disabled:opacity-50"
            >
              {isPromoting ? 'Promoting…' : 'Promote to MBOM'}
            </button>
          )}
        </div>
      </div>

      {!hasLines ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">
          No EBOM yet.{' '}
          {canEdit
            ? 'Import a CSV from KiCad or any EDA tool to populate the engineering BOM.'
            : 'The engineering BOM has not been imported.'}
        </p>
      ) : (
        <div className="overflow-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-muted/50">
                <th className="px-4 py-2 text-left font-medium text-muted-foreground">RefDes</th>
                <th className="px-4 py-2 text-left font-medium text-muted-foreground">MPN</th>
                <th className="px-4 py-2 text-left font-medium text-muted-foreground">
                  Inventory item
                </th>
                <th className="px-4 py-2 text-right font-medium text-muted-foreground">Qty</th>
                <th className="px-4 py-2 text-right font-medium text-muted-foreground">
                  Unit cost
                </th>
                <th className="px-4 py-2 text-right font-medium text-muted-foreground">
                  Line cost
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {ebom?.lines.map((l) => (
                <tr key={l.id} className="hover:bg-muted/20">
                  <td className="px-4 py-2 font-mono text-muted-foreground">{l.refDes ?? '—'}</td>
                  <td className="px-4 py-2 font-mono">{l.mpn ?? '—'}</td>
                  <td className="px-4 py-2">
                    {l.itemCode ? (
                      <>
                        <span className="font-mono text-muted-foreground">{l.itemCode}</span>{' '}
                        <span className="text-foreground">{l.itemName}</span>
                      </>
                    ) : (
                      <span className="italic text-muted-foreground">unmatched</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {l.qty} {l.uom ?? 'Nos'}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                    {l.unitCost > 0 ? formatINR(l.unitCost) : '—'}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums font-medium">
                    {l.lineCost > 0 ? formatINR(l.lineCost) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border/70 bg-muted/30">
                <td
                  colSpan={5}
                  className="px-4 py-2 text-right text-xs font-medium text-muted-foreground"
                >
                  Planned total
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-xs font-semibold text-foreground">
                  {formatINR(ebom?.plannedCost ?? 0)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
