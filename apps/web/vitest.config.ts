import path from 'node:path';
import { defineConfig } from 'vitest/config';

/**
 * Vitest config for apps/web.
 *
 * Aliases mirror apps/web/tsconfig.json paths (`@/*` for app code,
 * `@rapidcircuitry/*` for workspace packages — pointed at TypeScript source
 * so we don't need a build step before testing).
 *
 * E2E specs under `e2e/` are Playwright; they're excluded here and run via
 * `pnpm exec playwright test` instead.
 */
export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: false,
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/e2e/**',
      '**/playwright-report/**',
    ],
    setupFiles: ['./tests/setup.ts'],
    css: false,
    passWithNoTests: true,
  },
  resolve: {
    alias: {
      // server-only is a Next.js marker package; stub it for Vitest so we can
      // import Server Action modules in unit tests.
      'server-only': path.resolve(__dirname, './tests/server-only-stub.ts'),
      '@': path.resolve(__dirname, './src'),
      '@rapidcircuitry/gst': path.resolve(__dirname, '../../packages/gst/src/index.ts'),
      '@rapidcircuitry/company-config': path.resolve(
        __dirname,
        '../../packages/company-config/src/index.ts',
      ),
      '@rapidcircuitry/ui': path.resolve(__dirname, '../../packages/ui/src/index.ts'),
    },
  },
});
