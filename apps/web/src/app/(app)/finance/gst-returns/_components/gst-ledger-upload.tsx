'use client';

import { importGstLedger } from '@/server/actions/gst-ledger';
import { Loader2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';

const FIELD =
  'h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40';

export function GstLedgerUpload({ hasSnapshot }: { hasSnapshot: boolean }) {
  const router = useRouter();
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const file = data.get('file');
    if (!(file instanceof File) || file.size === 0) {
      toast.error('Choose the GST ledger file');
      return;
    }
    start(async () => {
      try {
        const res = await importGstLedger(data);
        toast.success(
          `GST position imported — ITC ₹${res.creditTotal.toLocaleString('en-IN')}, ${res.ledgerCount} ledgers`,
        );
        form.reset();
        setOpen(false);
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not import the file');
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
          <Upload className="size-4 text-emerald-600" />
          {hasSnapshot ? 'Upload a newer GST portal ledger' : 'Import GST portal ledger'}
        </span>
        <span className="text-xs text-muted-foreground">
          {open ? 'Close' : 'Download "Ledger Details" from the GST portal →'}
        </span>
      </button>

      {open && (
        <form
          ref={formRef}
          onSubmit={submit}
          className="grid grid-cols-1 gap-3 border-t border-border/70 p-4 sm:grid-cols-2"
        >
          <div className="space-y-1 sm:col-span-2">
            <label
              htmlFor={`${uid}-f`}
              className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
            >
              Ledger file (.xls / .xlsx from the GST portal)
            </label>
            <input
              id={`${uid}-f`}
              name="file"
              type="file"
              accept=".xls,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-emerald-700 hover:file:bg-emerald-100"
              required
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor={`${uid}-d`}
              className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
            >
              Balances as of
            </label>
            <input
              id={`${uid}-d`}
              name="asOf"
              type="date"
              value={asOf}
              onChange={(e) => setAsOf(e.target.value)}
              className={FIELD}
              required
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor={`${uid}-g`}
              className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
            >
              GSTIN (optional)
            </label>
            <input id={`${uid}-g`} name="gstin" className={FIELD} placeholder="27ABCDE1234F1Z5" />
          </div>
          <div className="flex items-end justify-end sm:col-span-2">
            <button
              type="submit"
              disabled={pending}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-60"
            >
              {pending && <Loader2 className="size-4 animate-spin" />}
              Import snapshot
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground sm:col-span-2">
            On the GST portal:{' '}
            <span className="font-medium">Services → Ledgers → Ledger Details</span> → download. We
            parse the Cash / Credit / Liability balances and store them as the portal position — no
            API needed.
          </p>
        </form>
      )}
    </div>
  );
}
