'use client';

import {
  Building2,
  ChevronRight,
  FileText,
  LayoutDashboard,
  Package,
  Settings,
  ShoppingCart,
  Users,
} from 'lucide-react';
import type * as React from 'react';
import { Logo } from '../business/Logo';
import { cn } from '../cn';
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  Sidebar as SidebarPrimitive,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '../primitives/sidebar';

// ---------------------------------------------------------------------------
// Role definitions
// ---------------------------------------------------------------------------
export type AppRole = 'admin' | 'accountant' | 'manager' | 'viewer';

export interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  /** Roles that can see this item. Omit to show to all. */
  roles?: AppRole[];
  badge?: string | number;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  {
    label: 'Invoices',
    href: '/invoices',
    icon: FileText,
    roles: ['admin', 'accountant', 'manager'],
  },
  {
    label: 'Purchase Orders',
    href: '/purchase-orders',
    icon: ShoppingCart,
    roles: ['admin', 'accountant', 'manager'],
  },
  {
    label: 'Inventory',
    href: '/inventory',
    icon: Package,
    roles: ['admin', 'accountant', 'manager'],
  },
  {
    label: 'Customers',
    href: '/customers',
    icon: Users,
    roles: ['admin', 'accountant', 'manager'],
  },
  {
    label: 'Vendors',
    href: '/vendors',
    icon: Building2,
    roles: ['admin', 'accountant', 'manager'],
  },
  { label: 'Settings', href: '/settings', icon: Settings, roles: ['admin'] },
];

// ---------------------------------------------------------------------------
// Internal nav menu — consumes useSidebar for icon-only collapsed mode
// ---------------------------------------------------------------------------
interface NavMenuProps {
  role?: AppRole;
  currentPath?: string;
  onNavigate?: (href: string) => void;
}

function NavMenu({ role, currentPath = '/', onNavigate }: NavMenuProps) {
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.roles || !role || item.roles.includes(role),
  );

  return (
    <SidebarMenu>
      {visibleItems.map((item) => {
        const isActive = currentPath === item.href || currentPath.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <SidebarMenuItem key={item.href}>
            <SidebarMenuButton
              isActive={isActive}
              onClick={() => onNavigate?.(item.href)}
              aria-current={isActive ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              className={cn(
                isActive &&
                  'bg-[--color-brand-primary] text-white hover:bg-[--color-brand-primary-dark] hover:text-white',
              )}
            >
              <Icon aria-hidden="true" />
              <span>{item.label}</span>
              {item.badge !== undefined && !collapsed && (
                <span className="ml-auto rounded-full bg-brand-primary px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {item.badge}
                </span>
              )}
              {isActive && !collapsed && (
                <ChevronRight className="ml-auto h-3 w-3 opacity-50" aria-hidden="true" />
              )}
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}

// ---------------------------------------------------------------------------
// AppSidebar
// ---------------------------------------------------------------------------
export interface AppSidebarProps {
  /** Current user's role — drives nav item visibility */
  role?: AppRole;
  /** Active path — typically from router (e.g. usePathname()) */
  currentPath?: string;
  /** Called when a nav item is clicked; use to push router */
  onNavigate?: (href: string) => void;
  /** Cookie-derived initial open state (read server-side and passed as prop) */
  defaultOpen?: boolean;
  className?: string;
}

/**
 * AppSidebar — role-aware, collapsible application navigation sidebar.
 *
 * Wraps `primitives/sidebar.tsx` with:
 * - Logo in the header (collapses to icon-only when collapsed)
 * - Role-filtered nav items with brand-color (#10B981) active state
 * - SidebarTrigger for desktop collapse toggle
 * - Mobile Sheet handled automatically by the primitive
 *
 * Pass `currentPath` from the framework router (e.g. Next.js `usePathname()`).
 * Pass `onNavigate` to hook up `router.push`.
 *
 * @example
 * 'use client';
 * const pathname = usePathname();
 * const router = useRouter();
 *
 * <AppSidebar
 *   role={session.user.role}
 *   currentPath={pathname}
 *   onNavigate={(href) => router.push(href)}
 * />
 */
export function AppSidebar({
  role,
  currentPath = '/',
  onNavigate,
  defaultOpen = true,
  className,
}: AppSidebarProps) {
  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <SidebarPrimitive collapsible="icon" className={className}>
        <SidebarHeader className="border-b border-sidebar-border px-2 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="overflow-hidden">
              <Logo width={120} />
            </div>
            <SidebarTrigger className="ml-auto shrink-0" />
          </div>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Navigation</SidebarGroupLabel>
            <NavMenu role={role} currentPath={currentPath} onNavigate={onNavigate} />
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border p-2">
          <p className="truncate px-2 text-[10px] text-sidebar-foreground/40">
            Rapid Circuitry &copy; {new Date().getFullYear()}
          </p>
        </SidebarFooter>
      </SidebarPrimitive>
    </SidebarProvider>
  );
}

export { useSidebar, SidebarProvider };
