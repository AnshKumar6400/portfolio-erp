import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ADMIN_ROLES,
  type AppRole,
  INTERNAL_ROLES,
  MANAGER_ROLES,
  PROCUREMENT_ROLES,
  ROUTE_ACCESS,
  rolesForRoute,
} from '@/lib/roles';
import { describe, expect, it } from 'vitest';

/**
 * Guards against the "tab is visible but the page bounces you to /dashboard"
 * bug: the sidebar showed Purchase Orders and Vendor Bills to every FULL role
 * while the pages allowed a narrower set, so engineers landed on the dashboard.
 *
 * The nav now derives from ROUTE_ACCESS, so the remaining way to reintroduce
 * the bug is a page whose own guard disagrees with the map. These tests catch that.
 */

const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../src/app/(app)');
const SIDEBAR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../src/components/layout/SidebarNavLinks.tsx',
);

const GROUPS: Record<string, readonly AppRole[]> = {
  ADMIN_ROLES,
  MANAGER_ROLES,
  INTERNAL_ROLES,
  PROCUREMENT_ROLES,
};

function pageFor(route: string): string | null {
  const file = join(APP_DIR, route, 'page.tsx');
  return existsSync(file) ? file : null;
}

/**
 * A page that only forwards elsewhere needs no guard of its own — whatever it
 * redirects to carries one.
 */
function isRedirectShim(src: string): boolean {
  return /redirect\(/.test(src) && !/requireRole|auth\(\)/.test(src);
}

describe('ROUTE_ACCESS ↔ page guard parity', () => {
  const routes = Object.keys(ROUTE_ACCESS).filter((r) => pageFor(r) !== null);

  it('covers a meaningful number of routes', () => {
    expect(routes.length).toBeGreaterThan(15);
  });

  it.each(routes)('%s is gated and never advertised too widely', (route) => {
    const src = readFileSync(pageFor(route) as string, 'utf8');
    if (isRedirectShim(src)) return;

    // Every route that renders content must authenticate somehow.
    expect(
      /requireRole|auth\(\)/.test(src),
      `${route}/page.tsx renders content with no auth gate`,
    ).toBe(true);

    const match = src.match(/requireRole\(\s*([A-Z_]+)\s*\)/);
    if (match === null) return; // auth()-only page (e.g. a personal-settings hub)

    const group = GROUPS[match[1] as string];
    expect(group, `${route} uses unknown role group ${match[1]}`).toBeDefined();

    // The invariant that matters: everyone shown the tab must be able to open
    // the page. Narrower nav than page is fine; broader is the bug.
    const shown = rolesForRoute(route) as readonly AppRole[];
    const allowed = group as readonly AppRole[];
    const bounced = shown.filter((r) => !allowed.includes(r));
    expect(
      bounced,
      `${route}: sidebar shows this tab to [${bounced}] but the page guard rejects them — they would be bounced to /dashboard`,
    ).toEqual([]);
  });
});

describe('sidebar hrefs are all access-controlled', () => {
  it('every nav href resolves to a ROUTE_ACCESS entry', () => {
    const src = readFileSync(SIDEBAR, 'utf8');
    const hrefs = [...src.matchAll(/href: '([^']+)'/g)].map((m) => m[1] as string);

    expect(hrefs.length).toBeGreaterThan(15);
    const orphans = hrefs.filter((h) => rolesForRoute(h) === null);
    expect(orphans, `nav entries with no ROUTE_ACCESS rule: ${orphans.join(', ')}`).toEqual([]);
  });
});

describe('role model invariants', () => {
  it('devadmin can reach everything the ceo can', () => {
    for (const [route, roles] of Object.entries(ROUTE_ACCESS)) {
      const list = roles as readonly AppRole[];
      if (list.includes('ceo')) {
        expect(list, `${route} admits ceo but not devadmin`).toContain('devadmin');
      }
    }
  });

  it('portal roles never reach internal routes', () => {
    for (const [route, roles] of Object.entries(ROUTE_ACCESS)) {
      if (route.startsWith('/portal')) continue;
      const list = roles as readonly AppRole[];
      expect(list, `${route} is reachable by a portal role`).not.toContain('vendor');
      expect(list, `${route} is reachable by a portal role`).not.toContain('client');
    }
  });

  it('engineers get the four procurement tabs and nothing commercial', () => {
    expect(rolesForRoute('/purchase-orders')).toContain('engineer');
    expect(rolesForRoute('/vendor-bills')).toContain('engineer');
    expect(rolesForRoute('/inventory')).toContain('engineer');
    expect(rolesForRoute('/deliveries')).toContain('engineer');

    expect(rolesForRoute('/sales/quotations')).not.toContain('engineer');
    expect(rolesForRoute('/expenses')).not.toContain('engineer');
    expect(rolesForRoute('/finance')).not.toContain('engineer');
    expect(rolesForRoute('/settings')).not.toContain('engineer');
  });

  it('managers are kept out of finance and settings', () => {
    for (const route of ['/finance', '/gst', '/payments', '/bank-reconcile', '/settings']) {
      expect(rolesForRoute(route), `${route} should be admin-only`).not.toContain('manager');
    }
  });

  it('a granted tab grants its whole workflow, not just the list', () => {
    // Access to a tab means every action reachable from it — raising a PO,
    // entering a vendor bill, receiving goods. No read-only carve-outs.
    for (const route of [
      '/purchase-orders',
      '/purchase-orders/new',
      '/vendor-bills',
      '/vendor-bills/new',
      '/inventory',
      '/inventory/import',
      '/deliveries',
      '/deliveries/new',
    ]) {
      expect(rolesForRoute(route), `${route} should be open to engineers`).toContain('engineer');
    }
  });

  it('sub-routes never narrow below their tab', () => {
    for (const [route, roles] of Object.entries(ROUTE_ACCESS)) {
      const parent = route.slice(0, route.lastIndexOf('/'));
      if (!parent || !(parent in ROUTE_ACCESS)) continue;
      const parentRoles = ROUTE_ACCESS[parent as keyof typeof ROUTE_ACCESS] as readonly AppRole[];
      const lost = (parentRoles as readonly AppRole[]).filter(
        (r) => !(roles as readonly AppRole[]).includes(r),
      );
      expect(lost, `${route} drops [${lost}] that its own tab ${parent} allows`).toEqual([]);
    }
  });
});
