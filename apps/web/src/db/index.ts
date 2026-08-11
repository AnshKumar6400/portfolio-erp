/**
 * Re-export the Drizzle client and schema namespace from `@/lib/db`.
 *
 * Server modules historically import either `@/lib/db` (the canonical home)
 * or `@/db` (shorter, used by document-sequence). Both paths must resolve
 * to the same shared `Pool`/`drizzle` instance — duplicating the pool would
 * fragment connection limits.
 */

export { db, schema } from '@/lib/db';
