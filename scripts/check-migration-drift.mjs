#!/usr/bin/env node
/**
 * Migration drift guard.
 *
 * Runs `drizzle-kit generate` (offline — no DB needed) against the current
 * schema.ts and checks whether it produces any new SQL files. If it does, the
 * schema has columns that no migration covers, meaning a production deploy
 * would break on missing columns.
 *
 * Usage: node scripts/check-migration-drift.mjs
 * Run from: repo root (resolves paths relative to apps/web)
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const webDir = resolve(import.meta.dirname, '..', 'apps', 'web');
const migrationsDir = resolve(webDir, 'src', 'db', 'migrations');

if (!existsSync(migrationsDir)) {
  console.error('migrations dir not found:', migrationsDir);
  process.exit(1);
}

// Snapshot of .sql files before generation.
const before = new Set(readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')));

try {
  // drizzle-kit generate compares schema.ts against the last snapshot in
  // migrations/meta/ and writes new SQL only when there is drift.
  // --name gives the file a deterministic prefix so we can spot it.
  execFileSync(
    'pnpm',
    ['exec', 'drizzle-kit', 'generate', '--name=ci-drift-check', '--config=drizzle.config.ts'],
    { cwd: webDir, stdio: 'pipe' },
  );
} catch (err) {
  // drizzle-kit exits 0 even when it writes nothing; a non-zero exit is a
  // config/parse error — surface it.
  console.error('drizzle-kit generate failed:\n', err.stderr?.toString() ?? err.message);
  process.exit(1);
}

// Snapshot after.
const after = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql'));
const newFiles = after.filter((f) => !before.has(f));

if (newFiles.length > 0) {
  console.error(`
❌  Migration drift detected — schema.ts has changes with no migration file.

New file(s) that drizzle-kit generated:
${newFiles.map((f) => `  • src/db/migrations/${f}`).join('\n')}

Run \`pnpm db:generate\` locally, commit the new migration, and push again.
`);
  process.exit(1);
}

console.log('✅  No migration drift — schema matches migrations.');
