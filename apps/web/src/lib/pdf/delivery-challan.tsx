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

const W = { no: '6%', desc: '44%', hsn: '14%', qty: '9%', unit: '9%', rate: '9%', amt: '9%' };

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
  sigBox: { borderWidth: 0.5, borderColor: C.grid, height: 48, marginTop: 4, padding: 4 },
  sigLabel: { fontSize: 6.5, color: C.muted },
});

function fmt(n: number | string | null | undefined) {
  if (n === null || n === undefined) return '—';
  return Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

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

export interface DeliveryChallanPdfProps {
  docNumber: string;
  docDate: Date;
  consignee: {
    name: string;
    address: string;
  };
  transport: {
    vehicleNumber?: string | null;
    transporterName?: string | null;
    eWayBillNumber?: string | null;
    refDocNumber?: string | null;
  };
  lines: Array<{
    position: number;
    description: string;
    hsnSac: string;
    qty: number;
    unit: string;
    rate: number | null;
  }>;
  notes?: string | null;
  company: { legalName: string; subtitle: string; addressLines: string[]; gstin?: string };
}

export function DeliveryChallanPdf(p: DeliveryChallanPdfProps) {
  const totalQty = p.lines.reduce((s, l) => s + l.qty, 0);
  const totalAmt = p.lines.reduce(
    (s, l) => s + (l.rate !== null && l.rate !== undefined ? l.qty * l.rate : 0),
    0,
  );
  const hasRates = p.lines.some((l) => l.rate !== null && l.rate !== undefined);

  const consignorBlock = [
    'Consignor (From)',
    p.company.legalName,
    p.company.subtitle,
    ...p.company.addressLines,
    p.company.gstin ? `GSTIN : ${p.company.gstin}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const consigneeBlock = ['Consignee (To)', p.consignee.name, p.consignee.address]
    .filter(Boolean)
    .join('\n');

  const metaBlock = [
    `DC No   : ${p.docNumber}`,
    `DC Date : ${fmtDate(p.docDate)}`,
    p.transport.refDocNumber ? `Ref Doc : ${p.transport.refDocNumber}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const transportBlock = [
    p.transport.vehicleNumber ? `Vehicle No     : ${p.transport.vehicleNumber}` : null,
    p.transport.transporterName ? `Transporter    : ${p.transport.transporterName}` : null,
    p.transport.eWayBillNumber ? `E-Way Bill No  : ${p.transport.eWayBillNumber}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <Document>
      <Page size="A4" style={s.page}>
        {/* Header */}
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
            text="DELIVERY CHALLAN"
            bg={C.dark}
            bold
            size={11}
            color={C.white}
            align="center"
          />

          {/* Consignor | Consignee | Meta */}
          <View style={[s.rowBase, s.rowBorder, { backgroundColor: C.grey }]}>
            <View style={[s.cell, { width: '34%' }]}>
              <Text>{consignorBlock}</Text>
            </View>
            <View style={[s.cell, { width: '34%' }]}>
              <Text>{consigneeBlock}</Text>
            </View>
            <View style={[s.cellLast, { flex: 1 }]}>
              <Text>{metaBlock}</Text>
            </View>
          </View>

          {/* Transport row */}
          {transportBlock ? (
            <View style={[s.rowBase, s.rowBorder]}>
              <View style={[s.cellLast, { flex: 1 }]}>
                <Text>{transportBlock}</Text>
              </View>
            </View>
          ) : null}

          {/* Column headers */}
          <View style={[s.rowBase, s.rowBorder, { backgroundColor: C.dark }]}>
            {(
              [
                'No.',
                'Description',
                'HSN/SAC',
                'Qty',
                'Unit',
                ...(hasRates ? ['Rate', 'Amount'] : []),
              ] as const
            ).map((h, i, arr) => {
              const widths = [W.no, W.desc, W.hsn, W.qty, W.unit, W.rate, W.amt];
              const isLast = i === arr.length - 1;
              return (
                <View key={h} style={[isLast ? s.cellLast : s.cell, { width: widths[i] }]}>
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

          {/* Lines */}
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
              <View style={[s.cell, { width: W.qty }]}>
                <Text style={{ textAlign: 'center' }}>{l.qty}</Text>
              </View>
              <View style={[hasRates ? s.cell : s.cellLast, { width: W.unit }]}>
                <Text style={{ textAlign: 'center' }}>{l.unit}</Text>
              </View>
              {hasRates && (
                <>
                  <View style={[s.cell, { width: W.rate }]}>
                    <Text style={{ textAlign: 'right' }}>
                      {l.rate !== null && l.rate !== undefined ? fmt(l.rate) : '—'}
                    </Text>
                  </View>
                  <View style={[s.cellLast, { width: W.amt }]}>
                    <Text style={{ textAlign: 'right' }}>
                      {l.rate !== null && l.rate !== undefined ? fmt(l.qty * l.rate) : '—'}
                    </Text>
                  </View>
                </>
              )}
            </View>
          ))}

          {/* Totals */}
          <View style={[s.rowBase, s.rowBorder, { backgroundColor: C.grey }]}>
            <View style={[s.cell, { flex: 1 }]}>
              <Text style={{ textAlign: 'right', fontFamily: 'Helvetica-Bold' }}>Total Qty :</Text>
            </View>
            <View style={[hasRates ? s.cell : s.cellLast, { width: W.qty }]}>
              <Text style={{ textAlign: 'center', fontFamily: 'Helvetica-Bold' }}>{totalQty}</Text>
            </View>
            {hasRates && (
              <>
                <View style={[s.cell, { width: W.unit }]}>
                  <Text />
                </View>
                <View style={[s.cell, { width: W.rate }]}>
                  <Text style={{ textAlign: 'right', fontFamily: 'Helvetica-Bold' }}>Total :</Text>
                </View>
                <View style={[s.cellLast, { width: W.amt }]}>
                  <Text style={{ textAlign: 'right', fontFamily: 'Helvetica-Bold' }}>
                    {fmt(totalAmt)}
                  </Text>
                </View>
              </>
            )}
          </View>

          {p.notes ? <FullRow text={`Notes : ${p.notes}`} /> : null}

          {/* Declaration */}
          <FullRow
            text="This is not a Tax Invoice. Goods are dispatched as per terms. (CGST Rule 55)"
            bg={C.light}
          />

          {/* Copies label */}
          <FullRow
            text="Original — Consignee   |   Duplicate — Transporter   |   Triplicate — Consignor"
            bg={C.grey}
            align="center"
          />

          {/* Signature blocks */}
          <View style={[s.rowBase, { marginTop: 6, marginBottom: 4 }]}>
            <View style={[{ width: '50%', paddingHorizontal: 5 }]}>
              <View style={s.sigBox}>
                <Text style={s.sigLabel}>Receiver&apos;s Signature / Stamp</Text>
                <Text style={[s.sigLabel, { marginTop: 24 }]}>
                  Name: ___________________________ Date: ____________
                </Text>
              </View>
            </View>
            <View style={[{ flex: 1, paddingHorizontal: 5 }]}>
              <View style={s.sigBox}>
                <Text style={s.sigLabel}>For {p.company.legalName}</Text>
                <Text style={[s.sigLabel, { marginTop: 24 }]}>Authorized Signatory</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={s.footer} fixed>
          <Text style={s.footerTxt}>
            FORMAT No. : RC/DC/F-001 Printed on : {fmtDate(new Date())}
          </Text>
        </View>
      </Page>
    </Document>
  );
}
