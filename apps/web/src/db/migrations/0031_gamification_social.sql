-- Gamification Phase 2 (social) — peer kudos + a points-event ledger for the
-- stored awards that can't be derived (manual/surprise bonuses). XP, levels,
-- streaks, badges, the leaderboard, quests and the team mascot remain DERIVED;
-- these two tables only back the genuinely-stored social layer. Strictly
-- ADDITIVE + IDEMPOTENT: two new tables, nothing existing changed. Safe to re-run.

CREATE TABLE IF NOT EXISTS "app_kudos" (
  "id"           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id"       uuid NOT NULL REFERENCES "app_org"("id"),
  "from_user_id" text NOT NULL REFERENCES "user"("id"),
  "to_user_id"   text NOT NULL REFERENCES "user"("id"),
  "message"      text,
  "created_at"   timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "app_kudos_to_idx" ON "app_kudos" ("to_user_id", "created_at");
CREATE INDEX IF NOT EXISTS "app_kudos_org_idx" ON "app_kudos" ("org_id", "created_at");

CREATE TABLE IF NOT EXISTS "app_points_event" (
  "id"          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id"      uuid NOT NULL REFERENCES "app_org"("id"),
  "user_id"     text NOT NULL REFERENCES "user"("id"),
  -- 'bonus' (surprise / manual), 'quest', 'kudos', 'manual', …
  "kind"        varchar(32) NOT NULL DEFAULT 'bonus',
  "points"      integer NOT NULL DEFAULT 0,
  "reference"   varchar(128),
  "note"        text,
  "season"      varchar(16),
  "occurred_at" timestamp NOT NULL DEFAULT now(),
  "created_by"  text REFERENCES "user"("id"),
  "created_at"  timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "app_points_event_user_idx" ON "app_points_event" ("user_id");
CREATE INDEX IF NOT EXISTS "app_points_event_org_idx" ON "app_points_event" ("org_id", "occurred_at");
