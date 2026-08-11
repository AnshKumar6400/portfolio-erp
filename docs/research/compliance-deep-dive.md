# Indian Compliance Deep-Dive — Caropet / RAPID CIRCUITRY SaaS

**Entity**: Caropet Technologies Pvt Ltd · **GSTIN**: 36AAJCC4328F1ZR · **State**: Telangana (code 36) · **PAN**: AAJCC4328F
**Trade name**: RAPID CIRCUITRY (PCB design + EMS + IoT consulting + exports)
**Drafted**: 2026-05-09 · **Coverage FY**: 2026-27 (1 Apr 2026 → 31 Mar 2027)
**Audience**: implementation engineers wiring `/config/company.json` schema → ERPNext + Next.js

This document is implementation-grade. Every section maps to code, schema, or scheduled jobs. Citations link to current GSTN, NIC IRP, CBIC, and ICAI sources.

---

## 1. GSTR Flows (GSTR-1, 3B, 9, 9C)

### 1.1 GSTR-1 — Outward supplies

| Attribute | Value |
|---|---|
| Frequency | Monthly (default) or Quarterly (QRMP if AATO ≤ ₹5 cr) |
| Due | 11th of next month (monthly) · 13th of month after quarter (QRMP) |
| Filing format | JSON upload to `https://services.gst.gov.in` (offline tool produces JSON) |

**Sections (tables) the system must populate from invoice ledger**:

- **Table 4A** — B2B (registered, intra+inter, non-RCM): invoice-wise. Required fields: recipient GSTIN, invoice no, invoice date, taxable value, place-of-supply (POS), CGST/SGST/IGST/CESS, reverse-charge flag, e-invoice IRN if applicable.
- **Table 4B** — Supplies attracting reverse charge (we mark RCM=Y; recipient pays). Rare for our outflow.
- **Table 5A** — B2CL: B2C invoices > ₹2.5 lakh inter-state. Invoice-level detail.
- **Table 6A** — Exports: WPAY (with payment of IGST = `EXPWP`) / WOPAY (`EXPWOP`). Shipping bill no, port code, FOB value optional but recommended.
- **Table 6B/C** — Supplies to SEZ (`SEZWP`/`SEZWOP`).
- **Table 7** — B2CS: consolidated rate-wise per state.
- **Table 9A/9B/9C** — Amendments to prior-period B2B / credit-debit notes / B2C respectively.
- **Table 11** — Advances received and adjusted (services).
- **Table 12** — HSN-wise summary. From Jan 2025 (Phase 3): mandatory dropdown selection, separate B2B and B2C tabs, auto-validation against Table 4. ([IndiaFilings HSN reporting](https://www.indiafilings.com/learn/hsn-code-reporting-in-gstr1))
- **Table 13** — Document series (issued, cancelled, net).

**System inputs required per invoice**:
```
{ invoiceNo, invoiceDate, recipientGstin?, recipientStateCode, posStateCode,
  invoiceType: B2B|B2CL|B2CS|EXPWP|EXPWOP|SEZWP|SEZWOP|RCM,
  reverseCharge: Y|N, irnNo?, items[ {hsnSac, qty, uom, taxableValue, gstRate,
  cgst, sgst, igst, cess} ], shippingBillNo?, portCode?, exchangeRate? }
```

**Edge cases**:
- **Amendments**: original invoice in any prior period within same FY → use Table 9A. After GSTR-9 filed for that FY, no further amendment allowed.
- **RCM outward** (rare for us — only if we render notified services to a registered recipient): flag `reverseCharge=Y`; recipient pays; we still report.
- **E-commerce supplies** through ECO under §9(5): not applicable (we don't sell via Flipkart/Amazon B2C).
- **Credit/Debit notes** (CDN): Table 9B with original invoice ref. Reason codes: 01-Sales return, 02-Post sale discount, 03-Deficiency in service, 04-Correction of value, 05-Correction of tax, 06-Others.
- **IFF (Invoice Furnishing Facility)** under QRMP: B2B invoices uploadable in months 1 and 2; full GSTR-1 in month 3.

### 1.2 GSTR-3B — Summary return + tax payment

Frequency: monthly. Due: **20th of next month** for AATO > ₹5 cr; 22nd or 24th for QRMP filers depending on state group (Telangana = Group 2, due 24th). ([CBIC notification 21/2024](https://cleartax.in/s/gstr-3b))

**Mandatory sections**:
- **3.1 Outward + RCM payable**: (a) taxable, (b) zero-rated, (c) nil-rated/exempt, (d) inward attracting RCM, (e) non-GST.
- **3.1.1** — Supplies through ECO (§9(5)).
- **3.2** — Inter-state supplies to unregistered, composition, UIN holders (state-wise breakup).
- **4 Eligible ITC**: (A) ITC available — imports of goods, imports of services, RCM (other), ISD, others; (B) ITC reversed — Rule 38, Rule 42 & 43, Section 17(5), others; (C) Net ITC; (D) Ineligible ITC — §17(5) blocked credits (motor vehicle, food, club membership), GST paid but ineligible.
- **5** — Exempt/nil/non-GST inward.
- **5.1** — Interest and late fee.
- **6.1** — Payment of tax. From Jan 2025, Table 4 values are auto-populated from GSTR-2B and Table 3 from GSTR-1; only adjustment fields editable. ([ClearTax 3B guide](https://cleartax.in/s/details-mentioned-form-gstr-3b))

### 1.3 GSTR-9 — Annual return

| Trigger | Required |
|---|---|
| AATO > ₹2 cr | Mandatory |
| AATO ≤ ₹2 cr | Optional |

Due: **31 December 2027** for FY 2026-27. 19 sections in 6 parts: Part I (basic), Part II (outward — Tables 4 & 5 reconcile to GSTR-1), Part III (ITC — Tables 6, 7, 8 reconcile to GSTR-3B/2A), Part IV (tax paid), Part V (FY transactions reported next year — late amendments), Part VI (other — demands, refunds, HSN inward Table 18, HSN outward Table 17). ([ClearTax GSTR-9](https://cleartax.in/s/gstr-9-annual-return))

### 1.4 GSTR-9C — Reconciliation statement (self-certified)

Trigger: AATO > ₹5 cr. Due: 31 December 2027. Reconciles audited financials (Schedule III books) to GSTR-9. CA-certified prior to FY 2020-21; now self-certified.

**System obligations**:
- Persist `gstr1_filed_at`, `gstr3b_filed_at`, `gstr9_filed_at` per period — locks amendments.
- Lock invoice mutations once corresponding GSTR-1 status = `FILED`.
- Build "Books vs GSTR" reconciliation report monthly to surface gaps before annual return.

---

## 2. E-Invoice NIC IRP — Full Reference

**Trigger**: AATO > ₹5 cr (current threshold; Caropet to enable once crossed). Once enabled, **every B2B + export invoice + credit/debit note** must have an IRN. B2C is exempt (separate B2C QR code obligation).

### 2.1 Endpoints

| Environment | Base URL |
|---|---|
| Sandbox (NIC1) | `https://einv-apisandbox.nic.in` |
| Production (NIC1) | `https://einvoice1.gst.gov.in` |
| Production (NIC2) | `https://einvoice2.gst.gov.in` |
| IRIS IRP (alt) | `https://einvoice6.gst.gov.in` |

Six IRPs total: NIC1, NIC2, IRIS, ClearTax, EY, Cygnet — taxpayer can use any one or fail-over. ([NIC sandbox](https://einv-apisandbox.nic.in/), [E-invoice API integration guide](https://tutorial.gst.gov.in/downloads/news/e-invoice_api_integration_guide_irps.pdf))

### 2.2 Authentication

`POST /eivital/v1.04/auth` — body: `{ Username, Password (RSA-encrypted with public key from /MasterEncryption), AppKey (32-byte AES key, RSA-encrypted), ForceRefreshAccessToken }`. Returns `{ AuthToken, Sek }`. **Token validity**: 6 h prod / 1 h sandbox. ([NIC auth doc](https://einv-apisandbox.nic.in/version1.03/authentication.html))

Subsequent calls need headers: `client-id`, `client-secret`, `Gstin`, `user_name`, `auth-token`. Payloads are AES-encrypted with `Sek`, then base64.

### 2.3 IRN payload (Schema v1.1, `Version: "1.1"`)

```json
{
  "Version": "1.1",
  "TranDtls": { "TaxSch": "GST", "SupTyp": "B2B|SEZWP|SEZWOP|EXPWP|EXPWOP|DEXP",
                "RegRev": "Y|N", "EcmGstin": null, "IgstOnIntra": "N" },
  "DocDtls":  { "Typ": "INV|CRN|DBN", "No": "RC/2026-27/0001", "Dt": "09/05/2026" },
  "SellerDtls": { "Gstin": "36AAJCC4328F1ZR", "LglNm": "CAROPET TECHNOLOGIES PVT LTD",
                  "TrdNm": "RAPID CIRCUITRY", "Addr1": "...", "Loc": "Hyderabad",
                  "Pin": 500004, "Stcd": "36" },
  "BuyerDtls":  { "Gstin": "...", "LglNm": "...", "Pos": "29", "Addr1": "...",
                  "Loc": "...", "Pin": ..., "Stcd": "29" },
  "DispDtls":   { /* dispatch from address if different */ },
  "ShipDtls":   { /* ship-to if different */ },
  "ItemList": [
    { "SlNo": "1", "PrdDesc": "Two-layer FR4 PCB 100x80mm", "IsServc": "N",
      "HsnCd": "85340000", "Qty": 50, "Unit": "NOS", "UnitPrice": 250.00,
      "TotAmt": 12500.00, "Discount": 0, "AssAmt": 12500.00,
      "GstRt": 18.00, "IgstAmt": 0, "CgstAmt": 1125.00, "SgstAmt": 1125.00,
      "CesRt": 0, "CesAmt": 0, "TotItemVal": 14750.00 }
  ],
  "ValDtls": { "AssVal": 12500.00, "CgstVal": 1125.00, "SgstVal": 1125.00,
               "IgstVal": 0, "CesVal": 0, "TotInvVal": 14750.00, "RndOffAmt": 0 },
  "PayDtls": { /* optional */ },
  "RefDtls": { /* preceding doc, contract, project ref */ },
  "ExpDtls": { "ShipBNo": "...", "ShipBDt": "...", "Port": "INMAA1",
               "ForCur": "USD", "CntCode": "US" }
}
```

`Version` must equal `"1.1"`. ~120 fields total, ~50 mandatory. ([E-invoice schema](https://cleartax.in/s/e-invoice-format-schema-template))

### 2.4 Generate IRN

`POST /eicore/v1.03/Invoice` — encrypted JSON. Response:
```json
{ "Irn": "<64-char SHA-256 of GSTIN+FY+DocType+DocNo>",
  "AckNo": 122010032034567, "AckDt": "2026-05-09 12:34:00",
  "SignedInvoice": "<JWT>", "SignedQRCode": "<JWT>",
  "Status": "ACT", "EwbNo": null, "Remarks": null }
```

### 2.5 Cancel IRN

`POST /eicore/v1.03/Invoice/Cancel` within **24 h of IRN generation**. Cannot cancel if linked e-way bill is active — cancel EWB first. Reason codes: 1-Duplicate, 2-Data entry mistake, 3-Order cancelled, 4-Others. ([Cancel rules](https://einv-apisandbox.nic.in/NoteonTopErrors.html))

### 2.6 Get by IRN / Doc number

- `GET /eicore/v1.03/Invoice/irn/<irn>`
- `GET /eicore/v1.03/Invoice/<DocType>/<DocNo>/<DocDate>`

### 2.7 Signed QR JWT structure

The `SignedQRCode` is a JWT with three dot-separated parts: header, payload, signature. Payload (8 fields):
```
{ "SellerGstin", "BuyerGstin", "DocNo", "DocTyp", "DocDt",
  "TotInvVal", "ItemCnt", "MainHsnCode", "Irn", "IrnDt" }
```
Signed by NIC IRP private key (RS256). UI must render this QR — not the UPI QR — once IRN issued. ([QR structure](https://cleartax.in/s/gst-e-invoice-qr-code-generation), [Masters India](https://www.mastersindia.co/blog/signed-qr-code-e-invoicing-system/))

### 2.8 Critical error codes

| Code | Meaning | Action |
|---|---|---|
| 2150 | Duplicate IRN | Idempotency: store IRN, return cached |
| 2172 | IGST on intra-state | Recompute — Telangana → Telangana means CGST+SGST |
| 2176 | Invalid HSN | Validate against HSN master before submit |
| 2189 | Cannot cancel — EWB linked | Cancel EWB first |
| 2193 | Document date > 30 days | Hard block — see §2.9 |
| 2233 | GSTIN inactive | Refresh from public GST search |

### 2.9 30-day reporting deadline

Effective 1 Apr 2025: AATO ≥ ₹10 cr must report invoices within **30 days of doc date**. After 30 days IRP rejects. ([EY advisory](https://www.ey.com/en_in/technical/alerts-hub/2023/09/nic-issues-advisory-on-new-time-limit-for-reporting-of-invoices-on-the-invoice-registration-portal), [ClearTax 30-day rule](https://cleartax.in/s/time-limit-for-reporting-e-invoices-on-the-irp-portal))

### 2.10 Retry logic

```
attempt(1): submit → 5xx or network error  → wait 2s
attempt(2): submit → 5xx                   → wait 8s
attempt(3): submit → 5xx                   → wait 30s, alert ops
After 3: queue to dead-letter table 'irn_pending', cron retries hourly.
On 2150 (duplicate): GET /Invoice/irn or /Invoice/<doc> → cache → done.
On 4xx other: do NOT retry — surface to UI for fix.
```

---

## 3. E-Way Bill

**Threshold (Telangana intra + inter-state)**: consignment value > ₹50,000. Required for goods movement (not pure services). ([State-wise limits](https://cleartax.in/s/state-wise-threshold-limits-e-way-bills))

### 3.1 Generate

`POST https://api.ewaybillgst.gov.in/ewayapi/v1.03/ewayBill` — payload:
```json
{ "supplyType": "O|I", "subSupplyType": "1-16", "docType": "INV|BIL|BOE|CHL|CNT|RC|...",
  "docNo": "RC/2026-27/0001", "docDate": "09/05/2026",
  "fromGstin": "36AAJCC4328F1ZR", "fromTrdName": "...", "fromAddr1": "...",
  "fromPlace": "Hyderabad", "fromPincode": 500004, "fromStateCode": 36,
  "toGstin": "...", "toTrdName": "...", "toAddr1": "...",
  "toPlace": "...", "toPincode": ..., "toStateCode": ...,
  "totalValue": 100000, "cgstValue": 0, "sgstValue": 0, "igstValue": 18000,
  "cessValue": 0, "transactionType": 1, "transDistance": "350",
  "transporterId": "12AAACT4567L1Z3", "transporterName": "...", "transMode": "1-Road|2-Rail|3-Air|4-Ship",
  "vehicleNo": "TS09AB1234", "vehicleType": "R-Regular|O-OverDimensional",
  "itemList": [ { "productName", "productDesc", "hsnCode", "quantity", "qtyUnit",
                  "cgstRate", "sgstRate", "igstRate", "cessRate", "taxableAmount" } ] }
```

Response: `{ "ewayBillNo": "281001234567", "ewayBillDate": "...", "validUpto": "..." }`.

### 3.2 Validity (1 day per 200 km)

| Distance | Validity |
|---|---|
| ≤ 200 km | 1 day |
| 201-400 km | 2 days |
| 401-600 km | 3 days |
| 601-800 km | 4 days |
| > 800 km | 1 extra day per 200 km block |

For Over-Dimensional Cargo: 1 day per 20 km. ([Razorpay validity](https://razorpay.com/learn/e-way-bill-validity/))

### 3.3 Update Part-B (vehicle change)

`POST /UpdateVehicle` — supply EWB no, new vehicle, reason (1-Due to break down, 2-Due to trans-shipment, 3-Others, 4-First Time). Multiple updates allowed within validity.

### 3.4 Cancel

`POST /CancelEwayBill` within **24 h of generation**, only if goods not moved.

### 3.5 Extend

`POST /ExtendValidity` — between **8 h before** and **8 h after** expiry. Supply remaining distance + reason (Natural calamity, Law-and-order delay, Trans-shipment delay, Accident, Others).

### 3.6 Multi-vehicle / consolidated

`POST /GenConsolidatedEWB` (`EWB-02`) — bundle multiple EWBs in one conveyance. For trans-shipment or LTL aggregation.

---

## 4. TDS — 194C / 194J / 194Q (FY 2026-27)

**Note**: Income-Tax Act 2025 has restructured 194C/194J under new umbrella **§393** and 194Q-equivalent under **§394** w.e.f. 1 Apr 2026. Underlying rates and thresholds preserved; legacy section numbers still appear on certificates and 26Q until ITD migrates schemas. We code against legacy + new in parallel. ([TDS chart FY26-27](https://blog.tdsman.com/2026/03/tds-tcs-rate-chart-fy-2026-27/), [TDSMAN 194J FY26-27](https://www.caclubindia.com/articles/194j-tds-with-new-updates-in-fy-2026-27-know-the-changes-before-depositing-april-26-amount-55177.asp))

### 4.1 Section 194C — Contractor / sub-contractor

| Payee | Rate | Threshold |
|---|---|---|
| Individual / HUF | 1% | Single payment > ₹30,000 OR aggregate FY > ₹1,00,000 |
| Other (Co/LLP/firm) | 2% | Same |

Trigger for us: payments to PCB fabricators, courier vendors, AMC, housekeeping, advertising, transporter without PAN of GTA.

### 4.2 Section 194J — Professional / technical fees

Threshold: aggregate **₹50,000 per FY per payee** (raised from ₹30,000 w.e.f. 1 Apr 2025).

| Sub-category | Rate |
|---|---|
| Professional services (CA, advocate, doctor) | 10% |
| Technical services (engineering, IT, R&D) | 2% |
| Royalty (films) | 2% |
| Royalty (other) | 10% |
| Director's remuneration (non-salary) | 10% |
| Non-compete fees | 10% |

Trigger for us: CA fees, ROC consultant, IT/firmware contract engineers, design royalties.

### 4.3 Section 194Q — Purchase of goods

Trigger: **buyer's** turnover prev FY > ₹10 cr **AND** purchases from a single seller in current FY > ₹50 lakh. Rate **0.1%** on amount exceeding ₹50 lakh. If seller has not furnished PAN: 5%. Caropet activates 194Q only after the FY where audited turnover crosses ₹10 cr. ([194Q overview](https://cleartax.in/s/an-overview-on-section-194q-of-the-income-tax-act-1961-ita))

If both 194Q and 206C(1H) apply on same transaction, **194Q overrides** — buyer deducts.

### 4.4 Lower-deduction certificate (§197)

Vendor furnishes Form 13 to AO; AO issues certificate with reduced rate for specified period. System must:
- Store cert no, valid-from, valid-to, lower-rate, applicable section per vendor.
- Auto-apply lower rate for invoices with date in cert window.
- Validate cert via TRACES `https://contents.tdscpc.gov.in/...` — quarterly refresh.

### 4.5 §206AB higher rate — DEPRECATED

§206AB and §206CCA repealed effective **1 April 2025** — no longer applicable for FY 2026-27. System must skip "specified-person" higher-rate logic. ([Repeal note](https://eztax.in/higher-tds-tcs-for-non-filers-206ab-206cca))

### 4.6 Quarterly returns 26Q / 24Q / 27Q

| Form | Scope | Q1 due | Q2 due | Q3 due | Q4 due |
|---|---|---|---|---|---|
| 24Q | Salary | 31 Jul | 31 Oct | 31 Jan | 31 May |
| 26Q | Non-salary domestic | 31 Jul | 31 Oct | 31 Jan | 31 May |
| 27Q | Non-resident payments | 31 Jul | 31 Oct | 31 Jan | 31 May |

TDS deposit: **7th of following month** (30 Apr for March deductions). Late filing fee §234E: ₹200/day. ([26Q schedule](https://cleartax.in/s/tds-return-non-salary))

26Q file format = NSDL fixed-width text + CSI. We export via the TRACES RPU (Return Preparation Utility); CSI fetched via OLTAS.

---

## 5. GSTR-2B Reconciliation Algorithm

GSTR-2B = static auto-drafted ITC statement, generated by GSTN on **14th of every month** for the prior return period. It locks the eligible ITC pool for that month. Rule 36(4) since 1 Jan 2022: **ITC limited to what appears in 2B** (no provisional buffer). ([2B guide](https://cleartax.in/s/gstr-2b))

### 5.1 Pull from GSTN

Endpoint (via authorized GSP): `GET /returns/gstr2b/{gstin}/{retperiod}` — returns JSON sections: B2B, B2BA, B2BCN, B2BCNA, ECO, ECOA, ISD, ISDA, IMPG, IMPGSEZ. Auth via OTP-issued token (1-h validity), refresh on 401.

### 5.2 Match algorithm (per purchase ledger row)

```
key  = supplierGstin + invoiceNo + financialYear
match candidate in 2B by key.
if candidate exists:
  compare (invoiceDate, taxableValue, cgst, sgst, igst, cess)
  with tolerance ₹2 absolute on each tax-component AND ₹2 on taxable value.
  if all within tolerance       → MATCH (ITC claimable)
  elif date differs only        → DATE_MISMATCH
  elif value differs > tolerance→ VALUE_MISMATCH
  elif tax differs > tolerance  → TAX_MISMATCH
else:
  if exists in books not in 2B  → SUPPLIER_NOT_FILED  (block ITC, follow up)
  if exists in 2B not in books  → MISSING_IN_BOOKS    (book or reject)
```

Tolerances per ICAI/ClearTax practice: ≤ ₹2 on each tax head + value. Also flag **GSTIN_MISMATCH** when invoice has wrong supplier GSTIN. ([Reco logic](https://gsthero.com/blog/itc-reconciliation-matching-of-books-with-gstr-2b-in-itc-claim/), [Tally fix-mismatch](https://tallysolutions.com/gst/gstr-2b-reconciliation-mismatches-how-to-fix/))

### 5.3 Mismatch categories → UI actions

| Bucket | Accountant action | Auto-trigger |
|---|---|---|
| MATCH | Claim ITC in 3B Table 4(A)(5) | mark `itc_eligible=true` |
| SUPPLIER_NOT_FILED | Hold ITC, email supplier | `itc_blocked` until next 2B |
| VALUE/TAX_MISMATCH | Investigate; raise debit note if our invoice wrong | route to accountant queue |
| DATE_MISMATCH | Usually OK if FY-aligned; warn only | claim with note |
| MISSING_IN_BOOKS | Book the invoice OR reject in IMS | route to PM for verification |
| GSTIN_MISMATCH | Refuse ITC; ask supplier to amend | block |
| BLOCKED §17(5) | Never claim (motor veh, food, club) | hard block |

### 5.4 IMS (Invoice Management System) — live since Oct 2024

Recipient must `Accept / Reject / Pending` each line on portal. Acceptance flows to 2B. Our system must mirror IMS state and push action via API.

### 5.5 ITC claim trigger

Once accountant clicks "Claim ITC", system: (i) allocates row to GSTR-3B Table 4(A) section, (ii) creates GL entries DR Input CGST/SGST/IGST CR ITC-Receivable, (iii) freezes the row from further edit until 3B filed.

---

## 6. Export Invoice + LUT

### 6.1 Six export-flow types (as IRP `SupTyp`)

| Code | Meaning | IGST? | Refund route |
|---|---|---|---|
| `EXPWP` | Export with payment of IGST | Yes (charged) | IGST refund auto via shipping bill |
| `EXPWOP` | Export under LUT, no IGST | No | ITC refund via RFD-01 |
| `SEZWP` | SEZ with IGST | Yes | Same as EXPWP |
| `SEZWOP` | SEZ under LUT | No | Same as EXPWOP |
| `DEXP` | Deemed exports (e.g. supply to EOU) | As applicable | Refund per Notif 48/2017 |
| `WPAY` / `WOPAY` | Legacy aliases used in some IRPs | — | — |

### 6.2 Foreign currency + RBI rate

- Capture `forCur` (USD/EUR/GBP/AED) and `fxRate` on invoice.
- **GST conversion**: use RBI/FBIL reference rate **on invoice date** (services: §13 IGST Act). FBIL took over from RBI Jul 2018. ([FBIL](https://www.fbil.org.in/), [RBI archive](https://www.rbi.org.in/scripts/referenceratearchive.aspx))
- For currencies not in RBI reference list (e.g. AED): use authorized-dealer (bank) TT-buying rate.
- Show INR equivalent on invoice, in GSTR-1 6A, and in books (AS-11 closing rate at month-end for revaluation).

**System job**: nightly cron 18:30 IST fetches FBIL rates → table `fx_rate(currency, date, rate)`. Invoice generation reads that day's rate (or last-prev-business-day if today missing).

### 6.3 Shipping bill linkage

For goods exports: the invoice no must match the shipping bill's invoice ref on ICEGATE. After CHA files SB and EGM, GSTN matches → IGST refund credited in ~30 days for EXPWP.

System fields per export invoice: `shippingBillNo`, `shippingBillDate`, `portCode` (e.g., INMAA1 = Chennai, INHYD1 = Hyderabad ACC), `fobValue`. For services exports: `fircNo`, `fircDate`, `bankRealisationDate` (BRC).

### 6.4 LUT (Form RFD-11)

- One-time annual filing on GST portal under "User Services → Furnish LUT".
- **Validity**: from filing date to **31 March of that FY**. ([IndiaFilings LUT](https://www.indiafilings.com/learn/how-to-file-and-renew-your-lut), [SetIndiaBiz LUT FY26-27](https://www.setindiabiz.com/blog/gst-lut-filing-fy-2026-27))
- Without LUT: every export attracts IGST upfront (refund later).
- Every EXPWOP invoice must print: *"Supply meant for export under LUT without payment of IGST. LUT ARN: AD3603XXXXXXXX dated DD/MM/YYYY."*

**Renewal calendar reminder**:
- 1 Mar: dashboard banner → "LUT expires in 30 days."
- 15 Mar: email + push to CEO + accountant.
- 25 Mar: hard block on EXPWOP invoice creation if `lutValidTo < today + 7d`.

Persist `gst.lutArn`, `gst.lutValidFrom`, `gst.lutValidTo` in `/config/company.json`.

---

## 7. HSN / SAC Tables — Caropet Product Mix

| Code | Description | GST | Use case |
|---|---|---|---|
| `85340000` | Printed circuits (bare PCB) | 18% | PCB fabrication output |
| `85371000` | Boards for electric control / distribution ≤ 1000 V (PCBA) | 18% | Assembled boards / panels |
| `85412900` | Diodes, transistors > 1W | 18% | Power components |
| `85423100` | Electronic ICs — processors/controllers | 18% | MCUs, MPUs |
| `85423900` | Electronic ICs — other | 18% | Memories, ASICs |
| `85044090` | Static converters (PSU modules) | 18% | Bundled with PCBA |
| `998314` | IT design and development services | 18% | Firmware, schematic, layout, IoT consulting |
| `998313` | IT consulting and support | 18% | Architecture review, audit |
| `998739` | Other manufacturing services nec | 18% | EMS / contract assembly |
| `996812` | Courier services | 18% | Inward freight (input) |
| `996511` | Road transport of goods | 5% (RCM) / 12% FC | Inward freight from GTA |

([HSN 8534](https://cleartax.in/s/printed-circuits-gst-rates-hsn-code-8534), [HSN 8537](https://cleartax.in/s/boards-for-electric-control-gst-rates-hsn-code-8537))

### 7.1 Reporting digit rules (Notif 78/2020 + Phase 3 Jan 2025)

| Aggregate AT prev FY | Digits required |
|---|---|
| ≤ ₹5 cr | 4-digit (B2B mandatory; B2C optional) |
| > ₹5 cr | 6-digit on all invoices, B2B and B2C |
| Imports/exports | 8-digit always (customs requirement) |

From May 2025: HSN selection is dropdown-only (no free-text); Table 12 of GSTR-1 split into B2B and B2C tabs with cross-validation against Table 4. ([HSN reporting](https://www.indiafilings.com/learn/hsn-code-reporting-in-gstr1))

System: every line item must have HSN/SAC. Validation: digits ≥ company.aatoTier (4 if ≤5cr else 6); reject if missing. Items master pre-populated; PMs/sales select from dropdown only.

---

## 8. Amount-in-Words (Indian numbering)

Spec: Indian **3:2:2 grouping** — last 3 digits, then 2-digit groups for thousand, lakh, crore. Decimal handled as **Paise** (00-99). ([Indian numbering](https://en.wikipedia.org/wiki/Indian_numbering_system))

```
function amountInWords(rupees: number, paise: number): string {
  const ones = ['', 'One', 'Two', ..., 'Nineteen']      // 0-19
  const tens = ['', '', 'Twenty', ..., 'Ninety']        // 0-9 (index 0,1 unused)

  function twoDigit(n: number): string {
    if (n < 20) return ones[n]
    return (tens[Math.floor(n/10)] + (n%10 ? ' ' + ones[n%10] : '')).trim()
  }
  function threeDigit(n: number): string {
    const h = Math.floor(n/100), r = n%100
    return [h ? ones[h] + ' Hundred' : '', r ? twoDigit(r) : ''].filter(Boolean).join(' ')
  }

  // Indian split: rupees = crore * 1e7 + lakh * 1e5 + thousand * 1e3 + remainder
  const crore  = Math.floor(rupees / 1e7)
  const lakh   = Math.floor((rupees % 1e7) / 1e5)
  const thou   = Math.floor((rupees % 1e5) / 1e3)
  const rem    = rupees % 1e3

  const parts = []
  if (crore) parts.push(twoDigit(crore) + ' Crore')          // crore can be > 99 — extend if needed
  if (lakh)  parts.push(twoDigit(lakh)  + ' Lakh')
  if (thou)  parts.push(twoDigit(thou)  + ' Thousand')
  if (rem)   parts.push(threeDigit(rem))

  let words = parts.length ? 'Rupees ' + parts.join(' ') : 'Rupees Zero'
  if (paise) words += ' and ' + twoDigit(paise) + ' Paise'
  return words + ' Only'
}
```

**Edge cases**:
- `0.00` → `"Rupees Zero Only"`.
- `0.50` → `"Rupees Zero and Fifty Paise Only"`.
- `1.05` → `"Rupees One and Five Paise Only"` (Five not Zero-Five).
- `100.00` → `"Rupees One Hundred Only"`.
- `100000.00` → `"Rupees One Lakh Only"` (not "Hundred Thousand").
- `12345678.90` → `"Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight and Ninety Paise Only"`.
- `> 99 crore` (e.g. 150 cr): treat hundreds-of-crore additively or extend to Arab (10⁹).
- Rounding: round half-up to 2 dp **before** splitting into rupees/paise to avoid float errors. Use integer paise internally.
- Negative amounts (credit notes): prefix `"Less:"` rather than minus sign.

Unit-test fixtures: `[0, 1, 99, 100, 999, 1000, 99999, 100000, 9999999, 10000000, 99999999, 100000000, 999999999, 12345678.90]`.

---

## 9. Books Retention — CGST §36 + IT Act 2025

**Statute**: CGST §36 — retain books **72 months from due date of annual return**. For FY 2026-27 (annual return due 31 Dec 2027), retention until **31 Dec 2033** = ~6 years 9 months from FY end. ([CBIC §36](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter8/section36_v1.00.html))

**Income-Tax Act**: 8 years (Rule 6F) from end of relevant assessment year for professionals; 6 years for others. Companies Act §128: 8 years.

**Effective**: We standardise on **8 years from FY-end** as the master retention. Extend if subject to appeal/investigation — until 1 year after final disposal.

### 9.1 Append-only ledger pattern

```
journal_entry { id, txn_date, narration, posted_at, posted_by, fy, period_locked_at }
journal_line  { id, entry_id, gl_account_id, debit, credit, dimension_json, ... }
```

- No UPDATE on `journal_entry` or `journal_line` after `period_locked_at IS NOT NULL`.
- Corrections via reversing entry + new entry, both visible.
- All inserts append-only with monotonic `posted_at`. PostgreSQL `INSERT`-only role for app user; no UPDATE/DELETE grant.
- DB-level: trigger `tg_no_mutation_after_lock` raises if any update touches a locked period.

### 9.2 Annual snapshot to S3 Glacier

Cron 1 May (one month after FY close): export full FY ledger + invoice PDFs + GSTR JSONs + e-invoice signed payloads → tarball → upload to **S3 Glacier Deep Archive** with object-lock COMPLIANCE mode for 8 years. Manifest: `s3://caropet-archive/fy-2026-27/manifest.json` listing every file SHA-256.

Restore SLA acknowledged: 12 h bulk retrieval. Documented in DR runbook.

---

## 10. Kotak Mahindra Current Account CSV

Kotak provides PDF, Excel, and CSV exports via Net Banking → Statements. Format below verified against current Kotak Mahindra current-account CSV exports as of 2026. ([Kotak download](https://www.kotak.bank.in/en/stories-in-focus/accounts-deposits/savings-account/how-to-get-a-bank-statement-online.html), [Kotak CSV format](https://www.bankstatementcsv.com/post/kotak-mahindra-bank))

### 10.1 CSV layout (typical)

```
Sr No, Account Number, Transaction Date, Value Date, Cheque No, Description,
Debit, Credit, Balance, Dr/Cr, Branch
```

- `Transaction Date` and `Value Date`: `DD/MM/YYYY`.
- `Debit` and `Credit` are **separate columns** (one populated per row); empty cell shown as blank. A redundant `Dr/Cr` column reiterates direction.
- `Balance` is running balance after txn — useful for integrity checks.
- `Description` carries UTR / IMPS / NEFT ref / counterparty narration; format inconsistent — needs regex parsing.
- Header row sometimes has 4-5 metadata rows above (account info, period). Skip until first row matching `Sr No` or `S.No.`.
- Trailing blank rows + total row at bottom — drop after parsing.

### 10.2 Parser pseudocode

```
const HEADER_REGEX = /^(?:Sr\.?\s*No\.?|S\.?\s*No\.?),/i
const lines = csv.split(/\r?\n/)
const headerIdx = lines.findIndex(l => HEADER_REGEX.test(l))
const rows = parseCsv(lines.slice(headerIdx).join('\n'))   // papaparse / d3-dsv

for row in rows:
  if !row.transactionDate || !isValidDate(row.transactionDate, 'DD/MM/YYYY'): continue
  amt   = toNumber(row.debit) || toNumber(row.credit)
  type  = row.debit ? 'DR' : 'CR'
  utr   = extractUtr(row.description)              // /UTR[:\s]?(\w{12,16})/
  ref   = extractRefs(row.description)             // IMPS-XXX, NEFT-XXX, RTGS-XXX, UPI-XXX
  upsert bank_txn { txnDate, valueDate, refNo: utr || ref, narration, debit, credit, balance, type, source: 'kotak_csv' }
```

### 10.3 Reconciliation hooks

Match `bank_txn` ↔ `payment_voucher` on `(amount, date±2d, utr|ref)`. Surface unmatched ≥ 7 days old to accountant queue.

---

## 11. MSME 45-Day Payment Rule — §43B(h)

**Statute**: §43B(h), Income-Tax Act, inserted by Finance Act 2023 from AY 2024-25. Disallows deduction of expenses to **Micro and Small** suppliers if not paid within MSMED Act timeline. ([§43B(h) guide](https://cleartax.in/s/section-43bh-of-income-tax-act))

### 11.1 Timeline

| With written agreement | Without |
|---|---|
| 45 days from acceptance | 15 days from acceptance |

If overshoot: expense disallowed in **current** FY, allowed only in FY of actual payment. Plus interest under MSMED §16: 3× bank rate (compounded monthly).

### 11.2 Coverage

Applies only when supplier is registered as **Micro or Small** on Udyam portal. **Medium suppliers excluded**. Buyer registration not required. Recently revised investment/turnover limits (Budget 2025-26): Micro ≤ ₹2.5 cr inv / ₹10 cr to; Small ≤ ₹25 cr inv / ₹100 cr to; Medium ≤ ₹125 cr inv / ₹500 cr to.

### 11.3 Vendor master flag handling

```
vendor {
  ..., msmeCategory: 'micro'|'small'|'medium'|'none',
  udyamRegistrationNo: 'UDYAM-TG-12-1234567'?,
  udyamValidFrom: date, udyamValidTo: date,
  paymentTermsDays: 15|30|45,           // capped at 45 if msme micro/small
  hasWrittenAgreement: boolean,
  agreementUrl: string?
}
```

### 11.4 Auto-rules

- On vendor onboarding: validate Udyam ARN via `https://udyamregistration.gov.in` lookup or asks for upload.
- On bill posting: compute `dueDate = bill.acceptedDate + (msmeCat in (micro,small) ? (hasWrittenAgreement ? 45 : 15) : paymentTermsDays)`.
- T-7 from due: email vendor and AP.
- Day +1 overdue: dashboard red flag; auto-compute MSMED interest accrual (3× SBI bank rate / 12 monthly).
- Year-end (28 Feb): generate "MSME §43B(h) disallowance report" — bills outstanding to micro/small vendors > 45 days from acceptance — feed to tax computation as add-back.
- Form MSME-1 (half-yearly, due 30 Apr and 30 Oct): listing dues > 45 days to MSMEs as on prev half-year-end.

---

## 12. Place-of-Supply (POS) Rules

Telangana = state code 36. Supplier always Caropet/TG.

| Scenario | POS Section | POS Code | Tax | Example |
|---|---|---|---|---|
| Goods sold within Telangana | §10(1)(a) IGST | 36 | CGST + SGST | PCB to local Hyd customer |
| Goods sold to other state (delivery state determined) | §10(1)(a) | recipient state | IGST | PCB shipped to Bengaluru (29) |
| Bill-to / Ship-to differ | §10(1)(b) | bill-to state | IGST or CGST+SGST per bill-to | Procter & Gamble HQ Mumbai bills, ship Hyd plant |
| Goods exported | §11 IGST | 96 (Other Country) | Zero-rated | EXPWP / EXPWOP |
| Services to registered Indian recipient | §12(2)(a) | recipient state | per recipient | Firmware to Bosch, Bengaluru |
| Services to unregistered, address on record | §12(2)(b)(i) | recipient address state | per address | Consulting to indiv proprietor |
| Services to unregistered, no address | §12(2)(b)(ii) | supplier (TG) | CGST+SGST | Ad-hoc engagement |
| Transportation of goods (registered) | §12(8) | recipient state | per recipient | Inward GTA bill |
| Transportation of goods (unregistered) | §12(8) | place of handover | per state | rare for us |
| Transportation outside India (proviso §12(8)) | §12(8) proviso | destination country | zero-rated | export logistics |
| Services to foreign recipient (export of services per §2(6) IGST) | §13(2) | location of recipient | zero-rated, OIDAR exempt | IoT consulting to US client |
| Services where physical performance in India to foreign client | §13(3) | location of performance | taxable IGST | PCB testing on imported boards |
| OIDAR to non-taxable online recipient | §14 | recipient location | special regime | n/a for us |

Sources: [§10 IGST](https://www.aaptaxlaw.com/igst-act/section-10-igst-act-place-of-supply-of-goods-other-than-supply-of-goods-imported-into-or-exported-from-India.html), [§12(8) clarification](https://www.vjmglobal.com/blog/place-supply-transportation-service), [§13 cross-border](https://gstgyaan.com/section-13-of-the-igst-act-place-of-supply-of-services-where-location-of-supplier-or-location-of-recipient-is-outside-india).

**Algorithm**:
```
function determineTax(supplierStateCd, posStateCd, isExport):
  if isExport: return { rate: 0, kind: 'EXPORT', cgst: 0, sgst: 0, igst: 0 }
  if supplierStateCd == posStateCd:
     return { rate: r, kind: 'INTRA', cgst: r/2, sgst: r/2, igst: 0 }
  return { rate: r, kind: 'INTER', cgst: 0, sgst: 0, igst: r }
```
Expose `posStateCd` on every invoice form — auto-default from buyer GSTIN[0:2], overridable.

---

## 13. Reverse Charge Mechanism (RCM) for Caropet

RCM under §9(3)/9(4) CGST and §5(3)/5(4) IGST. Notification 13/2017-CT(R) lists notified services. As recipient, Caropet self-invoices and pays GST under RCM, then claims ITC (subject to §17(5)). ([Notification 13/2017](https://taxguru.in/goods-and-service-tax/reverse-charge-mechanism-rcm-gst-provisions-notifications.html))

### 13.1 Likely RCM triggers

| Trigger | Rate | POS | ITC eligible? |
|---|---|---|---|
| Legal services from advocate / firm | 18% IGST or CGST+SGST | per §12(2) | Yes |
| Director's sitting fees (non-employee) | 18% | TG | Yes |
| GTA freight (if GTA opts out of forward charge) | 5% (no ITC for GTA) / 12% | per §12(8) | Yes if 12%, restricted if 5% |
| Sponsorship paid to body corporate | 18% | TG | Yes |
| **Import of services** (e.g., AWS, GitHub, Vercel, AI APIs) | 18% IGST | TG | Yes |
| Security services from non-body-corp | 18% | TG | Yes |
| Renting motor vehicle (passenger) from non-corp to corp | 5% / 12% | TG | per option |

**Import of services** is the highest-frequency RCM for a SaaS-using company: every Vercel, AWS, Cloudflare, OpenAI, Anthropic, Postmark bill triggers IGST RCM at 18% on the INR-converted value.

### 13.2 RCM workflow in our system

```
on vendor_bill insert where bill.rcmApplicable = true:
  create self-invoice doc series 'RCM/2026-27/NNNN'
  GL: DR Expense  CR Vendor Payable                  (cost)
      DR RCM Output IGST  CR RCM Liability           (tax in 3.1(d))
      DR ITC IGST Input   CR RCM ITC Receivable      (claim in 4(A)(3))
  GSTR-3B: surface in 3.1(d) outward + 4(A)(3) ITC
```

Mark `rcmApplicable=true` automatically when (i) supplier country ≠ India, (ii) supplier SAC matches RCM-notified list, (iii) supplier is unregistered for §9(4) goods/services. Maintain `rcm_notified_sac` master refreshed against latest CBIC notifications.

---

## 14. ITC Reversal Rules — 38 / 42 / 43

### 14.1 Rule 38 — Banking & financial institutions option

Banks/NBFCs may opt to reverse 50% of ITC monthly instead of 42/43 detailed computation. **Not applicable to Caropet.** ([Rule 38 guide](https://cleartax.in/s/itc-reversal-gst))

### 14.2 Rule 42 — Common inputs/input services

Triggered when inputs/services used **partly** for taxable + zero-rated supplies and partly for exempt or non-business. Formula (per CBIC):

```
T   = total ITC of period
T1  = ITC exclusively used for non-business             (block fully)
T2  = ITC exclusively used for exempt supplies          (block fully)
T3  = ITC blocked under §17(5)                          (block fully)
C1  = T - (T1+T2+T3)
T4  = ITC exclusively used for taxable + zero-rated     (allow)
C2  = C1 - T4                                            (common credit)
D1  = (E / F) * C2     where E = exempt turnover, F = total turnover
D2  = 5% of C2          (deemed reversal for non-business when use unclear)
C3  = C2 - (D1 + D2)    (eligible portion)
```

Reversal D1 + D2 reported in **GSTR-3B Table 4(B)(1)**. Annual finalisation in next FY's GSTR-3B by **month of September** with interest if reversal > final. ([Rule 42 explained](https://www.indiafilings.com/learn/rules-42-43-cgst-rules/))

### 14.3 Rule 43 — Capital goods

For capital goods used partly for taxable, partly for exempt:
- ITC initially fully credited.
- Useful life = **60 months** (5 years).
- Monthly common credit `Tm = Tc / 60`. Reversal `Te = (E/F) * Tm`. Repeat for 60 months.

### 14.4 When our system must auto-reverse

| Trigger | Rule | Frequency |
|---|---|---|
| Exempt supply made (e.g., interest income, residential rent income) | 42 | Monthly |
| Capital goods used for both taxable + exempt (rare for us) | 43 | Monthly for 60 months |
| Goods/services used for non-business (CEO personal expense booked) | 42 (T1) | At expense entry |
| Free samples / business gifts | 17(5) | At dispatch |
| Lost / damaged / written-off inventory | 17(5)(h) | At write-off |
| Supplier not paid within 180 days | Rule 37 | At day 181 |
| ITC availed before supplier filed GSTR-1 (Rule 37A trigger) | 37A | Reverse by 30 Nov of next FY if supplier still hasn't filed |

System has a `itc_movement_ledger` posting CR for every reversal trigger. Daily cron scans `vendor_bills` for `unpaidDays > 180` and queues Rule 37 reversal.

For Caropet specifically, we currently render only taxable + zero-rated supplies — so **D1 = 0** in normal months; Rule 42 reduces to D2 (5% non-business deemed). Once exempt income arises (e.g., interest on FD, dividend), D1 becomes non-zero — system already plumbed.

---

## Implementation Checklist (cross-section)

- [ ] `/config/company.json` schema fields for `lutArn`, `lutValidFrom`, `lutValidTo`, `eInvoiceApplicable`, `tdsRates.*` are wired.
- [ ] HSN/SAC items master pre-loaded with 8534 / 8537 / 998314 / 998739.
- [ ] FX rate cron from FBIL daily.
- [ ] Period locks on `gstr1_filed_at`, `gstr3b_filed_at` enforced at DB layer.
- [ ] IRN cancel guarded by `<24h` AND `no active EWB` checks.
- [ ] EWB validity computed from `transDistance / 200` rounded up.
- [ ] 26Q quarterly export + CSI ingestion pipeline (per quarter Q1-Q4).
- [ ] GSTR-2B fetch cron on the 14th + 15th + 18th of every month.
- [ ] LUT renewal alerts (1 Mar / 15 Mar / 25 Mar).
- [ ] MSME-1 half-yearly report (30 Apr / 30 Oct) + vendor MSME flag.
- [ ] Books retention: append-only ledger + S3 Glacier annual snapshot 1 May.
- [ ] Amount-in-words unit tests with the 14-fixture set.
- [ ] RCM self-invoice workflow on import-of-services bills.
- [ ] Rule 42 D2 (5% deemed) accrual job at month-close.

---

## Authoritative Sources

- **GSTN / CBIC**: [www.gst.gov.in](https://www.gst.gov.in) · [CBIC tax info](https://taxinformation.cbic.gov.in/) · [GST Council](https://gstcouncil.gov.in)
- **NIC IRP**: [Sandbox](https://einv-apisandbox.nic.in/) · [Production NIC1](https://einvoice1.gst.gov.in) · [IRP Integration Guide PDF](https://tutorial.gst.gov.in/downloads/news/e-invoice_api_integration_guide_irps.pdf)
- **E-Way Bill**: [API docs](https://docs.ewaybillgst.gov.in/apidocs/) · [Release notes](https://docs.ewaybillgst.gov.in/apidocs/release-notes.html)
- **Income Tax**: [TDS rates official](https://www.incometaxindia.gov.in/w/tds-rates-1) · [TRACES](https://www.tdscpc.gov.in)
- **RBI / FBIL**: [FBIL benchmarks](https://www.fbil.org.in/) · [RBI reference rate archive](https://www.rbi.org.in/scripts/referenceratearchive.aspx)
- **MSME**: [Udyam registration](https://udyamregistration.gov.in)
- **ICAI**: GST audit guidance + technical guides (ICAI member portal)
- **CGST §36 retention**: [CBIC §36](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter8/section36_v1.00.html)
- **Notification 13/2017 RCM**: [TaxGuru](https://taxguru.in/goods-and-service-tax/reverse-charge-mechanism-rcm-gst-provisions-notifications.html) · [GST Council flyer](https://gstcouncil.gov.in/sites/default/files/e-version-gst-flyers/Reverse%20charge%20Mechanism.pdf)
- **§43B(h) MSME**: [ClearTax](https://cleartax.in/s/section-43bh-of-income-tax-act) · [IndiaFilings](https://www.indiafilings.com/learn/section-43bh-new-msme-45-days-payment-rule)
- **Rules 42/43**: [CBIC Rule 43](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter5/rule43_v1.00.html) · [Indiafilings 42/43](https://www.indiafilings.com/learn/rules-42-43-cgst-rules/)
