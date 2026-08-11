import { expect, test } from '@playwright/test';
import { loginAsOtp } from './helpers/auth';

test.describe('Sales document visual tests', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOtp(page);
  });

  // ── Quotations ───────────────────────────────────────────────────────────

  test('quotations list renders h1 and New button', async ({ page }) => {
    const resp = await page.goto('/sales/quotations');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/quotation/i, { timeout: 10_000 });
    await expect(page.getByRole('link', { name: /new quotation/i })).toBeVisible({
      timeout: 5_000,
    });
  });

  test('new quotation form: customer lookup visible', async ({ page }) => {
    const resp = await page.goto('/sales/quotations/new');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/quotation/i, { timeout: 10_000 });
    const customerField = page
      .locator(
        'button[role="combobox"], [data-testid="customer-lookup"], input[placeholder*="customer" i]',
      )
      .first();
    await expect(customerField).toBeVisible({ timeout: 10_000 });
  });

  test('new quotation form: line item editor rendered', async ({ page }) => {
    await page.goto('/sales/quotations/new');
    await page.waitForLoadState('networkidle');
    const addBtn = page
      .locator('button:has-text("Add"), button:has-text("+"), [data-testid="add-line"]')
      .first();
    await expect(addBtn).toBeVisible({ timeout: 10_000 });
  });

  test('new quotation form: Save button present', async ({ page }) => {
    await page.goto('/sales/quotations/new');
    await page.waitForLoadState('networkidle');
    const saveBtn = page.getByRole('button', { name: /save|submit|create/i }).first();
    await expect(saveBtn).toBeVisible({ timeout: 10_000 });
  });

  test('no unhandled JS errors on new quotation page', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/sales/quotations/new');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });

  // ── Proformas ────────────────────────────────────────────────────────────

  test('proformas list renders h1 and New button', async ({ page }) => {
    const resp = await page.goto('/sales/proformas');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/proforma/i, { timeout: 10_000 });
    await expect(page.getByRole('link', { name: /new proforma/i })).toBeVisible({ timeout: 5_000 });
  });

  test('new proforma form renders without 500', async ({ page }) => {
    const resp = await page.goto('/sales/proformas/new');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/proforma/i, { timeout: 10_000 });
  });

  test('no unhandled JS errors on proformas list', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/sales/proformas');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });

  // ── Tax Invoices ─────────────────────────────────────────────────────────

  test('tax invoices list renders h1 and New button', async ({ page }) => {
    const resp = await page.goto('/sales/invoices');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/invoice/i, { timeout: 10_000 });
    await expect(page.getByRole('link', { name: /new.*invoice/i })).toBeVisible({ timeout: 5_000 });
  });

  test('new tax invoice form renders with customer lookup', async ({ page }) => {
    const resp = await page.goto('/sales/invoices/new');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toContainText(/invoice/i, { timeout: 10_000 });
    const customerField = page
      .locator(
        'button[role="combobox"], [data-testid="customer-lookup"], input[placeholder*="customer" i]',
      )
      .first();
    await expect(customerField).toBeVisible({ timeout: 10_000 });
  });

  test('no unhandled JS errors on new tax invoice page', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/sales/invoices/new');
    await page.waitForLoadState('networkidle');
    expect(errors).toHaveLength(0);
  });

  // ── Legacy redirect pages ────────────────────────────────────────────────

  test('/quotations redirects to /sales/quotations', async ({ page }) => {
    await page.goto('/quotations');
    await page.waitForURL(/\/sales\/quotations/, { timeout: 10_000 });
    expect(page.url()).toContain('/sales/quotations');
  });

  test('/proforma redirects to /sales/proformas', async ({ page }) => {
    await page.goto('/proforma');
    await page.waitForURL(/\/sales\/proformas/, { timeout: 10_000 });
    expect(page.url()).toContain('/sales/proformas');
  });

  test('/invoices renders or redirects cleanly', async ({ page }) => {
    const resp = await page.goto('/invoices');
    expect(resp?.status()).toBeLessThan(500);
  });

  // ── List column headers ──────────────────────────────────────────────────

  test('quotations list shows table column headers', async ({ page }) => {
    await page.goto('/sales/quotations');
    await page.waitForLoadState('networkidle');
    const headerTexts = await page.locator("th, [role='columnheader']").allTextContents();
    const joined = headerTexts.join(' ').toLowerCase();
    const hasExpectedCol =
      joined.includes('number') ||
      joined.includes('customer') ||
      joined.includes('date') ||
      joined.includes('status') ||
      joined.includes('amount') ||
      joined.includes('total');
    expect(hasExpectedCol).toBe(true);
  });

  // ── Sales hub ────────────────────────────────────────────────────────────

  test('sales hub /sales renders or redirects without 5xx', async ({ page }) => {
    const resp = await page.goto('/sales');
    expect(resp?.status()).toBeLessThan(500);
    await page.waitForLoadState('networkidle');
  });
});
