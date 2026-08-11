/**
 * Financial Report PDF — board-ready one/two-page statement in the RAPID
 * CIRCUITRY brand style (matches the sales-doc / PO letterhead). Rendered
 * server-side via @react-pdf/renderer. Amounts use "Rs." (not the ₹ glyph,
 * which Helvetica does not embed).
 */
import { formatINR } from '@/lib/utils';
import type { FinancialReport } from '@/server/queries/finance';
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';

const C = {
  dark: '#0A0A0A',
  green: '#4ADE80',
  white: '#FFFFFF',
  grey: '#F2F2F2',
  ink: '#111111',
  muted: '#555555',
  grid: '#BFBFBF',
  red: '#B91C1C',
  emerald: '#047857',
};

const s = StyleSheet.create({
  page: {
    fontFamily: 'Helvetica',
    fontSize: 8,
    color: C.ink,
    backgroundColor: C.white,
    paddingBottom: 28,
  },
  hdrRow: { flexDirection: 'row', alignItems: 'stretch' },
  hdrBadge: {
    backgroundColor: C.dark,
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: 'center',
    width: '36%',
  },
  wordmark: { fontSize: 16, fontFamily: 'Helvetica-Bold', color: C.white, letterSpacing: 1 },
  wSub: { fontSize: 7, color: '#94a3b8', marginTop: 2 },
  hdrInfo: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  hdrName: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: C.ink },
  hdrSubtitle: { fontSize: 7, color: C.muted, marginTop: 1 },
  hdrAddr: { fontSize: 7, color: C.ink, marginTop: 1 },
  greenRule: { height: 3, backgroundColor: C.green, marginBottom: 8 },
  titleBar: {
    backgroundColor: C.dark,
    marginHorizontal: 14,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  title: { color: C.white, fontFamily: 'Helvetica-Bold', fontSize: 11, letterSpacing: 0.5 },
  titleSub: { color: '#cbd5e1', fontSize: 7.5, marginTop: 1 },
  kpiRow: { flexDirection: 'row', marginHorizontal: 14, marginTop: 8, gap: 6 },
  kpiCell: { flex: 1, borderWidth: 0.5, borderColor: C.grid, backgroundColor: C.grey, padding: 6 },
  kpiLabel: { fontSize: 6.5, color: C.muted, textTransform: 'uppercase', letterSpacing: 0.4 },
  kpiValue: { fontSize: 11, fontFamily: 'Helvetica-Bold', color: C.ink, marginTop: 2 },
  kpiHint: { fontSize: 6.5, color: C.muted, marginTop: 1 },
  cols: { flexDirection: 'row', marginHorizontal: 14, marginTop: 10, gap: 8 },
  block: { borderWidth: 0.5, borderColor: C.grid },
  blockTitle: {
    backgroundColor: C.dark,
    color: C.white,
    fontFamily: 'Helvetica-Bold',
    fontSize: 8,
    paddingVertical: 3,
    paddingHorizontal: 6,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2.5,
    paddingHorizontal: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: C.grid,
  },
  rowLabel: { fontSize: 7.5, color: C.ink },
  rowVal: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: C.ink },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3.5,
    paddingHorizontal: 6,
    backgroundColor: C.grey,
  },
  totalLabel: { fontSize: 8, fontFamily: 'Helvetica-Bold' },
  totalVal: { fontSize: 9, fontFamily: 'Helvetica-Bold' },
  sectionTitle: {
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 4,
    fontSize: 8.5,
    fontFamily: 'Helvetica-Bold',
    color: C.ink,
  },
  note: { marginHorizontal: 14, marginTop: 6, fontSize: 6.5, color: C.muted, lineHeight: 1.4 },
  footer: {
    position: 'absolute',
    bottom: 12,
    left: 14,
    right: 14,
    borderTopWidth: 1,
    borderTopColor: C.green,
    paddingTop: 3,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  footerTxt: { fontSize: 7, color: C.muted },
});

function inr(v: number): string {
  const sign = v < 0 ? '-' : '';
  return `${sign}Rs. ${formatINR(Math.abs(v), { withSymbol: false })}`;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={[s.rowVal, strong ? { color: C.ink } : { fontFamily: 'Helvetica' }]}>
        {value}
      </Text>
    </View>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.totalRow}>
      <Text style={s.totalLabel}>{label}</Text>
      <Text style={s.totalVal}>{value}</Text>
    </View>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={s.kpiCell}>
      <Text style={s.kpiLabel}>{label}</Text>
      <Text style={s.kpiValue}>{value}</Text>
      {hint ? <Text style={s.kpiHint}>{hint}</Text> : null}
    </View>
  );
}

export interface FinancialReportPdfProps {
  report: FinancialReport;
  fyLabel: string;
  generatedAt: string;
  company: { legalName: string; subtitle: string; addressLines: string[] };
}

export function FinancialReportPdf({
  report,
  fyLabel,
  generatedAt,
  company,
}: FinancialReportPdfProps) {
  const { pnl, cashFlow, workingCapital: wc, gst, revenueAnalytics: ra, headline: h } = report;

  return (
    <Document>
      <Page size="A4" style={s.page}>
        {/* Letterhead */}
        <View style={s.hdrRow}>
          <View style={s.hdrBadge}>
            <Text>
              <Text style={s.wordmark}>RAPID </Text>
              <Text style={[s.wordmark, { color: C.green }]}>CIRCUITRY</Text>
            </Text>
            <Text style={s.wSub}>Electronics &amp; Engineering</Text>
          </View>
          <View style={s.hdrInfo}>
            <Text style={s.hdrName}>{company.legalName}</Text>
            <Text style={s.hdrSubtitle}>{company.subtitle}</Text>
            {company.addressLines.map((l) => (
              <Text key={l} style={s.hdrAddr}>
                {l}
              </Text>
            ))}
          </View>
        </View>
        <View style={s.greenRule} />

        <View style={s.titleBar}>
          <Text style={s.title}>FINANCIAL REPORT — {fyLabel}</Text>
          <Text style={s.titleSub}>Year to date · Generated {generatedAt}</Text>
        </View>

        {/* Headline KPIs */}
        <View style={s.kpiRow}>
          <Kpi label="Cash position" value={inr(h.cash)} hint={cashFlow.cashSource} />
          <Kpi
            label="Revenue (ex-GST)"
            value={inr(h.revenue)}
            hint={`${report.invoices.count} invoices`}
          />
          <Kpi label="Gross margin" value={`${h.grossMarginPct}%`} hint={inr(h.grossProfit)} />
          <Kpi
            label="Operating profit"
            value={inr(h.netProfit)}
            hint={`${h.netMarginPct}% margin`}
          />
        </View>

        {/* P&L | Cash + GST */}
        <View style={s.cols}>
          <View style={[s.block, { flex: 1.4 }]}>
            <Text style={s.blockTitle}>PROFIT &amp; LOSS (accrual, ex-GST)</Text>
            <Row label="Revenue (recognised)" value={inr(pnl.revenue)} strong />
            <Row label="Less: Cost of materials (COGS)" value={inr(-pnl.cogs)} />
            <Total
              label="Gross profit"
              value={`${inr(pnl.grossProfit)}  (${pnl.grossMarginPct}%)`}
            />
            <Row label="Less: Vendor bills (ex-GST)" value={inr(-pnl.vendorBills)} />
            <Row label="Less: Employee expenses" value={inr(-pnl.employeeExpenses)} />
            <Total
              label="Operating profit (EBITDA)"
              value={`${inr(pnl.operatingProfit)}  (${pnl.netMarginPct}%)`}
            />
          </View>
          <View style={{ flex: 1, gap: 8 }}>
            <View style={s.block}>
              <Text style={s.blockTitle}>CASH FLOW (FYTD)</Text>
              <Row label="+ Customer receipts" value={inr(cashFlow.customerReceipts)} />
              <Row label="- Vendor payments" value={inr(cashFlow.vendorPayments)} />
              <Row label="- Expense payouts" value={inr(cashFlow.expensePayments)} />
              <Total label="Net cash flow" value={inr(cashFlow.net)} />
            </View>
            <View style={s.block}>
              <Text style={s.blockTitle}>GST</Text>
              <Row label="Output GST (sales)" value={inr(gst.output)} />
              <Row label="Input GST / ITC" value={inr(gst.input)} />
              <Total
                label={gst.net >= 0 ? 'Net GST payable' : 'Net ITC credit'}
                value={inr(Math.abs(gst.net))}
              />
            </View>
          </View>
        </View>

        {/* Working capital */}
        <Text style={s.sectionTitle}>Working capital &amp; liquidity</Text>
        <View style={[s.block, { marginHorizontal: 14 }]}>
          <Row label={`Receivables (AR) — DSO ${wc.dso} days`} value={inr(wc.arOutstanding)} />
          <Row label={`Payables (AP) — DPO ${wc.dpo} days`} value={inr(wc.apOutstanding)} />
          <Row label={`Inventory — DIO ${wc.dio} days`} value={inr(wc.inventoryValue)} />
          <Total
            label="Cash conversion cycle (DSO + DIO − DPO)"
            value={`${wc.cashConversionCycle} days`}
          />
        </View>

        {/* Revenue mix */}
        <View style={s.cols}>
          <View style={[s.block, { flex: 1 }]}>
            <Text style={s.blockTitle}>TOP CUSTOMERS</Text>
            {ra.topCustomers.length === 0 ? (
              <Row label="No invoiced revenue yet" value="—" />
            ) : (
              ra.topCustomers.map((c) => <Row key={c.name} label={c.name} value={inr(c.revenue)} />)
            )}
          </View>
          <View style={[s.block, { flex: 1 }]}>
            <Text style={s.blockTitle}>REVENUE BY BUSINESS UNIT</Text>
            {ra.byBusinessUnit.length === 0 ? (
              <Row label="No item-linked revenue yet" value="—" />
            ) : (
              ra.byBusinessUnit.map((u) => (
                <Row key={u.unit} label={u.unit} value={inr(u.revenue)} />
              ))
            )}
          </View>
        </View>

        <Text style={s.note}>
          Basis: revenue from submitted tax invoices (ex-GST); receivables GST-inclusive net of
          customer payments; COGS from inventory consumption; vendor bills &amp; expenses as
          operating costs (GST shown separately as input credit). Day-metrics annualise on a
          trailing 365 days. Indicative management report — reconcile against books and GSTR filings
          before statutory use.
        </Text>

        <View style={s.footer} fixed>
          <Text style={s.footerTxt}>
            {company.legalName} · Confidential — internal financial report
          </Text>
          <Text style={s.footerTxt}>Generated {generatedAt}</Text>
        </View>
      </Page>
    </Document>
  );
}
