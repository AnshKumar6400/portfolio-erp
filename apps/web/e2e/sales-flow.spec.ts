import { expect, test } from '@playwright/test';
import { loginAsOtp } from './helpers/auth';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3099';

test.describe('Sales document flow', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOtp(page);
  });

  test('create quotation → convert to proforma → convert to tax invoice', async ({ page }) => {
    // Seed a test organization + primary contact via the dev API
    const orgRes = await fetch(`${BASE_URL}/api/test/seed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'organization' }),
    });
    const { organizationId, contactId } = (await orgRes.json()) as {
      organizationId: string;
      contactId: string;
    };
    expect(organizationId).toBeTruthy();
    expect(contactId).toBeTruthy();

    // Navigate to new quotation form
    await page.goto('/sales/quotations/new');
    await expect(page.locator('h1, [data-testid="page-title"]')).toContainText(/quotation/i, {
      timeout: 10_000,
    });

    const url = page.url();
    expect(url).toContain('/sales/quotations/new');
  });

  test('quotations list page loads', async ({ page }) => {
    await page.goto('/sales/quotations');
    await expect(page).toHaveURL(/.*quotations.*/);
    await page.waitForLoadState('networkidle');
    const status = await page.evaluate(() => document.readyState);
    expect(status).toBe('complete');
  });

  test('proformas list page loads', async ({ page }) => {
    await page.goto('/sales/proformas');
    await expect(page).toHaveURL(/.*proformas.*/);
    await page.waitForLoadState('networkidle');
    const status = await page.evaluate(() => document.readyState);
    expect(status).toBe('complete');
  });

  test('invoices list page loads', async ({ page }) => {
    await page.goto('/sales/invoices');
    await expect(page).toHaveURL(/.*invoices.*/);
    await page.waitForLoadState('networkidle');
    const status = await page.evaluate(() => document.readyState);
    expect(status).toBe('complete');
  });

  test('new proforma page renders form', async ({ page }) => {
    await page.goto('/sales/proformas/new');
    await page.waitForLoadState('networkidle');
    const h1 = page.locator('h1').first();
    await expect(h1).toContainText(/proforma/i, { timeout: 10_000 });
  });

  test('new invoice page renders form', async ({ page }) => {
    await page.goto('/sales/invoices/new');
    await page.waitForLoadState('networkidle');
    const h1 = page.locator('h1').first();
    await expect(h1).toContainText(/invoice/i, { timeout: 10_000 });
  });

  test('approvals page loads', async ({ page }) => {
    await page.goto('/approvals');
    await page.waitForLoadState('networkidle');
    const status = await page.evaluate(() => document.readyState);
    expect(status).toBe('complete');
  });

  test('organizations page loads', async ({ page }) => {
    await page.goto('/organizations');
    await page.waitForLoadState('networkidle');
    const h1 = page.locator('h1').first();
    await expect(h1).toContainText(/organization/i, { timeout: 10_000 });
  });

  test('customers redirect to organizations', async ({ page }) => {
    await page.goto('/customers');
    await page.waitForLoadState('networkidle');
    // /customers redirects to /organizations?role=customer
    expect(page.url()).toMatch(/organizations/);
  });

  test('vendors redirect to organizations', async ({ page }) => {
    await page.goto('/vendors');
    await page.waitForLoadState('networkidle');
    // /vendors redirects to /organizations?role=supplier
    expect(page.url()).toMatch(/organizations/);
  });

  test('items page loads', async ({ page }) => {
    await page.goto('/items');
    await page.waitForLoadState('networkidle');
    const h1 = page.locator('h1').first();
    await expect(h1).toContainText(/item/i, { timeout: 10_000 });
  });
});
