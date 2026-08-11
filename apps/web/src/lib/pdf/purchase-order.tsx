/**
 * Purchase Order PDF — same RAPID CIRCUITRY brand styling as the sales-doc PDF,
 * but addressed TO the supplier (we are the buyer).
 */
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';

const C = {
  dark: '#0A0A0A',
  green: '#4ADE80',
  white: '#FFFFFF',
  light: '#E8F8EE',
  grey: '#F2F2F2',
  ink: '#111111',
  muted: '#555555',
  grid: '#BFBFBF',
};

// Purchase orders are quantity-only documents (no pricing captured), so the
// PDF intentionally omits Rate/Amount/totals columns.
const W = { no: '8%', desc: '60%', hsn: '20%', qty: '12%' };

const s = StyleSheet.create({
  page: { fontFamily: 'Helvetica', fontSize: 8, color: C.ink, backgroundColor: C.white },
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
  },
  hdrName: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: C.ink },
  hdrSubtitle: { fontSize: 7, color: C.muted, marginTop: 1 },
  hdrAddr: { fontSize: 7, color: C.ink, marginTop: 1 },
  greenRule: { height: 3, backgroundColor: C.green, marginBottom: 6 },
  table: { marginHorizontal: 14, marginBottom: 8, borderWidth: 0.5, borderColor: C.grid },
  rowBase: { flexDirection: 'row' },
  rowBorder: { borderBottomWidth: 0.5, borderBottomColor: C.grid },
  cell: {
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRightWidth: 0.5,
    borderRightColor: C.grid,
  },
  cellLast: { paddingHorizontal: 5, paddingVertical: 3 },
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

function fmtDate(d: Date) {
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function FullRow({
  text,
  bg,
  bold,
  size,
  color,
  align,
}: {
  text: string;
  bg?: string;
  bold?: boolean;
  size?: number;
  color?: string;
  align?: 'center' | 'left' | 'right';
}) {
  return (
    <View style={[s.rowBase, s.rowBorder, bg ? { backgroundColor: bg } : {}]}>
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

export interface PoPdfProps {
  docNumber: string;
  docDate: Date;
  expectedDeliveryDate?: Date | null;
  supplier: {
    legalName?: string;
    tradeName?: string;
    gstin?: string;
    billingAddress?: {
      line1?: string;
      city?: string;
      state?: string;
      stateCode?: string;
      pincode?: string;
    };
  };
  contactName?: string | null;
  lines: Array<{
    position: number;
    description: string;
    hsnSac: string;
    qty: number;
    unitRate: string;
    taxableValue: string;
    gstRate: string;
    lineTotal: string;
  }>;
  subtotal: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  amountInWords: string;
  notes?: string | null;
  company: { legalName: string; subtitle: string; addressLines: string[] };
  footerNote?: string;
}

function addrStr(a?: PoPdfProps['supplier']['billingAddress']) {
  if (!a) return '';
  return [
    a.line1,
    a.city,
    a.state && a.stateCode ? `${a.state} - ${a.stateCode}` : a.state,
    a.pincode,
  ]
    .filter(Boolean)
    .join(', ');
}

export function PurchaseOrderPdf(p: PoPdfProps) {
  const sup = p.supplier;
  const footer =
    p.footerNote ?? `FORMAT No. : RC/PO/F-001        Printed on : ${fmtDate(p.docDate)}`;

  const supBlock = [
    'Supplier',
    sup.legalName ?? '—',
    sup.tradeName && sup.tradeName !== sup.legalName ? sup.tradeName : null,
    addrStr(sup.billingAddress),
    sup.gstin ? `GSTIN : ${sup.gstin}` : null,
    p.contactName ? `Attn : ${p.contactName}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const metaBlock = [
    `PO No        : ${p.docNumber}`,
    `PO Date      : ${fmtDate(p.docDate)}`,
    p.expectedDeliveryDate ? `Expected Del : ${fmtDate(p.expectedDeliveryDate)}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <Document>
      <Page size="A4" style={s.page}>
        <View style={s.hdrRow}>
          <View style={s.hdrBadge}>
            <Text>
              <Text style={s.wordmark}>RAPID </Text>
              <Text style={[s.wordmark, s.wAccent]}>CIRCUITRY</Text>
            </Text>
            <Text style={s.wSub}>Electronics &amp; Engineering</Text>
          </View>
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
        <View style={s.greenRule} />

        <View style={s.table}>
          <FullRow
            text="PURCHASE ORDER"
            bg={C.dark}
            bold
            size={11}
            color={C.white}
            align="center"
          />

          {/* supplier | meta */}
          <View style={[s.rowBase, s.rowBorder, { backgroundColor: C.grey }]}>
            <View style={[s.cell, { width: '60%' }]}>
              <Text>{supBlock}</Text>
            </View>
            <View style={[s.cellLast, { flex: 1 }]}>
              <Text>{metaBlock}</Text>
            </View>
          </View>

          {/* col headers */}
          <View style={[s.rowBase, s.rowBorder, { backgroundColor: C.dark }]}>
            {(['No.', 'Description', 'HSN/SAC', 'Qty'] as const).map((h, i) => {
              const widths = [W.no, W.desc, W.hsn, W.qty];
              return (
                <View key={h} style={[i < 3 ? s.cell : s.cellLast, { width: widths[i] }]}>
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
              );
            })}
          </View>

          {/* lines */}
          {p.lines.map((l, i) => (
            <View key={l.position} style={[s.rowBase, s.rowBorder]}>
              <View style={[s.cell, { width: W.no }]}>
                <Text style={{ textAlign: 'center' }}>{i + 1}</Text>
              </View>
              <View style={[s.cell, { width: W.desc }]}>
                <Text>{l.description}</Text>
              </View>
              <View style={[s.cell, { width: W.hsn }]}>
                <Text style={{ textAlign: 'center' }}>{l.hsnSac}</Text>
              </View>
              <View style={[s.cellLast, { width: W.qty }]}>
                <Text style={{ textAlign: 'center' }}>{l.qty}</Text>
              </View>
            </View>
          ))}

          {p.notes ? <FullRow text={`Notes : ${p.notes}`} /> : null}

          <FullRow
            text="TERMS AND CONDITIONS"
            bg={C.dark}
            bold
            size={9}
            color={C.white}
            align="center"
          />
          {[
            {
              label: 'Delivery',
              text: p.expectedDeliveryDate
                ? `On or before ${fmtDate(p.expectedDeliveryDate)}.`
                : 'As mutually agreed.',
            },
            { label: 'Payment', text: 'As per agreed terms after goods receipt and inspection.' },
            { label: 'GST', text: 'Tax invoice with valid GSTIN required for input credit.' },
            {
              label: 'Jurisdiction',
              text: 'Subject to the jurisdiction of courts at Hyderabad, Telangana.',
            },
          ].map((t, i, arr) => (
            <View key={t.label} style={[s.rowBase, i === arr.length - 1 ? {} : s.rowBorder]}>
              <View style={[s.cellLast, { flex: 1, flexDirection: 'row', paddingVertical: 4 }]}>
                <Text style={{ fontFamily: 'Helvetica-Bold', width: 80, flexShrink: 0 }}>
                  {t.label}
                </Text>
                <Text style={{ flex: 1 }}>{t.text}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={s.footer} fixed>
          <Text style={s.footerTxt}>{footer}</Text>
        </View>
      </Page>
    </Document>
  );
}
