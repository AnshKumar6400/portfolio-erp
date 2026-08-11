CREATE TABLE IF NOT EXISTS "app_certificate" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "app_org"("id"),
  "project_id" uuid REFERENCES "app_project"("id") ON DELETE SET NULL,
  "certificate_number" varchar(64) NOT NULL,
  "verification_code" varchar(64) NOT NULL,
  "recipient_name" varchar(255) NOT NULL,
  "recipient_email" varchar(320),
  "title" varchar(255) NOT NULL,
  "description" text,
  "issued_at" timestamp NOT NULL DEFAULT now(),
  "valid_until" timestamp,
  "status" varchar(16) NOT NULL DEFAULT 'active',
  "revoked_at" timestamp,
  "revoked_reason" text,
  "issued_by" text REFERENCES "user"("id"),
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "app_certificate_status_check" CHECK ("status" IN ('active', 'revoked')),
  CONSTRAINT "app_certificate_revocation_check" CHECK (
    ("status" = 'active' AND "revoked_at" IS NULL) OR
    ("status" = 'revoked' AND "revoked_at" IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS "app_certificate_number_uq" ON "app_certificate" ("certificate_number");
CREATE UNIQUE INDEX IF NOT EXISTS "app_certificate_verification_code_uq" ON "app_certificate" ("verification_code");
CREATE INDEX IF NOT EXISTS "app_certificate_org_status_idx" ON "app_certificate" ("org_id", "status");
ALTER TABLE "app_certificate" ENABLE ROW LEVEL SECURITY;
