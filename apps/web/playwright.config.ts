import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright config for Caropet web E2E.
 *
 * - Uses real system Chrome (channel: 'chrome'); no Chromium download required.
 * - Boots a single `next dev` server with dummy env so the app initialises without
 *   real Postgres / Resend / Frappe Cloud / NIC IRP. Specs only exercise public
 *   pages (no DB writes).
 */
const E2E_DUMMY_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgres://e2e:e2e@localhost:5432/e2e',
  AUTH_SECRET: 'e2e-dummy-secret-must-be-at-least-32-chars-long',
  AUTH_TRUST_HOST: 'true',
  RESEND_API_KEY: 're_dummy_e2e_key_not_real',
  RESEND_FROM_EMAIL: 'accounts@rapidcircuitry.com',
  VAPID_PUBLIC_KEY: 'BE-dummy-vapid-public-key-for-e2e',
  VAPID_PRIVATE_KEY: 'dummy-vapid-private-key-for-e2e',
  VAPID_SUBJECT: 'mailto:aditya@rapidcircuitry.com',
  FRAPPE_BASE_URL: 'http://localhost:8000',
  FRAPPE_API_KEY: 'e2e-dummy-key',
  FRAPPE_API_SECRET: 'e2e-dummy-secret',
  FRAPPE_WEBHOOK_SECRET: 'e2e-dummy-webhook-secret-16chars-min',
};

/** Dedicated test port — avoids conflicts with the user's running dev server. */
const TEST_PORT = 3099;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${TEST_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chrome',
      use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    },
  ],
  webServer: {
    // Source .env.local for real DB credentials; start on dedicated test port.
    command: `bash -c 'set -a; source .env.local; set +a; next dev --port ${TEST_PORT} --turbo'`,
    url: `http://localhost:${TEST_PORT}`,
    reuseExistingServer: true,
    timeout: 120_000,
    env: { ...E2E_DUMMY_ENV, PORT: String(TEST_PORT) },
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
