import { expect, test } from '@playwright/test';
import { loginAsOtp } from './helpers/auth';

test.describe('Finance pages', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOtp(page);
  });

  // ── Dashboard ────────────────────────────────────────────────────────────

  test('dashboard renders KPI cards', async ({ page }) => {
    const resp = await page.goto('/dashboard');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    const card = page.locator("[class*='card'], [class*='stat'], [data-testid*='kpi']").first();
    await expect(card).toBeVisible({ timeout: 10_000 });
  });

  test('dashboard has navigation sidebar links', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('nav a, aside a').first()).toBeVisible({ timeout: 10_000 });
  });

  test('no unhandled JS errors on dashboard', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });

  // ── Bank Reconcile ───────────────────────────────────────────────────────

  test('bank reconcile page renders without 500', async ({ page }) => {
    const resp = await page.goto('/bank-reconcile');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/bank|reconcil/i, { timeout: 10_000 });
  });

  test('no unhandled JS errors on bank reconcile', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/bank-reconcile');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });

  // ── GST ──────────────────────────────────────────────────────────────────

  test('GST page renders without 500', async ({ page }) => {
    const resp = await page.goto('/gst');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/gst/i, { timeout: 10_000 });
  });

  test('no unhandled JS errors on GST page', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/gst');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });

  // ── Purchase Orders ──────────────────────────────────────────────────────

  test('purchase orders page renders without 500', async ({ page }) => {
    const resp = await page.goto('/purchase-orders');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/purchase/i, { timeout: 10_000 });
  });

  test('no unhandled JS errors on purchase orders', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/purchase-orders');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });

  // ── Vendor Bills ─────────────────────────────────────────────────────────

  test('vendor bills page renders without 500', async ({ page }) => {
    const resp = await page.goto('/vendor-bills');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/vendor bill|bill/i, {
      timeout: 10_000,
    });
  });

  test('no unhandled JS errors on vendor bills', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/vendor-bills');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });

  // ── Payments ─────────────────────────────────────────────────────────────

  test('payments page renders without 500', async ({ page }) => {
    const resp = await page.goto('/payments');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/payment/i, { timeout: 10_000 });
  });

  test('no unhandled JS errors on payments page', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/payments');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });

  // ── Approvals ────────────────────────────────────────────────────────────

  test('approvals page renders without 500', async ({ page }) => {
    const resp = await page.goto('/approvals');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/approval/i, { timeout: 10_000 });
  });

  test('no unhandled JS errors on approvals page', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/approvals');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });
});
