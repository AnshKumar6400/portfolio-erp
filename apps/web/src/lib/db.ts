import * as schema from '@/db/schema';
import { env } from '@/lib/env';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

/**
 * Postgres pool shared with Frappe Cloud's Postgres instance.
 * Drizzle is constrained to our `app_*` tables; Frappe owns the rest.
 */
declare global {
  // eslint-disable-next-line no-var
  var __rcDbPool: Pool | undefined;
}

const pool =
  globalThis.__rcDbPool ??
  new Pool({
    connectionString: env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

// Cache the pool on globalThis so warm serverless instances reuse it
// (works correctly in both Docker and Vercel Lambda environments)
globalThis.__rcDbPool = pool;

export const db = drizzle(pool, {
  schema,
  logger: process.env.NODE_ENV === 'development',
});
export { schema };
