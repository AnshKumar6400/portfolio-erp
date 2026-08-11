/**
 * React-PDF template mirroring rapidcircuitry-quotation-template.ts (docx design).
 * Layout: A4, 5-column unified table, RAPID CIRCUITRY brand header + green rule.
 */
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';

/* ── design tokens ───────────────────────────────────────────────────────── */
const C = {
  dark: '#0A0A0A',
  green: '#4ADE80',
  white: '#FFFFFF',
  light: '#E8F8EE', // green-tint: totals + amount-in-words
  grey: '#F2F2F2', // neutral: customer / attn rows
  ink: '#111111',
  muted: '#555555',
  grid: '#BFBFBF',
};

/* ── 6-column proportions (HSN/SAC promoted to its own column) */
const W = { no: '5%', desc: '40%', hsn: '14%', sched: '9%', rate: '14%', amt: '18%' };

const s = StyleSheet.create({
  page: { fontFamily: 'Helvetica', fontSize: 8, color: C.ink, backgroundColor: C.white },

  /* ── header ── */
  hdrRow: { flexDirection: 'row', alignItems: 'stretch' },
  hdrBadge: {
    backgroundColor: C.dark,
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: 'center',
    width: '36%',
  },
  wordmark: { fontSize: 16, fontFamily: 'Helvetica-Bold', color: C.white, letterSpacing: 1 },
  wAccent: { color: C.green },
  wSub: { fontSize: 7, color: '#94a3b8', marginTop: 2 },
  hdrInfo: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'flex-end',
    justifyContent: 'center',
    backgroundColor: C.white,
  },
  hdrName: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: C.ink },
  hdrSubtitle: { fontSize: 7, color: C.muted, marginTop: 1 },
  hdrAddr: { fontSize: 7, color: C.ink, marginTop: 1 },
  greenRule: { height: 3, backgroundColor: C.green, marginBottom: 6 },

  /* ── table shell ── */
  table: { marginHorizontal: 14, marginBottom: 8, borderWidth: 0.5, borderColor: C.grid },
  rowBase: { flexDirection: 'row' },

  /* ── generic cell ── */
  cell: {
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRightWidth: 0.5,
    borderRightColor: C.grid,
  },
  cellLast: { paddingHorizontal: 5, paddingVertical: 3 },
  rowBorder: { borderBottomWidth: 0.5, borderBottomColor: C.grid },

  /* ── footer ── */
  footer: {
    position: 'absolute',
    bottom: 12,
    left: 14,
    right: 14,
    borderTopWidth: 1,
    borderTopColor: C.green,
    paddingTop: 3,
  },
  footerTxt: { fontSize: 7, color: C.muted },
});

/* ── helpers ─────────────────────────────────────────────────────────────── */

function fmtDate(d: Date) {
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmt(n: number | string) {
  return Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** GST state codes → state name. Customer addresses store only the 2-digit code. */
const GST_STATE_NAMES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman & Diu',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
};

function addrStr(a?: {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  stateCode?: string;
  pincode?: string;
}) {
  if (!a) return '';
  const stateName = a.state ?? (a.stateCode ? GST_STATE_NAMES[a.stateCode] : undefined);
  const statePart =
    stateName && a.stateCode ? `${stateName} - ${a.stateCode}` : (stateName ?? a.stateCode);
  return [a.line1, a.line2, a.city, statePart, a.pincode].filter(Boolean).join(', ');
}

/* Generic full-width row */
function FullRow({
  text,
  bg,
  bold,
  size,
  color,
  align,
  borderBottom = true,
}: {
  text: string;
  bg?: string;
  bold?: boolean;
  size?: number;
  color?: string;
  align?: 'center' | 'left' | 'right';
  borderBottom?: boolean;
}) {
  return (
    <View style={[s.rowBase, borderBottom ? s.rowBorder : {}, bg ? { backgroundColor: bg } : {}]}>
      <View style={[s.cellLast, { flex: 1 }]}>
        <Text
          style={{
            fontFamily: bold ? 'Helvetica-Bold' : 'Helvetica',
            fontSize: size ?? 8,
            color: color ?? C.ink,
            textAlign: align ?? 'left',
          }}
        >
          {text}
        </Text>
      </View>
    </View>
  );
}

/* Two-section split row (customer | offer-meta) */
function SplitRow({ left, right, bg }: { left: string; right: string; bg?: string }) {
  return (
    <View style={[s.rowBase, s.rowBorder, bg ? { backgroundColor: bg } : {}]}>
      <View style={[s.cell, { width: '68%' }]}>
        <Text>{left}</Text>
      </View>
      <View style={[s.cellLast, { flex: 1 }]}>
        <Text>{right}</Text>
      </View>
    </View>
  );
}

/* 6-column header row */
function ColHeaders() {
  const heads = ['No.', 'Product Description', 'HSN/SAC', 'Qty', 'Rate (INR)', 'Amount (INR)'];
  const widths = [W.no, W.desc, W.hsn, W.sched, W.rate, W.amt];
  return (
    <View style={[s.rowBase, s.rowBorder, { backgroundColor: C.dark }]}>
      {heads.map((h, i) => (
        <View key={h} style={[i < 5 ? s.cell : s.cellLast, { width: widths[i] }]}>
          <Text
            style={{
              fontFamily: 'Helvetica-Bold',
              color: C.white,
              fontSize: 7.5,
              textAlign: i === 1 ? 'left' : 'center',
            }}
          >
            {h}
          </Text>
        </View>
      ))}
    </View>
  );
}

/* Line item row. `amount` is the pre-tax taxable value (qty × rate) so the
 * column reconciles with Basic Value; GST is shown separately in the totals. */
function ItemRow({
  idx,
  description,
  hsnSac,
  qty,
  unitRate,
  amount,
  isLast,
}: {
  idx: number;
  description: string;
  hsnSac: string;
  qty: string | number;
  unitRate: string | number;
  amount: string | number;
  isLast: boolean;
}) {
  return (
    <View style={[s.rowBase, isLast ? {} : s.rowBorder]}>
      <View style={[s.cell, { width: W.no }]}>
        <Text style={{ textAlign: 'center' }}>{idx}</Text>
      </View>
      <View style={[s.cell, { width: W.desc }]}>
        <Text style={{ fontFamily: 'Helvetica-Bold' }}>{description}</Text>
      </View>
      <View style={[s.cell, { width: W.hsn }]}>
        <Text style={{ textAlign: 'center' }}>{hsnSac || '—'}</Text>
      </View>
      <View style={[s.cell, { width: W.sched }]}>
        <Text style={{ textAlign: 'center' }}>{Number(qty)}</Text>
      </View>
      <View style={[s.cell, { width: W.rate }]}>
        <Text style={{ textAlign: 'right' }}>{fmt(unitRate)}</Text>
      </View>
      <View style={[s.cellLast, { width: W.amt }]}>
        <Text style={{ textAlign: 'right' }}>{fmt(amount)}</Text>
      </View>
    </View>
  );
}

/* Totals row (label spanning cols 1-4, value in col 5) */
function TotalRow({
  label,
  value,
  bg,
  bold,
  borderBottom = true,
}: {
  label: string;
  value: string;
  bg?: string;
  bold?: boolean;
  borderBottom?: boolean;
}) {
  return (
    <View style={[s.rowBase, borderBottom ? s.rowBorder : {}, bg ? { backgroundColor: bg } : {}]}>
      <View style={[s.cell, { flex: 1 }]}>
        <Text style={{ fontFamily: bold ? 'Helvetica-Bold' : 'Helvetica', textAlign: 'right' }}>
          {label}
        </Text>
      </View>
      <View style={[s.cellLast, { width: W.amt }]}>
        <Text style={{ fontFamily: bold ? 'Helvetica-Bold' : 'Helvetica', textAlign: 'right' }}>
          {value}
        </Text>
      </View>
    </View>
  );
}

/* Term row (bold label + tab + text, hanging indent style) */
function TermRow({ label, text, isLast }: { label: string; text: string; isLast: boolean }) {
  return (
    <View style={[s.rowBase, isLast ? {} : s.rowBorder]}>
      <View style={[s.cellLast, { flex: 1, flexDirection: 'row', paddingVertical: 4 }]}>
        <Text style={{ fontFamily: 'Helvetica-Bold', color: C.ink, width: 80, flexShrink: 0 }}>
          {label}
        </Text>
        <Text style={{ flex: 1, color: C.ink }}>{text}</Text>
      </View>
    </View>
  );
}

/* ── data types ──────────────────────────────────────────────────────────── */

export interface PdfAddress {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  stateCode?: string;
  pincode?: string;
  country?: string;
}

export interface PdfCustomerSnapshot {
  legalName?: string;
  tradeName?: string;
  gstin?: string;
  billingAddress?: PdfAddress;
  contact?: { name?: string; email?: string; phone?: string; designation?: string };
  primaryContact?: { name?: string; email?: string; phone?: string; designation?: string };
}

export interface PdfLine {
  position: number;
  description: string;
  hsnSac: string;
  qty: string | number;
  unitRate: string | number;
  taxableValue: string | number;
  gstRate: string | number;
  cgstAmount: string | number;
  sgstAmount: string | number;
  igstAmount: string | number;
  lineTotal: string | number;
}

export interface PdfCompany {
  legalName: string;
  subtitle: string; // "(A brand of Caropet Technologies Private Limited)"
  addressLines: string[];
}

export interface SalesDocPdfProps {
  docType: 'quotation' | 'proforma' | 'tax_invoice';
  docNumber: string;
  docDate: Date;
  validUntil?: Date | null;
  placeOfSupplyKind: string;
  customer: PdfCustomerSnapshot;
  lines: PdfLine[];
  subtotal: string | number;
  cgst: string | number;
  sgst: string | number;
  igst: string | number;
  total: string | number;
  amountInWords: string;
  notes?: string | null;
  company: PdfCompany;
  terms?: Array<{ label: string; text: string }>;
  footerNote?: string;
}

/* ── default terms ───────────────────────────────────────────────────────── */
function defaultTerms(
  isInter: boolean,
  validUntil: Date | null | undefined,
): Array<{ label: string; text: string }> {
  return [
    { label: 'Payment', text: 'As mutually agreed. Invoices payable within 30 days of issue.' },
    {
      label: 'Validity',
      text: validUntil
        ? `This offer is valid until ${fmtDate(validUntil)}.`
        : 'As communicated separately.',
    },
    {
      label: 'GST',
      text: isInter
        ? 'IGST applicable for inter-state supply. TDS deductible per Income Tax Act.'
        : 'CGST + SGST applicable for intra-state (Telangana) supply. TDS deductible per Income Tax Act.',
    },
    {
      label: 'Bank',
      text: 'Caropet Technologies Private Limited  ·  Kotak Mahindra Bank  ·  A/c 5545498909  ·  IFSC KKBK0007461',
    },
    {
      label: 'Jurisdiction',
      text: 'Governed by the laws of India; subject to the exclusive jurisdiction of the courts at Hyderabad, Telangana.',
    },
  ];
}

/* ── document titles ─────────────────────────────────────────────────────── */
const DOC_TITLE: Record<string, string> = {
  quotation: 'SALES QUOTATION',
  proforma: 'PROFORMA INVOICE',
  tax_invoice: 'TAX INVOICE',
};

/* ── main component ──────────────────────────────────────────────────────── */
export function SalesDocPdf(p: SalesDocPdfProps) {
  const snap = p.customer;
  const isInter = p.placeOfSupplyKind === 'inter_state';
  const title = DOC_TITLE[p.docType] ?? 'DOCUMENT';
  const today = new Date();
  const footer = p.footerNote ?? `FORMAT No. : RC/Q/F-001        Printed on : ${fmtDate(today)}`;
  const terms = p.terms ?? defaultTerms(isInter, p.validUntil);
  const contact = snap.contact ?? snap.primaryContact;

  /* ── customer block text (left side of customer/offer row) ── */
  const custBlock = [
    "Customer's Details",
    snap.legalName ?? '—',
    snap.tradeName && snap.tradeName !== snap.legalName ? snap.tradeName : null,
    addrStr(snap.billingAddress),
    contact?.phone ? `Contact No : ${contact.phone}` : null,
    contact?.email ? `E-Mail : ${contact.email}` : null,
    snap.gstin ? `GSTIN : ${snap.gstin}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  /* ── document meta text (right side of customer/meta row) ── */
  const noLabel =
    p.docType === 'tax_invoice'
      ? 'Invoice No'
      : p.docType === 'proforma'
        ? 'Proforma No'
        : 'Offer No';
  const dateLabel =
    p.docType === 'tax_invoice'
      ? 'Invoice Date'
      : p.docType === 'proforma'
        ? 'Proforma Date'
        : 'Offer Date';
  const metaRows: Array<[string, string]> = [
    [noLabel, p.docNumber],
    [dateLabel, fmtDate(p.docDate)],
    ['Revision No', '0'],
    ['Revision Date', fmtDate(p.docDate)],
    ['Enq. Ref', '—'],
  ];
  if (p.validUntil) metaRows.push(['Valid Until', fmtDate(p.validUntil)]);
  const offerBlock = metaRows.map(([k, v]) => `${k.padEnd(13)}: ${v}`).join('\n');

  /* ── attention line ── */
  const attn1 = contact
    ? `Kind Attn. : ${contact.name ?? '—'}${contact.designation ? `   ·   Designation : ${contact.designation}` : ''}`
    : null;
  const attn2 = contact
    ? [
        contact.phone ? `Contact No : ${contact.phone}` : null,
        contact.email ? `Email : ${contact.email}` : null,
      ]
        .filter(Boolean)
        .join('      ')
    : null;
  const attnText = [attn1, attn2].filter(Boolean).join('\n');

  return (
    <Document>
      <Page size="A4" style={s.page}>
        {/* ══ HEADER ══════════════════════════════════════════════════════ */}
        <View style={s.hdrRow}>
          {/* left: dark badge with wordmark */}
          <View style={s.hdrBadge}>
            <Text>
              <Text style={s.wordmark}>RAPID </Text>
              <Text style={[s.wordmark, s.wAccent]}>CIRCUITRY</Text>
            </Text>
            <Text style={s.wSub}>Electronics &amp; Engineering</Text>
          </View>

          {/* right: company info */}
          <View style={s.hdrInfo}>
            <Text style={s.hdrName}>{p.company.legalName}</Text>
            <Text style={s.hdrSubtitle}>{p.company.subtitle}</Text>
            {p.company.addressLines.map((l) => (
              <Text key={l} style={s.hdrAddr}>
                {l}
              </Text>
            ))}
          </View>
        </View>

        {/* green rule */}
        <View style={s.greenRule} />

        {/* ══ MAIN TABLE ══════════════════════════════════════════════════ */}
        <View style={s.table}>
          {/* title row */}
          <FullRow text={title} bg={C.dark} bold size={11} color={C.white} align="center" />

          {/* customer details | offer meta */}
          <SplitRow left={custBlock} right={offerBlock} bg={C.grey} />

          {/* attention row */}
          {attnText ? <FullRow text={attnText} /> : null}

          {/* column headers */}
          <ColHeaders />

          {/* line items */}
          {p.lines.map((l, i) => (
            <ItemRow
              key={l.position}
              idx={i + 1}
              description={l.description}
              hsnSac={l.hsnSac}
              qty={l.qty}
              unitRate={l.unitRate}
              amount={l.taxableValue}
              isLast={false}
            />
          ))}

          {/* rev remarks */}
          <FullRow
            text={`Rev. Remarks : Initial ${title === 'TAX INVOICE' ? 'Invoice' : title === 'PROFORMA INVOICE' ? 'Proforma' : 'Offer'}`}
            bg={C.grey}
          />

          {/* totals */}
          <TotalRow label="Basic Value :" value={fmt(p.subtotal)} />
          {isInter ? (
            <TotalRow label="IGST :" value={fmt(p.igst)} />
          ) : (
            <>
              <TotalRow label="CGST :" value={fmt(p.cgst)} />
              <TotalRow label="SGST :" value={fmt(p.sgst)} />
            </>
          )}
          <TotalRow label="Total Value (INR) :" value={fmt(p.total)} bg={C.light} bold />
          <FullRow text={`Amount in words : ${p.amountInWords}`} bg={C.light} bold />

          {/* notes */}
          {p.notes ? <FullRow text={`Notes : ${p.notes}`} /> : null}

          {/* terms header */}
          <FullRow
            text="TERMS AND CONDITIONS"
            bg={C.dark}
            bold
            size={9}
            color={C.white}
            align="center"
          />

          {/* term rows */}
          {terms.map((t, i) => (
            <TermRow key={t.label} label={t.label} text={t.text} isLast={i === terms.length - 1} />
          ))}
        </View>

        {/* ══ FOOTER ══════════════════════════════════════════════════════ */}
        <View style={s.footer} fixed>
          <Text style={s.footerTxt}>{footer}</Text>
        </View>
      </Page>
    </Document>
  );
}
