# Deliveries Module — Design Spec

**Date:** 2026-06-18  
**Status:** Approved  
**Author:** Brainstorming session with Aditya

---

## Overview

Add a Deliveries module to the in-house ERP that tracks outbound goods dispatched to customers and inbound goods received from suppliers. Each delivery can be linked to an existing sales doc (outbound) or purchase order (inbound). The system generates a GST Rule 55-compliant delivery challan PDF for outbound dispatches; inbound deliveries accept an uploaded supplier PDF instead.

---

## Context: What is a Delivery Challan?

A delivery challan is a legal dispatch document under CGST Rule 55 issued when goods move but no sale transaction occurs at the time — e.g. sending goods for approval, job work, or branch transfer. It is **not** a tax invoice and does not collect GST (though GST rates are shown indicatively). It requires sequential numbering per financial year and must be printed in three copies (consignee, transporter, consignor's record).

---

## Data Model

### New Enums

```sql
CREATE TYPE delivery_direction AS ENUM ('outbound', 'inbound');
CREATE TYPE delivery_status AS ENUM ('draft', 'dispatched', 'delivered', 'cancelled');
```

### `app_delivery` (header)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `orgId` | uuid FK | → `app_org` |
| `docNumber` | varchar(50) | `DC/2026-27/0001` — outbound only; null for inbound |
| `direction` | delivery_direction | `outbound` or `inbound` |
| `status` | delivery_status | default `draft` |
| `docDate` | date | challan date |
| `refDocType` | varchar(50) | `sales_doc` or `purchase_order` |
| `refDocId` | uuid | soft FK to linked doc |
| `refDocNumber` | varchar(50) | frozen snapshot of linked doc number |
| `toFromName` | varchar(255) | customer name (outbound) / supplier name (inbound) |
| `toFromAddress` | text | delivery address (outbound) / pickup address (inbound) |
| `vehicleNumber` | varchar(50) | optional |
| `transporterName` | varchar(255) | optional |
| `eWayBillNumber` | varchar(50) | optional |
| `notes` | text | optional |
| `deliveredAt` | date | set when marked delivered |
| `receivedBy` | varchar(255) | recipient name at delivery |
| `proofAttachmentPath` | varchar(255) | signed challan photo / proof upload |
| `challanAttachmentPath` | varchar(255) | inbound: supplier's challan PDF |
| `createdAt` | timestamp | defaultNow |
| `updatedAt` | timestamp | auto-update |

### `app_delivery_line` (line items)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `deliveryId` | uuid FK | → `app_delivery` |
| `itemId` | uuid FK | → `app_item` (nullable for free-text lines) |
| `description` | varchar(500) | snapshot of item name |
| `hsnCode` | varchar(20) | snapshot |
| `qty` | numeric(12,3) | |
| `unit` | varchar(20) | Nos, Kg, Mtrs, etc. |
| `rate` | numeric(12,2) | optional, informational |

### Document Numbering

Uses existing `app_document_sequence` with doc type `delivery_challan` (prefix `DC` — already defined in codebase). Format: `DC/2026-27/0001`. Inbound deliveries have no doc number (they use the supplier's challan number).

---

## Status Workflow

```
draft → dispatched → delivered
          ↓               ↓
       cancelled      cancelled
```

- **draft** — created, not yet sent out / received
- **dispatched** — goods have left / are expected (outbound)
- **delivered** — confirmed receipt; `deliveredAt`, `receivedBy`, and `proofAttachmentPath` are set
- **cancelled** — soft cancel; no reversal document needed at this stage

---

## Routes & Pages

```
/deliveries                     List — all deliveries, search + direction filter
/deliveries/new                 Create form
/deliveries/[id]                Detail + actions
/api/deliveries/[id]/pdf        GET — generate outbound challan PDF
```

### List page
- Table: Doc Number | Direction | Linked Doc | Party | Date | Status
- Search bar (party name, doc number, linked doc number)
- Filter: All / Outbound / Inbound (tabs or segmented control)
- Rows are clickable → detail page

### Create form
- Direction toggle (Outbound / Inbound) — shown first
- Linked doc picker:
  - Outbound → pick sales invoice or proforma (search by doc number or customer name)
  - Inbound → pick purchase order (search by PO number or supplier name)
- Party name + address pre-filled from linked doc (editable)
- Line items pre-filled from linked doc lines (editable qty for partial deliveries)
- Optional fields: vehicle number, transporter name, e-way bill number
- Notes

### Detail page
- Header card: doc number, direction badge, status badge, date
- Linked doc reference (clickable)
- Party name + address
- Line items table
- Transport details (if filled)
- Proof of delivery section (once delivered)

**Action buttons:**
- Outbound draft: Mark as Dispatched | Download Challan PDF | Cancel
- Outbound dispatched: Mark as Delivered | Download Challan PDF | Cancel
- Inbound draft/dispatched: Upload Supplier Challan | Mark as Delivered | Cancel
- "Mark as Delivered" → inline form: delivery date, recipient name, proof upload

---

## PDF Template (Outbound)

GST Rule 55 compliant. Rendered with `@react-pdf/renderer` matching existing invoice/PO style.

**Layout:**
1. Header band — company name, address, GSTIN; title "DELIVERY CHALLAN"; doc number + date (top-right)
2. Party columns — Consignor (your company) | Consignee (customer from snapshot)
3. Transport row — Vehicle No. | Transporter | E-Way Bill No. | Ref Invoice No.
4. Line items table — Sr. | Description | HSN | Qty | Unit | Rate | Value
5. Totals row — Total Qty | Total Value
6. Footer — GST Rule 55 declaration; three-copy labels; authorized signatory block; receiver acknowledgment block

**Filename:** `DC-{docNumber}.pdf` (slashes replaced with hyphens)

---

## Server Layer

### Actions (`server/actions/deliveries.ts`)
- `createDelivery(input)` — validate, allocate DC doc number (outbound only), insert header + lines in transaction, pre-fill from linked doc snapshot
- `updateDeliveryStatus(id, status)` — status transitions with guard checks
- `markDelivered(id, { deliveredAt, receivedBy, proofAttachmentPath })` — set delivered + proof
- `uploadChallanAttachment(id, path)` — inbound: store supplier PDF path
- `cancelDelivery(id)` — status → cancelled

### Queries (`server/queries/deliveries.ts`)
- `listDeliveries({ direction?, search? })` — filterable, returns list with linked doc info
- `getDeliveryById(id)` — header + lines + org

### Zod Schema (`server/schemas/deliveries.ts`)
- `createDeliverySchema` — direction, refDocType, refDocId, lines (min 1 item), optional transport fields

### PDF Endpoint (`app/api/deliveries/[id]/pdf/route.ts`)
- Outbound only; 403 if inbound
- Calls `generateDeliveryChallanPdf(deliveryId, orgId)`
- Returns `application/pdf` response

### PDF Template (`lib/pdf/delivery-challan.tsx`)
- New `@react-pdf/renderer` component
- Matches existing invoice/PO visual style

---

## Navigation

Add to `SidebarNavLinks.tsx` under the Procurement section:

```ts
{ label: 'Deliveries', href: '/deliveries', Icon: Truck, roles: [...FULL] }
```

Visible to all roles: ceo, engineer, accountant, pm, ca, sales.

---

## File Uploads

Reuse existing `POST /api/attachments` endpoint:
- `proofAttachmentPath` — proof of delivery photo or signed challan (jpg, png, pdf)
- `challanAttachmentPath` — inbound supplier challan PDF

Both stored under `UPLOADS_DIR/references/{uuid}{ext}`.

---

## DB Migration

New file: `apps/web/src/db/migrations/XXXX_add_delivery_tables.sql`

Creates:
1. `deliveryDirection` enum
2. `deliveryStatus` enum
3. `app_delivery` table
4. `app_delivery_line` table
5. Indexes on `(org_id, direction)`, `(org_id, status)`, `(ref_doc_id)`

---

## Out of Scope (for this iteration)

- E-way bill auto-generation (external GST portal integration)
- Stock ledger movement triggered by delivery (inventory deduction on dispatch)
- Partial delivery tracking against a single order (multiple challans per order — possible with current schema but UI not built)
- Customer portal visibility of delivery status
