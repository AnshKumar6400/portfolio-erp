# Runbook: Data Export & Annual Archive

| Field | Value |
|---|---|
| **Owner** | Aditya Chilka (CEO / engineer) |
| **Last updated** | 2026-05-09 |
| **Links** | [ADR-010](../adrs/ADR-010-append-only-audit-log.md) · [ADR-006](../adrs/ADR-006-shared-postgres.md) · [backup-restore](backup-restore.md) · [compliance-calendar](compliance-calendar.md) · [incident-response](incident-response.md) |

---

## Purpose

This runbook covers the annual export of `app_audit_log` rows to cold storage (S3 Glacier-compatible), required by CGST §36 (8-year record retention) and referenced in [ADR-010](../adrs/ADR-010-append-only-audit-log.md). The export runs on **1 April** each year as part of the [Annual 1 April Checklist](compliance-calendar.md#annual-1-april-checklist).

Separate sections cover on-demand ERPNext GL data export and retrieval from cold storage.

---

## app_audit_archive Table Schema

```sql
CREATE TABLE app_audit_archive (
  id          BIGSERIAL PRIMARY KEY,
  org_id      BIGINT       NOT NULL,
  fy          VARCHAR(7)   NOT NULL,   -- e.g. '2026-27'
  archive_url VARCHAR      NOT NULL,   -- s3://rapidcircuitry-archive/audit-logs/FY2026-27/...
  sha256      VARCHAR(64)  NOT NULL,
  exported_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  exported_by VARCHAR      NOT NULL    -- email of the person who ran the export
);
```

One row per FY per org. The `app_user` Postgres role has SELECT on this table; INSERT is restricted to `app_admin` role.

---

## Prerequisites

Before running the annual export, confirm:

- [ ] Frappe Cloud daily backup was taken today (Frappe Cloud → Backups tab → verify timestamp within last 24 hours).
- [ ] AWS CLI configured with credentials that have `s3:PutObject` on `s3://rapidcircuitry-archive/`.
- [ ] `DATABASE_URL` available in the terminal session (copy from Vercel env or Frappe Cloud site config — never commit).
- [ ] `app_admin` Postgres role credentials available (required for INSERT into `app_audit_archive`).

---

## Step 1 — Export Previous FY Audit Log as JSONL

Replace `FY_START` and `FY_END` with the correct UTC boundaries for the FY being archived.

```bash
export FY="2026-27"
export FY_START="2026-04-01 00:00:00+00"
export FY_END="2027-04-01 00:00:00+00"
export ARCHIVE_FILE="audit_log_FY${FY}.jsonl.gz"

psql $DATABASE_URL -c "\COPY (
  SELECT * FROM app_audit_log
  WHERE org_id = 1
    AND created_at >= '${FY_START}'
    AND created_at <  '${FY_END}'
  ORDER BY created_at
) TO STDOUT (FORMAT json)" | gzip > "$ARCHIVE_FILE"

echo "Export complete. File: $ARCHIVE_FILE"
ls -lh "$ARCHIVE_FILE"
```

**Expected output**: file size should be non-zero. If `0 bytes`, the query returned no rows — verify date boundaries and that `org_id = 1` is correct.

---

## Step 2 — Compute SHA-256

```bash
SHA256=$(sha256sum "$ARCHIVE_FILE" | awk '{print $1}')
echo "SHA-256: $SHA256"
```

Save this value — it will be recorded in `app_audit_archive` and used for integrity verification in Step 6.

---

## Step 3 — Upload to S3 Glacier

```bash
export S3_KEY="audit-logs/FY${FY}/${ARCHIVE_FILE}"
export S3_BUCKET="rapidcircuitry-archive"

aws s3 cp "$ARCHIVE_FILE" \
  "s3://${S3_BUCKET}/${S3_KEY}" \
  --storage-class GLACIER \
  --metadata "sha256=${SHA256},org_id=1,fy=${FY}"

echo "Upload complete: s3://${S3_BUCKET}/${S3_KEY}"
```

The `--storage-class GLACIER` flag places the object in Amazon S3 Glacier Instant Retrieval (or equivalent; verify bucket lifecycle policy). Objects in Glacier are not immediately accessible — retrieval takes 1–5 minutes for Instant Retrieval or 3–5 hours for Flexible Retrieval.

---

## Step 4 — Record Archive Metadata in app_audit_archive

```sql
-- Run as app_admin role
INSERT INTO app_audit_archive
  (org_id, fy, archive_url, sha256, exported_at, exported_by)
VALUES
  (1,
   '2026-27',
   's3://rapidcircuitry-archive/audit-logs/FY2026-27/audit_log_FY2026-27.jsonl.gz',
   '<sha256-from-step-2>',
   NOW(),
   'aditya@rapidcircuitry.com');
```

Verify the row was inserted:

```sql
SELECT * FROM app_audit_archive WHERE fy = '2026-27' AND org_id = 1;
```

---

## Step 5 — Meta-log the Archive Action in app_audit_log

The archive action itself is an auditable event:

```sql
-- Run as app_admin role
INSERT INTO app_audit_log
  (org_id, event_type, entity_type, entity_id,
   actor_user_id, actor_ip, before_json, after_json, created_at)
VALUES
  (1, 'audit_log_archived', 'audit_archive', '2026-27',
   'aditya@rapidcircuitry.com', '203.0.113.1',
   '{}',
   '{"fy":"2026-27","archive_url":"s3://rapidcircuitry-archive/audit-logs/FY2026-27/audit_log_FY2026-27.jsonl.gz","sha256":"<sha256>"}',
   NOW());
```

---

## Step 6 — Verify Upload Integrity

Re-download the archive from S3 and re-verify the SHA-256 to confirm the upload was not corrupted:

```bash
aws s3 cp "s3://${S3_BUCKET}/${S3_KEY}" "${ARCHIVE_FILE}.verify"

SHA256_VERIFY=$(sha256sum "${ARCHIVE_FILE}.verify" | awk '{print $1}')

if [ "$SHA256" = "$SHA256_VERIFY" ]; then
  echo "PASS: SHA-256 matches. Archive is intact."
  rm "${ARCHIVE_FILE}.verify"
else
  echo "FAIL: SHA-256 mismatch! Original: $SHA256 — Downloaded: $SHA256_VERIFY"
  echo "Do NOT delete the local file. Investigate and re-upload."
  exit 1
fi
```

If this step fails, do not delete the local `.jsonl.gz` file. Re-upload and re-verify before proceeding.

---

## Step 7 — Update Compliance Checklist

Mark the archive task complete in [docs/compliance/checklist.md](../compliance/checklist.md):

- Annual archive entry for the completed FY with SHA-256 recorded.
- `app_audit_archive` row verified.

---

## ERPNext GL Export (Supplementary)

For CA-facing audit or Income Tax purposes, export the ERPNext General Ledger for the FY as CSV:

1. ERPNext → Accounts → General Ledger report.
2. Filter: Company = `CAROPET TECHNOLOGIES PRIVATE LIMITED`; From Date = `01-04-2026`; To Date = `31-03-2027`.
3. Export → CSV.
4. Provide to CA alongside trial balance and P&L (also exportable from the same module).

ERPNext data is separately retained by Frappe Cloud's managed backup. This step is supplementary and not required for the CGST §36 archive, which is covered by `app_audit_log`.

---

## Retrieving Data from Cold Storage

### Initiate Glacier Restore

```bash
aws s3api restore-object \
  --bucket "$S3_BUCKET" \
  --key "$S3_KEY" \
  --restore-request '{"Days":7,"GlacierJobParameters":{"Tier":"Standard"}}'
```

Retrieval time: ~3–5 hours for Standard tier. Use `Expedited` tier (~1–5 min) for urgent incidents.

### Check Restore Status

```bash
aws s3api head-object \
  --bucket "$S3_BUCKET" \
  --key "$S3_KEY" \
  --query 'Restore'
```

Output `ongoing-request="false"` means the restore is complete and the object is temporarily accessible.

### Download and Decompress

```bash
aws s3 cp "s3://${S3_BUCKET}/${S3_KEY}" "$ARCHIVE_FILE"
gunzip "$ARCHIVE_FILE"
# Each line is a JSON object (one audit log row)
# Use jq to filter: e.g. show all invoice_submitted events
jq 'select(.event_type == "invoice_submitted")' audit_log_FY2026-27.jsonl
```

---

## Retention Enforcement

| Archive | Minimum retention | Basis | Delete after |
|---|---|---|---|
| `app_audit_log` annual JSONL | 8 years | CGST §36 | Never delete before 8 years from FY end |
| ERPNext GL CSV exports | 8 years | Income-Tax Act §2(ii) | Same |
| Frappe Cloud rolling backup | 7 days | Operational | Auto-purged by Frappe Cloud |
| Vercel Blob PDFs | Indefinite (billed) | Customer access SLA | Do not delete |

S3 Glacier lifecycle policy on `s3://rapidcircuitry-archive/` should enforce a minimum retention of 8 years using an S3 Object Lock configuration (Compliance mode). Verify this is set on the bucket before the first upload.

---

## Checklist Summary

- [ ] Prerequisites confirmed (backup, AWS CLI, DATABASE_URL, app_admin credentials).
- [ ] Step 1: JSONL export created and non-zero bytes.
- [ ] Step 2: SHA-256 computed and saved.
- [ ] Step 3: Uploaded to S3 Glacier with `--storage-class GLACIER`.
- [ ] Step 4: `app_audit_archive` row inserted and verified via SELECT.
- [ ] Step 5: Archive action meta-logged in `app_audit_log`.
- [ ] Step 6: Integrity verification passed (SHA-256 match on re-download).
- [ ] Step 7: Compliance checklist updated.
- [ ] Local `.jsonl.gz` file deleted from workstation after successful verification.
