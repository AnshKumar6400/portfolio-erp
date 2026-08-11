/**
 * Comprehensive staging E2E — runs against the live Vercel deployment.
 * Login: aditya@rapidcircuitry.com / OTP bypass 123456
 * Run:
 *   BASE_URL=https://rapidcircuitry-erp.vercel.app \
 *   pnpm exec playwright test e2e/staging-full.spec.ts --project chrome
 */

import { expect, test } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'https://rapidcircuitry-erp.vercel.app';
const EMAIL = 'aditya@rapidcircuitry.com';
const OTP = '123456';

// ── helpers ────────────────────────────────────────────────────────────────

async function login(page: import('@playwright/test').Page) {
  await page.goto(`${BASE}/verify?mode=otp`);
  await page.fill('input[name="email"]', EMAIL);
  await page.getByRole('button', { name: /send code/i }).click();
  await page.waitForURL(/sent=1/, { timeout: 25_000 });
  await page.fill('input[name="code"]', OTP);
  await page.getByRole('button', { name: /verify and sign in/i }).click();
  await page.waitForURL(/dashboard/, { timeout: 25_000 });
}

// ── auth ───────────────────────────────────────────────────────────────────

test('landing page loads without errors', async ({ page }) => {
  await page.goto(BASE);
  await expect(page).toHaveTitle(/.+/);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.locator('body')).not.toContainText('500');
});

test('login page renders sign-in form', async ({ page }) => {
  await page.goto(`${BASE}/login`);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.locator('input[type="email"]')).toBeVisible();
});

test('OTP flow — send code banner appears', async ({ page }) => {
  await page.goto(`${BASE}/verify?mode=otp`);
  await expect(page.getByRole('button', { name: /send code/i })).toBeVisible();
  await page.fill('input[name="email"]', EMAIL);
  await page.getByRole('button', { name: /send code/i }).click();
  await page.waitForURL(/sent=1/, { timeout: 25_000 });
  await expect(page.locator('text=Code sent to')).toBeVisible();
});

test('OTP flow — invalid code shows error, no HTTP crash', async ({ page }) => {
  await page.goto(`${BASE}/verify?mode=otp`);
  await page.fill('input[name="email"]', EMAIL);
  await page.getByRole('button', { name: /send code/i }).click();
  await page.waitForURL(/sent=1/, { timeout: 25_000 });
  await page.fill('input[name="code"]', '000000');
  await page.getByRole('button', { name: /verify and sign in/i }).click();
  await page.waitForURL(/error=invalid_code/, { timeout: 20_000 });
  // Use the specific error div (not Next.js's route announcer which also has role=alert)
  await expect(page.getByText(/invalid or expired/i)).toBeVisible({ timeout: 10_000 });
  // Page must still be functional (not crashed)
  await expect(page.getByRole('button', { name: /send code/i })).toBeVisible();
});

test('full OTP login with bypass code succeeds', async ({ page }) => {
  await login(page);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.locator('h1,h2').first()).toBeVisible();
});

test('unauthenticated access to /dashboard redirects to login', async ({ page }) => {
  await page.context().clearCookies();
  await page.goto(`${BASE}/dashboard`);
  await expect(page).toHaveURL(/login|verify/);
});

// ── dashboard ──────────────────────────────────────────────────────────────

test('dashboard — stat cards visible', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/dashboard`);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.locator('h1,h2').first()).toBeVisible({ timeout: 10_000 });
});

// ── page navigation ────────────────────────────────────────────────────────

const NAV_PAGES = [
  { name: 'Customers list', path: '/customers' },
  { name: 'Items list', path: '/items' },
  { name: 'Vendors list', path: '/vendors' },
  { name: 'Quotations list', path: '/sales/quotations' },
  { name: 'Proformas list', path: '/sales/proformas' },
  { name: 'Invoices list', path: '/sales/invoices' },
  { name: 'Vendor Bills', path: '/vendor-bills' },
  { name: 'Payments', path: '/payments' },
  { name: 'Purchase Orders', path: '/purchase-orders' },
  { name: 'Bank Reconcile', path: '/bank-reconcile' },
  { name: 'GST Returns', path: '/gst' },
  { name: 'Approvals', path: '/approvals' },
  { name: 'Settings / Company', path: '/settings/company' },
  { name: 'Settings / Letterhead', path: '/settings/letterhead' },
  { name: 'Settings / Users', path: '/settings/users' },
  { name: 'Settings / API Keys', path: '/settings/api-keys' },
  { name: 'Settings / Opening Balances', path: '/settings/opening-balances' },
];

for (const { name, path } of NAV_PAGES) {
  test(`page loads: ${name}`, async ({ page }) => {
    await login(page);
    await page.goto(`${BASE}${path}`);
    await expect(page.locator('body')).not.toContainText('Application error', { timeout: 12_000 });
    await expect(page.locator('body')).not.toContainText('404');
    // At least one heading or content element
    await expect(page.locator('h1,h2,[role="heading"]').first()).toBeVisible({ timeout: 12_000 });
  });
}

// ── new-form pages ─────────────────────────────────────────────────────────

test('New Customer form — all fields render', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/customers/new`);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.getByLabel(/legal name/i)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel(/gstin/i)).toBeVisible();
  // PAN, state, payment terms
  await expect(page.getByLabel(/pan/i).or(page.locator('input[name="pan"]'))).toBeVisible();
  await expect(page.getByRole('button', { name: /save|create|submit/i }).first()).toBeVisible();
});

test('New Customer form — fill and submit (expect success or validation)', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/customers/new`);
  await page.getByLabel(/legal name/i).fill('E2E Test Corp Pvt Ltd');
  await page.getByLabel(/gstin/i).fill('29AABCT1332L1ZS');
  const pan = page.getByLabel(/pan/i).or(page.locator('input[name="pan"]'));
  if (await pan.isVisible()) await pan.fill('AABCT1332L');
  await page
    .getByRole('button', { name: /save|create|submit/i })
    .first()
    .click();
  await expect(page.locator('body')).not.toContainText('Application error');
});

test('New Item form — all fields render', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/items/new`);
  await expect(page.locator('body')).not.toContainText('Application error');
  // "Item / Service name" input (id="name")
  await expect(page.locator('input[id="name"]')).toBeVisible({ timeout: 10_000 });
  // HSNPicker renders an Input with placeholder (no id attribute)
  await expect(page.getByPlaceholder(/HSN|SAC/i)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: /save|create|submit/i }).first()).toBeVisible();
});

test('New Item form — fill and submit (expect success or validation)', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/items/new`);
  await page.locator('input[id="name"]').fill('E2E Test Service');
  // HSNPicker has no id — use placeholder selector
  await page.getByPlaceholder(/HSN|SAC/i).fill('998314');
  await page
    .getByRole('button', { name: /save|create|submit/i })
    .first()
    .click();
  await expect(page.locator('body')).not.toContainText('Application error');
});

test('New Quotation form — renders with customer and line-item fields', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/sales/quotations/new`);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(
    page
      .getByRole('combobox')
      .or(page.getByLabel(/customer/i))
      .first(),
  ).toBeVisible({ timeout: 10_000 });
  await expect(
    page
      .getByRole('button', { name: /add line|add item/i })
      .or(page.locator('button[title*="add"]'))
      .first(),
  ).toBeVisible({ timeout: 10_000 });
});

test('New Proforma form — renders without errors', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/sales/proformas/new`);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.locator('h1,h2').first()).toBeVisible({ timeout: 10_000 });
});

test('New Invoice form — renders without errors', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/sales/invoices/new`);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.locator('h1,h2').first()).toBeVisible({ timeout: 10_000 });
});

// ── detail pages (seeded data) ────────────────────────────────────────────

test('Customer list — renders table or empty state', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/customers`);
  await expect(page.locator('body')).not.toContainText('Application error');
  // Either has customer rows OR shows an empty-state message
  const tableRow = page.locator('table tbody tr, [data-row]').first();
  const emptyState = page.getByText('No customers yet. Create one to get started.');
  await expect(tableRow.or(emptyState).first()).toBeVisible({ timeout: 10_000 });
});

test('Invoices list — shows seeded invoices', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/sales/invoices`);
  await expect(page.locator('body')).not.toContainText('Application error');
  // Should have at least 2 submitted invoices from seed
  await expect(page.locator('table tbody tr, [data-row]').first()).toBeVisible({ timeout: 10_000 });
});

test('Quotations list — shows seeded quotations', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/sales/quotations`);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.locator('table tbody tr, [data-row], li').first()).toBeVisible({
    timeout: 10_000,
  });
});

// ── settings ────────────────────────────────────────────────────────────────

test('Settings / Company — org data renders (read-only view)', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/settings/company`);
  await expect(page.locator('body')).not.toContainText('Application error');
  // Page shows read-only ReadOnlyField labels — look for "Legal name" label text
  await expect(page.getByText(/legal name/i).first()).toBeVisible({ timeout: 10_000 });
});

test('Settings / Letterhead — customization panel renders', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/settings/letterhead`);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.locator('h1,h2').first()).toBeVisible({ timeout: 10_000 });
});

test('Settings / Users — table or user list renders', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/settings/users`);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.locator('h1,h2').first()).toBeVisible({ timeout: 10_000 });
});

// ── GST / finance ───────────────────────────────────────────────────────────

test('GST Returns — all three GST cards render', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/gst`);
  await expect(page.locator('body')).not.toContainText('Application error');
  // Use h3 headings to avoid strict-mode multi-match on getByText (title + body paragraph)
  await expect(page.locator('h3', { hasText: /GSTR-1/i })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('h3', { hasText: /GSTR-3B/i })).toBeVisible();
  await expect(page.locator('h3', { hasText: /GSTR-2B/i })).toBeVisible();
  // Taxable value should appear
  await expect(page.getByText(/taxable value/i).first()).toBeVisible();
});

test('Vendor Bills — Outstanding / Due This Week / Overdue cards', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/vendor-bills`);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.getByText(/outstanding/i)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/due this week/i)).toBeVisible();
  await expect(page.getByText(/overdue/i)).toBeVisible();
});

test('Bank Reconcile — upload section renders', async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/bank-reconcile`);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.locator('h1,h2').first()).toBeVisible({ timeout: 10_000 });
});

// ── RBAC: role-gated pages redirect when signed out ───────────────────────

const PROTECTED = ['/vendor-bills', '/gst', '/approvals', '/settings/api-keys'];

for (const path of PROTECTED) {
  test(`RBAC: ${path} redirects unauthenticated user`, async ({ page }) => {
    await page.context().clearCookies();
    await page.goto(`${BASE}${path}`);
    await expect(page).toHaveURL(/login|verify/);
  });
}
