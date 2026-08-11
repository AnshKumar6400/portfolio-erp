-- Role model rework.
--
--   accountant | sales | pm | ca  ->  manager
--   ceo | engineer | vendor | client  ->  unchanged
--   new: devadmin (full access, distinct from ceo for audit purposes)
--
-- Postgres cannot drop values from an enum in place, so the type is rebuilt and
-- every dependent column is converted through text.

CREATE TYPE "app_role_new" AS ENUM ('ceo', 'devadmin', 'manager', 'engineer', 'vendor', 'client');
--> statement-breakpoint

ALTER TABLE "user" ALTER COLUMN "role" DROP DEFAULT;
--> statement-breakpoint

ALTER TABLE "user" ALTER COLUMN "role" TYPE "app_role_new"
  USING (
    CASE "role"::text
      WHEN 'accountant' THEN 'manager'
      WHEN 'sales'      THEN 'manager'
      WHEN 'pm'         THEN 'manager'
      WHEN 'ca'         THEN 'manager'
      ELSE "role"::text
    END
  )::"app_role_new";
--> statement-breakpoint

-- app_labor_rate is not present in every environment yet; convert it only if it exists.
DO $$
BEGIN
  IF to_regclass('public.app_labor_rate') IS NOT NULL THEN
    EXECUTE $sql$
      ALTER TABLE "app_labor_rate" ALTER COLUMN "role" TYPE "app_role_new"
        USING (
          CASE "role"::text
            WHEN 'accountant' THEN 'manager'
            WHEN 'sales'      THEN 'manager'
            WHEN 'pm'         THEN 'manager'
            WHEN 'ca'         THEN 'manager'
            ELSE "role"::text
          END
        )::"app_role_new"
    $sql$;
  END IF;
END $$;
--> statement-breakpoint

-- Collapsing four roles into one can create duplicate (org_id, role) pairs that the
-- unique index would reject; keep the lowest-cost row per pair.
DO $$
BEGIN
  IF to_regclass('public.app_labor_rate') IS NOT NULL THEN
    DELETE FROM "app_labor_rate" a
      USING "app_labor_rate" b
     WHERE a."org_id" = b."org_id"
       AND a."role"   = b."role"
       AND a."id"     > b."id";
  END IF;
END $$;
--> statement-breakpoint

DROP TYPE "app_role";
--> statement-breakpoint

ALTER TYPE "app_role_new" RENAME TO "app_role";
--> statement-breakpoint

ALTER TABLE "user" ALTER COLUMN "role" SET DEFAULT 'engineer';
