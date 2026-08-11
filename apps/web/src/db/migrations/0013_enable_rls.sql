-- Enable Row Level Security on every table in the public schema.
--
-- Supabase exposes the public schema through its auto-generated API, so any
-- table with RLS disabled is readable/writable by anyone holding the anon key
-- (flagged "RLS Disabled in Public" / "Sensitive Columns Exposed"). This app
-- does NOT use the Supabase client API — it connects via a direct Postgres
-- connection as the table OWNER, which bypasses RLS. Enabling RLS therefore
-- locks down the public API WITHOUT affecting the app.
--
-- We loop over every public table (covers app_*, the Auth.js user/session/
-- account/verificationToken tables, and any future tables) rather than a
-- hand-maintained list. No policies are added: with RLS on and no policy, the
-- owner connection keeps full access while the anon/authenticated API roles get
-- none. Idempotent; per-table EXCEPTION skips anything this role cannot alter.

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'RLS skip %: %', r.tablename, SQLERRM;
    END;
  END LOOP;
END $$;
