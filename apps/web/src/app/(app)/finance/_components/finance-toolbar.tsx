'use client';

import { downloadCsv } from '@/lib/csv';
import { fyLabel } from '@/lib/fy';
import type { FinancialReport } from '@/server/queries/finance';
import { Download, FileText } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

/**
 * Finance report toolbar: fiscal-year switcher + CSV / PDF export. The full
 * report is passed in so CSV export is instant and offline (no round-trip);
 * the PDF is rendered server-side via /api/finance/report/pdf.
 */
export function FinanceToolbar({
  report,
  fyOptions,
}: {
  report: FinancialReport;
  fyOptions: string[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function onFyChange(fy: string) {
    startTransition(() => router.push(`/finance?fy=${fy}`));
  }

  function exportCsv() {
    const r = report;
    const rows: Array<[string, string, number | string]> = [
      ['Headline', 'Cash position', r.headline.cash],
      ['Headline', 'Revenue (ex-GST)', r.headline.revenue],
      ['Headline', 'Gross profit', r.headline.grossProfit],
      ['Headline', 'Gross margin %', r.headline.grossMarginPct],
      ['Headline', 'Operating profit', r.headline.netProfit],
      ['Headline', 'Net margin %', r.headline.netMarginPct],
      ['Headline', 'Net cash flow', r.headline.netCashFlow],
      ['Headline', 'Runway (months)', r.headline.runwayMonths ?? 'Cash-flow positive'],
      ['P&L', 'Revenue (ex-GST)', r.pnl.revenue],
      ['P&L', 'Cost of materials (COGS)', r.pnl.cogs],
      ['P&L', 'Gross profit', r.pnl.grossProfit],
      ['P&L', 'Vendor bills (ex-GST)', r.pnl.vendorBills],
      ['P&L', 'Employee expenses', r.pnl.employeeExpenses],
      ['P&L', 'Operating expenses', r.pnl.operatingExpenses],
      ['P&L', 'Operating profit (EBITDA)', r.pnl.operatingProfit],
      ['Cash flow', 'Customer receipts', r.cashFlow.customerReceipts],
      ['Cash flow', 'Vendor payments', r.cashFlow.vendorPayments],
      ['Cash flow', 'Expense payments', r.cashFlow.expensePayments],
      ['Cash flow', 'Net cash flow', r.cashFlow.net],
      ['Working capital', 'Receivables outstanding', r.workingCapital.arOutstanding],
      ['Working capital', 'DSO (days)', r.workingCapital.dso],
      ['Working capital', 'Payables outstanding', r.workingCapital.apOutstanding],
      ['Working capital', 'DPO (days)', r.workingCapital.dpo],
      ['Working capital', 'Inventory value', r.workingCapital.inventoryValue],
      ['Working capital', 'DIO (days)', r.workingCapital.dio],
      ['Working capital', 'Cash conversion cycle (days)', r.workingCapital.cashConversionCycle],
      ['GST', 'Output GST', r.gst.output],
      ['GST', 'Input GST (ITC)', r.gst.input],
      ['GST', 'Net GST liability', r.gst.net],
    ];
    for (const b of r.workingCapital.arBuckets)
      rows.push(['Receivables ageing', b.label, b.amount]);
    for (const b of r.workingCapital.apBuckets) rows.push(['Payables ageing', b.label, b.amount]);
    for (const c of r.revenueAnalytics.topCustomers)
      rows.push(['Revenue by customer', c.name, c.revenue]);
    for (const u of r.revenueAnalytics.byBusinessUnit)
      rows.push(['Revenue by business unit', u.unit, u.revenue]);
    for (const m of r.revenueAnalytics.monthly) rows.push(['Revenue by month', m.label, m.total]);

    downloadCsv(`Financial-Report-${r.fy}`, ['Section', 'Metric', 'Value (INR)'], rows);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor="fy-select">
        Fiscal year
      </label>
      <select
        id="fy-select"
        value={report.fy}
        onChange={(e) => onFyChange(e.target.value)}
        disabled={pending}
        className="h-9 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
      >
        {fyOptions.map((fy) => (
          <option key={fy} value={fy}>
            {fyLabel(fy)}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={exportCsv}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-accent"
      >
        <Download className="size-4" />
        CSV
      </button>

      <a
        href={`/api/finance/report/pdf?fy=${report.fy}`}
        className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
      >
        <FileText className="size-4" />
        PDF
      </a>
    </div>
  );
}
