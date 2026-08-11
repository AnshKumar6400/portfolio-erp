import type { Page } from '@playwright/test';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3099';

/**
 * Plants a known OTP in the DB via the dev seed API, then navigates to the
 * verify page and submits the code — bypassing the "Send code" email step.
 */
export async function loginAsOtp(
  page: Page,
  email = 'aditya@rapidcircuitry.com',
  code = '123456',
): Promise<void> {
  // 1. Plant the OTP token in the database
  await fetch(`${BASE_URL}/api/test/seed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'otp', email, code }),
  });

  // 2. Navigate to verify page with email pre-filled in OTP mode
  await page.goto(`/verify?mode=otp&email=${encodeURIComponent(email)}`);

  // 3. Fill in the 6-digit code and submit (the hidden email input is set server-side)
  await page.fill('input[name="code"]', code);
  await page.getByRole('button', { name: /verify/i }).click();

  // 4. Wait for redirect to dashboard
  await page.waitForURL('**/dashboard', { timeout: 15_000 });
}
