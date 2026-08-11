import { test } from '@playwright/test';

/**
 * Visual review pass — captures full-page screenshots of every reachable
 * public surface so the CEO can eyeball the brand and layout without
 * babysitting a browser.
 *
 * Auth-gated routes are visited too; expected behavior is a redirect
 * (Auth.js middleware) which itself is worth seeing.
 */
const TARGETS: ReadonlyArray<{ name: string; path: string }> = [
  { name: '01-landing', path: '/' },
  { name: '02-login', path: '/login' },
  { name: '03-verify', path: '/verify' },
  { name: '04-dashboard-attempt', path: '/dashboard' },
  { name: '05-settings-company-attempt', path: '/settings/company' },
  { name: '06-invoices-attempt', path: '/invoices' },
  { name: '07-customers-attempt', path: '/customers' },
];

test.describe.configure({ mode: 'serial' });

test.describe('Visual review', () => {
  for (const { name, path } of TARGETS) {
    test(`${name} — ${path}`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'networkidle' }).catch(() => {});
      // Give Tailwind / fonts a tick to settle
      await page.waitForTimeout(400);
      await page.screenshot({
        path: `screenshots/${name}.png`,
        fullPage: true,
      });
    });
  }
});
