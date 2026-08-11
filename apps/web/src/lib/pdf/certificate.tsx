import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';

export interface CertificatePdfProps {
  recipientName: string;
  title: string;
  description: string | null;
  certificateNumber: string;
  issuedAt: Date;
  validUntil: Date | null;
  issuerName: string;
  verifyUrl: string;
  qrDataUrl: string;
}

const C = {
  midnight: '#071521',
  panel: '#0B2030',
  emerald: '#00D084',
  mint: '#8AF4C7',
  ice: '#EAF4F7',
  muted: '#9CB2BF',
  line: '#245168',
  white: '#FFFFFF',
};

const s = StyleSheet.create({
  page: { backgroundColor: C.midnight, padding: 20, color: C.ice },
  shell: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#1C5466',
    position: 'relative',
    overflow: 'hidden',
  },
  leftRail: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 9,
    backgroundColor: C.emerald,
  },
  rightGlow: {
    position: 'absolute',
    right: -65,
    top: -65,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: '#0C3B42',
  },
  content: {
    flex: 1,
    paddingTop: 24,
    paddingBottom: 20,
    paddingHorizontal: 34,
    justifyContent: 'space-between',
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  brandRow: { flexDirection: 'row', alignItems: 'center' },
  mark: {
    width: 27,
    height: 27,
    borderRadius: 6,
    backgroundColor: C.emerald,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 9,
  },
  markText: { color: C.midnight, fontFamily: 'Helvetica-Bold', fontSize: 12 },
  brand: { fontFamily: 'Helvetica-Bold', fontSize: 12, letterSpacing: 1.4, color: C.white },
  circuitry: { color: C.emerald },
  brandSub: { marginTop: 3, color: C.muted, fontSize: 6.8, letterSpacing: 1.1 },
  numberLabel: { color: C.muted, fontSize: 6.5, letterSpacing: 1.2, textAlign: 'right' },
  number: {
    color: C.ice,
    fontFamily: 'Helvetica-Bold',
    fontSize: 8.5,
    marginTop: 3,
    textAlign: 'right',
  },
  circuit: { position: 'absolute', right: 36, top: 77, flexDirection: 'row', alignItems: 'center' },
  circuitLine: { width: 76, height: 1, backgroundColor: C.emerald },
  circuitNode: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.emerald, marginLeft: 5 },
  center: { alignItems: 'center', paddingHorizontal: 46, marginTop: 4 },
  kicker: { color: C.emerald, fontFamily: 'Helvetica-Bold', fontSize: 8, letterSpacing: 3.1 },
  title: {
    color: C.white,
    fontFamily: 'Helvetica-Bold',
    fontSize: 29,
    lineHeight: 1.08,
    textAlign: 'center',
    marginTop: 14,
  },
  presented: { color: C.muted, fontSize: 9.5, letterSpacing: 0.3, marginTop: 16 },
  recipient: {
    color: C.mint,
    fontFamily: 'Times-Italic',
    fontSize: 28,
    textAlign: 'center',
    marginTop: 7,
  },
  recipientRule: { width: 246, height: 1, backgroundColor: C.emerald, marginTop: 9 },
  description: {
    color: C.ice,
    fontSize: 10.5,
    lineHeight: 1.55,
    textAlign: 'center',
    marginTop: 13,
    maxWidth: 520,
  },
  footer: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  footerLeft: { maxWidth: 360 },
  proofBadge: { flexDirection: 'row', alignItems: 'center', marginBottom: 7 },
  proofDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: C.emerald, marginRight: 6 },
  proofText: { color: C.mint, fontFamily: 'Helvetica-Bold', fontSize: 7.4, letterSpacing: 1.05 },
  meta: { color: C.muted, fontSize: 7.5, lineHeight: 1.6 },
  signatureRule: { height: 1, backgroundColor: C.line, width: 130, marginTop: 11 },
  signature: { color: C.muted, fontSize: 6.5, letterSpacing: 0.8, marginTop: 4 },
  qrCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.white,
    padding: 5,
    borderRadius: 2,
  },
  qr: { width: 53, height: 53 },
  qrLabel: {
    color: C.midnight,
    fontFamily: 'Helvetica-Bold',
    fontSize: 7,
    letterSpacing: 1.1,
    marginLeft: 7,
  },
  qrSub: { color: '#57707C', fontSize: 6.2, marginLeft: 7, marginTop: 2 },
  corner: { position: 'absolute', width: 28, height: 28, borderColor: C.emerald },
  cornerTL: { left: 19, top: 19, borderLeftWidth: 1, borderTopWidth: 1 },
  cornerBR: { right: 19, bottom: 19, borderRightWidth: 1, borderBottomWidth: 1 },
});

function date(value: Date) {
  return value.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function CertificatePdf(props: CertificatePdfProps) {
  const citation =
    props.description ||
    'For exceptional collaboration, engineering rigor, and the pursuit of beautifully reliable outcomes.';
  return (
    <Document
      title={`${props.title} - ${props.recipientName}`}
      author={props.issuerName}
      subject="Verifiable Rapid Circuitry certificate"
    >
      <Page size="A4" orientation="landscape" style={s.page}>
        <View style={s.shell}>
          <View style={s.leftRail} />
          <View style={s.rightGlow} />
          <View style={[s.corner, s.cornerTL]} />
          <View style={[s.corner, s.cornerBR]} />
          <View style={s.circuit}>
            <View style={s.circuitLine} />
            <View style={s.circuitNode} />
          </View>
          <View style={s.content}>
            <View style={s.header}>
              <View>
                <View style={s.brandRow}>
                  <View style={s.mark}>
                    <Text style={s.markText}>RC</Text>
                  </View>
                  <Text style={s.brand}>
                    RAPID <Text style={s.circuitry}>CIRCUITRY</Text>
                  </Text>
                </View>
                <Text style={s.brandSub}>DESIGN - ENGINEER - MANUFACTURE</Text>
              </View>
              <View>
                <Text style={s.numberLabel}>VERIFIED CERTIFICATE ID</Text>
                <Text style={s.number}>{props.certificateNumber}</Text>
              </View>
            </View>
            <View style={s.center}>
              <Text style={s.kicker}>CERTIFICATE / VERIFIED ACHIEVEMENT</Text>
              <Text style={s.title}>{props.title}</Text>
              <Text style={s.presented}>PROUDLY PRESENTED TO</Text>
              <Text style={s.recipient}>{props.recipientName}</Text>
              <View style={s.recipientRule} />
              <Text style={s.description}>{citation}</Text>
            </View>
            <View style={s.footer}>
              <View style={s.footerLeft}>
                <View style={s.proofBadge}>
                  <View style={s.proofDot} />
                  <Text style={s.proofText}>DIGITALLY VERIFIABLE RECORD</Text>
                </View>
                <Text style={s.meta}>
                  ISSUED {date(props.issuedAt).toUpperCase()}
                  {props.validUntil
                    ? `  |  VALID UNTIL ${date(props.validUntil).toUpperCase()}`
                    : '  |  NO EXPIRY'}
                </Text>
                <View style={s.signatureRule} />
                <Text style={s.signature}>RAPID CIRCUITRY - AUTHORIZED ISSUANCE</Text>
              </View>
              <View style={s.qrCard}>
                <Image src={props.qrDataUrl} style={s.qr} />
                <View>
                  <Text style={s.qrLabel}>{'SCAN TO\nVERIFY'}</Text>
                  <Text style={s.qrSub}>{'Live status\nand provenance'}</Text>
                </View>
              </View>
            </View>
          </View>
        </View>
      </Page>
    </Document>
  );
}
