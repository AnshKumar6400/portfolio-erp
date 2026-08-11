import { auth } from '@/lib/auth';
import type { AppRole } from '@/lib/auth';

interface RoleGateProps {
  allowed: ReadonlyArray<AppRole>;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Server-only component: renders `children` only if user role is in `allowed`.
 * Pair with `requireRole` in server actions for write paths.
 */
export async function RoleGate({ allowed, fallback = null, children }: RoleGateProps) {
  const session = await auth();
  const role = session?.user?.role;
  if (!role || !allowed.includes(role)) return <>{fallback}</>;
  return <>{children}</>;
}
