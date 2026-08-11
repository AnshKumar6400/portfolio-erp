import type * as React from 'react';
import type { AppRole } from './Sidebar';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface RoleGateProps {
  /** Role(s) that are allowed to see the children */
  allowedRoles: AppRole | AppRole[];
  /** Current user's role */
  userRole?: AppRole;
  /**
   * Rendered when the user does not have the required role.
   * Defaults to null (renders nothing).
   */
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

// ---------------------------------------------------------------------------
// Pure helper — no side effects
// ---------------------------------------------------------------------------
function hasAccess(userRole: AppRole | undefined, allowedRoles: AppRole | AppRole[]): boolean {
  if (!userRole) return false;
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  return roles.includes(userRole);
}

// ---------------------------------------------------------------------------
// RoleGate
// ---------------------------------------------------------------------------
/**
 * RoleGate — Server-Component-friendly RBAC guard.
 *
 * Renders `children` only when `userRole` is present in `allowedRoles`.
 * Otherwise renders `fallback` (default: null). No client JS required.
 *
 * @example
 * // Single role
 * <RoleGate allowedRoles="admin" userRole={session.user.role}>
 *   <AdminPanel />
 * </RoleGate>
 *
 * // Multiple roles
 * <RoleGate allowedRoles={['admin', 'accountant']} userRole={session.user.role}>
 *   <InvoiceEditor />
 * </RoleGate>
 *
 * // Custom fallback
 * <RoleGate
 *   allowedRoles="admin"
 *   userRole={session.user.role}
 *   fallback={<p>You do not have permission to view this section.</p>}
 * >
 *   <AdminPanel />
 * </RoleGate>
 */
export function RoleGate({
  allowedRoles,
  userRole,
  fallback = null,
  children,
}: RoleGateProps): React.ReactNode {
  if (!hasAccess(userRole, allowedRoles)) {
    return fallback;
  }
  return children;
}

// ---------------------------------------------------------------------------
// useRoleAccess — client hook companion
// ---------------------------------------------------------------------------
/**
 * useRoleAccess — returns true when the user has access to the given role(s).
 * Use in client components to conditionally render UI elements.
 *
 * @example
 * const canEditInvoice = useRoleAccess({ allowedRoles: ['admin', 'accountant'], userRole });
 */
export function useRoleAccess({
  allowedRoles,
  userRole,
}: Pick<RoleGateProps, 'allowedRoles' | 'userRole'>): boolean {
  return hasAccess(userRole, allowedRoles);
}
