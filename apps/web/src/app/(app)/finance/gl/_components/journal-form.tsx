'use client';

import { ACCOUNTS } from '@/lib/chart-of-accounts';
import { cn, formatINR } from '@/lib/utils';
import { createJournalEntry } from '@/server/actions/journal';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { toast } from 'sonner';

const FIELD =
  'h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40';

interface Line {
  id: string;
  account: string;
  debit: string;
  credit: string;
}

// Deterministic ids (server + client agree on first render; avoids hydration drift).
let lineSeq = 0;
const nextId = (): string => `l${lineSeq++}`;
const emptyLine = (account: string): Line => ({ id: nextId(), account, debit: '', credit: '' });
const initialLines = (): Line[] => [emptyLine('1000'), emptyLine('2000')];

export function JournalForm() {
  const router = useRouter();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState<Line[]>(initialLines);

  const totalDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const diff = Math.round((totalDebit - totalCredit) * 100) / 100;
  const balanced = diff === 0 && totalDebit > 0;

  function update(i: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }
  function addLine() {
    setLines((prev) => [...prev, emptyLine(ACCOUNTS[0]?.code ?? '1000')]);
  }
  function removeLine(i: number) {
    setLines((prev) => (prev.length <= 2 ? prev : prev.filter((_, idx) => idx !== i)));
  }
  function reset() {
    setNarration('');
    setLines(initialLines());
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!balanced) {
      toast.error('Debits must equal credits and be non-zero');
      return;
    }
    start(async () => {
      try {
        await createJournalEntry({
          entryDate,
          narration: narration || undefined,
          lines: lines
            .filter((l) => Number(l.debit) > 0 || Number(l.credit) > 0)
            .map((l) => ({
              account: l.account,
              debit: Number(l.debit) || 0,
              credit: Number(l.credit) || 0,
            })),
        });
        toast.success('Journal entry posted');
        reset();
        setOpen(false);
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not post the journal');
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
          Post a manual journal
        </span>
        <span className="text-xs text-muted-foreground">
          {open ? 'Close' : 'Adjustments, accruals, reclasses →'}
        </span>
      </button>

      {open && (
        <form onSubmit={submit} className="space-y-3 border-t border-border/70 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor={`${uid}-d`}
                className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
              >
                Entry date
              </label>
              <input
                id={`${uid}-d`}
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className={FIELD}
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`${uid}-n`}
                className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
              >
                Narration
              </label>
              <input
                id={`${uid}-n`}
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                placeholder="e.g. Accrue March rent"
                className={FIELD}
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border/70">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2 text-left font-semibold">Account</th>
                  <th className="px-3 py-2 text-right font-semibold">Debit</th>
                  <th className="px-3 py-2 text-right font-semibold">Credit</th>
                  <th className="w-10 px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {lines.map((line, i) => (
                  <tr key={line.id}>
                    <td className="px-3 py-1.5">
                      <select
                        aria-label="Account"
                        value={line.account}
                        onChange={(e) => update(i, { account: e.target.value })}
                        className={FIELD}
                      >
                        {ACCOUNTS.map((a) => (
                          <option key={a.code} value={a.code}>
                            {a.code} · {a.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        aria-label="Debit"
                        type="number"
                        min="0"
                        step="any"
                        value={line.debit}
                        onChange={(e) => update(i, { debit: e.target.value, credit: '' })}
                        className={cn(FIELD, 'text-right tabular-nums')}
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        aria-label="Credit"
                        type="number"
                        min="0"
                        step="any"
                        value={line.credit}
                        onChange={(e) => update(i, { credit: e.target.value, debit: '' })}
                        className={cn(FIELD, 'text-right tabular-nums')}
                      />
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => removeLine(i)}
                        disabled={lines.length <= 2}
                        className="text-muted-foreground transition-colors hover:text-red-600 disabled:opacity-30"
                        aria-label="Remove line"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border/70 bg-accent/40 text-sm font-semibold">
                  <td className="px-3 py-2 text-foreground">Totals</td>
                  <td className="px-3 py-2 text-right tabular-nums text-foreground">
                    {formatINR(totalDebit)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-foreground">
                    {formatINR(totalCredit)}
                  </td>
                  <td className="px-3 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={addLine}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:underline"
            >
              <Plus className="size-3.5" />
              Add line
            </button>
            <span
              className={cn(
                'rounded-full px-3 py-1 text-xs font-semibold',
                balanced ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700',
              )}
            >
              {totalDebit === 0
                ? 'Enter amounts'
                : balanced
                  ? 'Balanced ✓'
                  : `Out of balance by ${formatINR(Math.abs(diff))}`}
            </span>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={pending || !balanced}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50"
            >
              {pending && <Loader2 className="size-4 animate-spin" />}
              Post journal
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Manual journals require migration 0029. They post against the chart-of-account codes and
            merge into the posted ledger alongside the auto-generated subledger entries.
          </p>
        </form>
      )}
    </div>
  );
}
