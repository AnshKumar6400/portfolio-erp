ALTER TABLE "user" ADD COLUMN "org_id" uuid REFERENCES "app_org"("id") ON DELETE SET NULL;
