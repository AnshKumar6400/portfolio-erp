import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  clean: true,
  sourcemap: true,
  // Make the built file directly executable as a CLI (Claude Desktop runs it via node).
  banner: { js: '#!/usr/bin/env node' },
});
