/**
 * Single source of truth for role-based access.
 *
 * The sidebar and the page guards MUST derive from the same map. When they
 * drift, a tab renders for a role the page then rejects, and the user is
 * bounced to /dashboard — which is exactly the bug this module exists to
 * prevent. Add a route here first, then reference it from both places.
 */

export type AppRole = 'ceo' | 'devadmin' | 'manager' | 'engineer' | 'vendor' | 'client';

/** Every role that can sign in to the internal ERP (excludes portal roles). */
export const INTERNAL_ROLES = ['ceo', 'devadmin', 'manager', 'engineer'] as const;

/** Full access — finance, compliance, settings, everything. */
export const ADMIN_ROLES = ['ceo', 'devadmin'] as const;

/** Commercial + delivery scope: admins plus managers. */
export const MANAGER_ROLES = ['ceo', 'devadmin', 'manager'] as const;

/** Procurement and stock — every internal role, engineers included. */
export const PROCUREMENT_ROLES = INTERNAL_ROLES;

/** Customer portal. */
export const CLIENT_ROLES = ['client'] as const;

/** Vendor portal. */
export const VENDOR_ROLES = ['vendor'] as const;

/**
 * Route → roles permitted to open it.
 *
 * Keys are matched by longest prefix, so `/finance/gl` inherits `/finance`
 * unless it declares its own entry. Every top-level nav href must appear here.
 */
export const ROUTE_ACCESS = {
  // Baseline — every internal role
  '/dashboard': INTERNAL_ROLES,
  '/my-tasks': INTERNAL_ROLES,
  '/me': INTERNAL_ROLES,
  '/leaderboard': INTERNAL_ROLES,
  '/kudos': INTERNAL_ROLES,
  '/activity': INTERNAL_ROLES,

  // Procurement, stock and delivery — managers and engineers
  '/purchase-orders': PROCUREMENT_ROLES,
  '/vendor-bills': PROCUREMENT_ROLES,
  '/inventory': PROCUREMENT_ROLES,
  '/deliveries': PROCUREMENT_ROLES,

  // Commercial — managers and admins only
  '/sales': MANAGER_ROLES,
  '/sales/quotations': MANAGER_ROLES,
  '/sales/proformas': MANAGER_ROLES,
  '/sales/invoices': MANAGER_ROLES,
  '/invoices': MANAGER_ROLES,
  '/quotations': MANAGER_ROLES,
  '/proforma': MANAGER_ROLES,
  '/organizations': MANAGER_ROLES,
  '/customers': MANAGER_ROLES,
  '/vendors': MANAGER_ROLES,
  '/projects': MANAGER_ROLES,
  '/certificates': MANAGER_ROLES,
  '/expenses': MANAGER_ROLES,

  // Finance, compliance and configuration — admins only
  '/finance': ADMIN_ROLES,
  '/gst': ADMIN_ROLES,
  '/payments': ADMIN_ROLES,
  '/bank-reconcile': ADMIN_ROLES,
  '/approvals': ADMIN_ROLES,
  '/settings': ADMIN_ROLES,

  // Portals
  '/portal/customer': CLIENT_ROLES,
  '/portal/vendor': VENDOR_ROLES,
} as const satisfies Record<string, readonly AppRole[]>;

export type ProtectedRoute = keyof typeof ROUTE_ACCESS;

/**
 * Roles allowed on `pathname`, resolved by longest matching prefix.
 * Returns `null` when the route is not access-controlled here.
 */
export function rolesForRoute(pathname: string): readonly AppRole[] | null {
  let best: { len: number; roles: readonly AppRole[] } | null = null;
  for (const [route, roles] of Object.entries(ROUTE_ACCESS) as Array<
    [string, readonly AppRole[]]
  >) {
    const isMatch = pathname === route || pathname.startsWith(`${route}/`);
    if (isMatch && (best === null || route.length > best.len)) {
      best = { len: route.length, roles };
    }
  }
  return best?.roles ?? null;
}

/** True when `role` may open `pathname`. */
export function canAccessRoute(role: AppRole, pathname: string): boolean {
  const roles = rolesForRoute(pathname);
  return roles === null ? true : roles.includes(role);
}

/** Full access: finance, compliance and settings. */
export function isAdmin(role: AppRole): boolean {
  return (ADMIN_ROLES as readonly AppRole[]).includes(role);
}

/** Manager or above — may act on commercial documents and approve work. */
export function isManagerOrAbove(role: AppRole): boolean {
  return (MANAGER_ROLES as readonly AppRole[]).includes(role);
}

/** Any internal staff role (excludes the vendor and client portals). */
export function isInternal(role: AppRole): boolean {
  return (INTERNAL_ROLES as readonly AppRole[]).includes(role);
}
