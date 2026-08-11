import { defineConfig } from 'drizzle-kit';

// drizzle-kit doesn't load Next.js env files automatically — load one here so
// `pnpm db:migrate` works without prefixing DATABASE_URL manually. Defaults to
// `.env.local`; override with DRIZZLE_ENV_FILE to target another environment,
// e.g. `DRIZZLE_ENV_FILE=.env.server pnpm db:migrate` (or `pnpm db:migrate:erp`)
// to point at the shared ERP DB instead of a local dev Postgres.
// NOTE: process.loadEnvFile does NOT override variables already set in the shell,
// so run it from a clean shell (no stray DATABASE_URL/DIRECT_DATABASE_URL exported).
const envFile = process.env.DRIZZLE_ENV_FILE ?? '.env.local';
try {
  process.loadEnvFile(envFile);
} catch {
  /* no env file — rely on shell env */
}

/**
 * Drizzle Kit config — points only at our own `app_*` tables in the shared Postgres.
 * Frappe owns the rest of the schema; we never generate migrations against `tab*` tables.
 */
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    // DIRECT_DATABASE_URL bypasses the Supavisor pooler (required for DDL migrations).
    // Falls back to DATABASE_URL if not set (works if DATABASE_URL is already a direct connection).
    url:
      process.env.DIRECT_DATABASE_URL ??
      process.env.DATABASE_URL ??
      'postgres://localhost:5432/rc_accounting',
  },
  tablesFilter: ['app_*'],
  verbose: true,
  strict: true,
});
