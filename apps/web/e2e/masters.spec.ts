import { expect, test } from '@playwright/test';
import { loginAsOtp } from './helpers/auth';

test.describe('Master records', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOtp(page);
  });

  // ── Customers ────────────────────────────────────────────────────────────

  test('customers list renders without 500', async ({ page }) => {
    const resp = await page.goto('/customers');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/customer/i, { timeout: 10_000 });
  });

  test('new customer form renders all required fields', async ({ page }) => {
    const resp = await page.goto('/customers/new');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/customer/i, { timeout: 10_000 });
    await expect(
      page.locator('input[name="legalName"], input[id="legalName"]').first(),
    ).toBeVisible();
    await expect(page.locator('input[name="gstin"], input[id="gstin"]').first()).toBeVisible();
  });

  test('customers list has New Customer button', async ({ page }) => {
    await page.goto('/customers');
    await page.waitForLoadState('networkidle');
    const newBtn = page.getByRole('link', { name: /new customer/i });
    await expect(newBtn).toBeVisible({ timeout: 10_000 });
  });

  test('no unhandled JS errors on customer list', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/customers');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });

  // ── Vendors ──────────────────────────────────────────────────────────────

  test('vendors list renders without 500', async ({ page }) => {
    const resp = await page.goto('/vendors');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/vendor/i, { timeout: 10_000 });
  });

  test('new vendor form renders all required fields', async ({ page }) => {
    const resp = await page.goto('/vendors/new');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/vendor/i, { timeout: 10_000 });
    await expect(
      page.locator('input[name="legalName"], input[id="legalName"]').first(),
    ).toBeVisible();
  });

  test('vendors list has New Vendor button', async ({ page }) => {
    await page.goto('/vendors');
    await page.waitForLoadState('networkidle');
    const newBtn = page.getByRole('link', { name: /new vendor/i });
    await expect(newBtn).toBeVisible({ timeout: 10_000 });
  });

  test('no unhandled JS errors on vendors list', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/vendors');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });

  // ── Items ────────────────────────────────────────────────────────────────

  test('items list renders without 500', async ({ page }) => {
    const resp = await page.goto('/items');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/item/i, { timeout: 10_000 });
  });

  test('new item form renders all required fields', async ({ page }) => {
    const resp = await page.goto('/items/new');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/item/i, { timeout: 10_000 });
    await expect(page.locator('input[name="name"], input[id="name"]').first()).toBeVisible();
  });

  test('items list has New Item button', async ({ page }) => {
    await page.goto('/items');
    await page.waitForLoadState('networkidle');
    const newBtn = page.getByRole('link', { name: /new item/i });
    await expect(newBtn).toBeVisible({ timeout: 10_000 });
  });

  test('no unhandled JS errors on items list', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/items');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });
});
