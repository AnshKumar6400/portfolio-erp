# Runbook — Applying database migrations

The app owns the `app_*` tables in Postgres. Migrations live in
`apps/web/src/db/migrations/` and are tracked in
`apps/web/src/db/migrations/meta/_journal.json`.

## Which database am I migrating?
 
`drizzle.config.ts` auto-loads an env file to read `DATABASE_URL` /
`DIRECT_DATABASE_URL`. **By default it loads `apps/web/.env.local`**, which on dev
machines usually points at a **local** Postgres (e.g. `localhost:5432/rc_accounting`)
— *not* the shared ERP database. This bites you: a plain `pnpm db:migrate` migrates
the local DB, not production.

Pick the target explicitly:

```bash
cd apps/web

# Local dev DB (whatever .env.local points at):
pnpm db:migrate

# Shared ERP DB (reads .env.server, which holds the 192.168.0.193 connection):
pnpm db:migrate:erp
# equivalently:
DRIZZLE_ENV_FILE=.env.server pnpm db:migrate
```

`DDL through the Supavisor pooler` can fail — `.env.server` includes a direct
(non-pooled) `DIRECT_DATABASE_URL`, which `drizzle.config.ts` prefers for migrations.

> ⚠️ `process.loadEnvFile` does **not** override variables already exported in your
> shell. Run from a clean shell — a stray `DATABASE_URL`/`DIRECT_DATABASE_URL` in the
> environment will silently win over the file and can send the migration at the wrong
> database. When in doubt, `env | grep -i DATABASE` first, or `unset` them.

## Empty / hand-bootstrapped journal

Some environments were built with `drizzle-kit push` or a consolidated SQL dump, so
the schema exists but `drizzle.__drizzle_migrations` is empty or partial. A plain
`migrate` then replays from `0000` and fails (`type "app_role" already exists`). To
make `migrate` resume from the right point, **baseline** the journal: insert one row
whose `created_at` equals the `when` of the last already-applied migration, then run
`migrate` (it only applies entries newer than that). Verify it applied *only* the
expected migration(s) before trusting it.

## Idempotency

New migrations (`0011_deliveries`, `0014_project_portal`) are written idempotently
(`CREATE TYPE` guarded by `DO/EXCEPTION duplicate_object`, `ADD COLUMN/INDEX IF NOT
EXISTS`, `CREATE TABLE IF NOT EXISTS`, `ADD VALUE IF NOT EXISTS`). They are safe to
re-run and only touch `app_*` objects — never Frappe `tab*` tables.

> `0011_deliveries` is journaled after `0014` (it was historically applied
> out-of-band). On databases that already have `app_delivery` it no-ops; on a fresh
> database it creates the delivery tables.
