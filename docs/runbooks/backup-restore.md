# Runbook: Backup & Restore

| Field | Value |
|---|---|
| **Owner** | Aditya Chilka (CEO / engineer) |
| **Last updated** | 2026-05-09 |
| **Links** | [ADR-006](../adrs/ADR-006-shared-postgres.md) · [ADR-010](../adrs/ADR-010-append-only-audit-log.md) · [ADR-012](../adrs/ADR-012-frappe-cloud-managed.md) · [rollback](rollback.md) · [data-export](data-export.md) · [compliance-calendar](compliance-calendar.md) |

---

## Backup Overview

| Layer | What is backed up | Frequency | Retention | Managed by |
|---|---|---|---|---|
| Frappe Cloud Postgres | Full DB dump — Frappe schema + `app_*` schema | Daily (automatic) | 7 days rolling | Frappe Cloud |
| Vercel Blob | PDF files, attachments, logo assets | Content-hash keyed (immutable upload) | Indefinite (billed) | Vercel |
| `app_audit_log` annual archive | Per-FY JSONL export to S3 Glacier-compatible storage | Annual — 1 April | 8 years minimum | Manual per [data-export runbook](data-export.md) |
| `config/company.json` | Git history of `company.example.json`; real file stored securely offline | On every change | Git history | Aditya |

Frappe Cloud 7-day rolling backup is the **primary recovery mechanism** for all financial data. For data older than 7 days, the `app_audit_log` annual archive is the source of truth per [ADR-010](../adrs/ADR-010-append-only-audit-log.md).

---

## 1 — Frappe Cloud Postgres Backup

### What is included

- All Frappe-managed tables: `tabCustomer`, `tabSales Invoice`, `tabPurchase Order`, `tabPayment Entry`, `tabGeneral Ledger`, etc.
- All `app_*` tables: `app_audit_log`, `app_project`, `app_document_sequence`, `app_bank_transaction`, `app_company_config`, `app_approval`, `app_notification`, etc.
- Frappe site configuration files.

### Accessing backups

1. Log into `frappecloud.com` → your bench → **Backups** tab.
2. Backups are listed by date/time (UTC). Frappe Cloud takes one backup daily, typically 02:00–04:00 UTC.
3. Backups are downloadable as `.sql.gz` files via a signed URL.

### Full bench restore

See [rollback runbook](rollback.md) § Layer 5. Summary:
1. Frappe Cloud → bench → Backups → select target backup → **Restore**.
2. Frappe Cloud stops bench, restores DB and site files, restarts automatically.
3. Verify ERPNext loads and `india_compliance` settings are intact.

### Partial restore — single app_* table

Use when only one `app_*` table is corrupted and a full bench restore is too destructive:

```bash
# Download the backup .sql.gz from Frappe Cloud (use the signed download URL)
curl -o backup.sql.gz "<signed-backup-url>"
gunzip backup.sql.gz

# Extract INSERT statements for a specific table
grep "INSERT INTO \`app_document_sequence\`" backup.sql > sequence_rows.sql

# Apply to production Postgres (use app_admin role with write access)
psql $DATABASE_URL -f sequence_rows.sql
```

Note: `app_audit_log` rows cannot be deleted even during restore — the `app_user` Postgres role has no DELETE grant. To restore missing audit log rows from a backup, INSERT them directly using the `app_admin` role.

---

## 2 — Vercel Blob (PDFs and Attachments)

Vercel Blob stores all generated PDFs (tax invoices, proformas, quotations, POs), brand assets (logo), and vendor bill attachments.

PDFs are stored with **content-hash keys** (e.g., `invoices/RC-2026-27-0042-<sha256hex>.pdf`). Since the key includes a content hash:
- Re-uploading identical bytes produces the same key — idempotent and safe to retry.
- A corrupted or missing PDF can be regenerated from the original invoice data.

### Recovering a lost PDF

If a PDF URL returns 404:

1. Query `app_audit_log` for the `invoice_submitted` event on the affected invoice — `after_json` contains the original Vercel Blob URL and all invoice data used at generation time.
2. Re-generate the PDF:
   ```bash
   curl -X POST https://<render-url>/render \
     -H 'Content-Type: application/json' \
     -d '{"type":"tax_invoice","invoice_id":"RC/2026-27/0042"}' \
     -o RC-2026-27-0042-regenerated.pdf
   ```
3. Re-upload to Vercel Blob via the `apps/web` internal admin API (`POST /api/admin/blob/upload`).
4. Update the ERPNext `Sales Invoice` custom field `pdf_blob_url` with the new URL via Frappe REST.

---

## 3 — Postgres Point-in-Time Recovery

Frappe Cloud's managed Postgres supports PITR if enabled on the plan. Check: Frappe Cloud → bench → Database → confirm PITR status.

**If PITR is enabled:** submit a support ticket to Frappe Cloud with the target timestamp (`YYYY-MM-DD HH:MM:SS UTC`). PITR is not self-serve on Frappe Cloud as of 2026.

**If PITR is not enabled (standard plan):** nearest restore point is the most recent daily backup — up to ~24 hours of potential data loss. Transactions since the last backup must be re-entered manually from email copies or paper records.

Recommendation: upgrade to a Frappe Cloud plan with PITR before Caropet's monthly invoice volume exceeds 20 invoices/day.

---

## 4 — app_audit_log Annual Archive

The `app_audit_log` table is never truncated in production. Rows older than 2 FYs are exported to cold storage annually to keep the live table performant.

Archive table schema for tracking exports:
`app_audit_archive (org_id BIGINT, fy VARCHAR(7), archive_url VARCHAR, sha256 VARCHAR(64), exported_at TIMESTAMPTZ, exported_by VARCHAR)`

Annual export process (runs on 1 April — see [data-export runbook](data-export.md) and [compliance-calendar runbook](compliance-calendar.md)):

```bash
# Export previous FY rows to JSONL
psql $DATABASE_URL -c "\COPY (
  SELECT * FROM app_audit_log
  WHERE org_id = 1
    AND created_at >= '2026-04-01 00:00:00+00'
    AND created_at <  '2027-04-01 00:00:00+00'
  ORDER BY created_at
) TO STDOUT (FORMAT json)" | gzip > audit_log_FY2026-27.jsonl.gz

# Compute SHA-256 of the archive
sha256sum audit_log_FY2026-27.jsonl.gz

# Upload to cold storage
aws s3 cp audit_log_FY2026-27.jsonl.gz \
  s3://rapidcircuitry-archive/audit-logs/FY2026-27/ \
  --storage-class GLACIER

# Record archive metadata
psql $DATABASE_URL -c "INSERT INTO app_audit_archive
  (org_id, fy, archive_url, sha256, exported_at, exported_by)
  VALUES (1, '2026-27',
          's3://rapidcircuitry-archive/audit-logs/FY2026-27/audit_log_FY2026-27.jsonl.gz',
          '<sha256-from-above>',
          NOW(),
          'aditya@rapidcircuitry.com')"
```

---

## 5 — Monthly Backup Verification Checklist

Run on the first Monday of each month (tracked in [compliance-calendar runbook](compliance-calendar.md)):

- [ ] Frappe Cloud → Backups tab → confirm a backup exists dated within the last 24 hours.
- [ ] Download the most recent `.sql.gz` → verify it decompresses: `gunzip -t backup.sql.gz && echo "OK"`.
- [ ] Restore to **staging bench** (not production) → confirm ERPNext loads and `india_compliance` settings are intact.
- [ ] Vercel Blob spot-check: pick 3 random invoice PDF URLs from `app_audit_log` → confirm each returns HTTP 200.
- [ ] Confirm `app_audit_archive` has an entry for every completed FY from 2026-27 onward.
- [ ] Record verification date and result in `docs/compliance/checklist.md`.
