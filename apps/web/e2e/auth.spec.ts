import { expect, test } from '@playwright/test';
import { loginAsOtp } from './helpers/auth';

test.describe('Authentication', () => {
  test('OTP login succeeds for CEO user', async ({ page }) => {
    await loginAsOtp(page);

    await expect(page).toHaveURL(/.*dashboard.*/);

    const hasDashboard = await page
      .locator('text=/Dashboard/i')
      .first()
      .isVisible()
      .catch(() => false);
    const hasBrand = await page
      .locator('text=/RAPID CIRCUITRY/i')
      .first()
      .isVisible()
      .catch(() => false);

    expect(hasDashboard || hasBrand).toBe(true);
  });

  test('protected routes redirect unauthenticated users to /login', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForURL(/.*login.*/, { timeout: 10_000 });
    expect(page.url()).toContain('/login');
  });
});
