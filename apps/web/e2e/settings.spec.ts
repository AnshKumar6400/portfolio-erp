import { expect, test } from '@playwright/test';
import { loginAsOtp } from './helpers/auth';

test.describe('Settings pages', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOtp(page);
  });

  const SETTINGS_ROUTES = [
    { path: '/settings/company', label: /company/i },
    { path: '/settings/banking', label: /banking/i },
    { path: '/settings/gst', label: /gst/i },
    { path: '/settings/branding', label: /branding/i },
    { path: '/settings/contact', label: /contact/i },
    { path: '/settings/defaults', label: /default/i },
    { path: '/settings/numbering', label: /numbering/i },
    { path: '/settings/letterhead', label: /letterhead/i },
    { path: '/settings/tax', label: /tax|gst/i },
    { path: '/settings/api-keys', label: /api|key/i },
    { path: '/settings/opening-balances', label: /opening|balance/i },
    { path: '/settings/users', label: /user/i },
  ];

  for (const { path, label } of SETTINGS_ROUTES) {
    test(`${path} renders without 500`, async ({ page }) => {
      const resp = await page.goto(path);
      expect(resp?.status()).toBeLessThan(500);
      await page.waitForLoadState('networkidle');
      const h1 = page.locator('h1').first();
      await expect(h1).toBeVisible({ timeout: 10_000 });
      await expect(h1).toContainText(label, { timeout: 5_000 });
    });
  }
});
