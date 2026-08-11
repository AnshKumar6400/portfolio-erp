import { expect, test } from '@playwright/test';

test.describe('Public surfaces', () => {
  test('landing page boots and shows RAPID CIRCUITRY brand', async ({ page }) => {
    await page.goto('/');

    // Page rendered (status 200 implicit via successful navigation)
    expect(page.url()).toContain('localhost');

    // Brand wordmark or company name appears somewhere on the page
    const hasBrand = await page
      .locator('text=/RAPID CIRCUITRY/i')
      .first()
      .isVisible()
      .catch(() => false);
    const hasCompany = await page
      .locator('text=/Caropet/i')
      .first()
      .isVisible()
      .catch(() => false);

    expect(hasBrand || hasCompany).toBe(true);
  });

  test('login page renders email input', async ({ page }) => {
    await page.goto('/login');
    const emailInput = page.locator('input[type="email"], input[name="email" i]').first();
    await expect(emailInput).toBeVisible({ timeout: 15_000 });
  });

  test('verify page is reachable', async ({ page }) => {
    const response = await page.goto('/verify');
    expect(response?.status()).toBeLessThan(500);
  });

  test('manifest.json is served with the brand color', async ({ page }) => {
    const response = await page.goto('/manifest.json');
    expect(response?.status()).toBe(200);
    const json = await response?.json();
    expect(json).toBeTruthy();
    const tc = String(json.theme_color || '').toLowerCase();
    expect(tc).toMatch(/#10b981|#000000/);
  });
});
