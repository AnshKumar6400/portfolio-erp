// Vitest global setup — injects dummy env so modules that Zod-validate
// process.env at import time (lib/env.ts) don't crash the test runner.
// These values are the same dummy set used by playwright.config.ts and
// never reach production.

const dummyEnv: Record<string, string> = {
  NODE_ENV: 'test',
  NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgres://test:test@localhost:5432/test',
  AUTH_SECRET: 'test-dummy-secret-must-be-at-least-32-chars-long',
  AUTH_TRUST_HOST: 'true',
  RESEND_API_KEY: 're_dummy_test_key_not_real',
  RESEND_FROM_EMAIL: 'accounts@rapidcircuitry.com',
  VAPID_PUBLIC_KEY: 'BE-dummy-vapid-public-key-for-tests',
  VAPID_PRIVATE_KEY: 'dummy-vapid-private-key-for-tests',
  VAPID_SUBJECT: 'mailto:aditya@rapidcircuitry.com',
  FRAPPE_BASE_URL: 'http://localhost:8000',
  FRAPPE_API_KEY: 'test-dummy-key',
  FRAPPE_API_SECRET: 'test-dummy-secret',
  FRAPPE_WEBHOOK_SECRET: 'test-dummy-webhook-secret-16chars-min',
  RAZORPAY_KEY_ID: 'rzp_test_dummy',
  RAZORPAY_KEY_SECRET: 'test-razorpay-key-secret-not-real',
  RAZORPAY_WEBHOOK_SECRET: 'test-razorpay-webhook-secret-16chars',
};

for (const [key, value] of Object.entries(dummyEnv)) {
  if (!process.env[key]) process.env[key] = value;
}
