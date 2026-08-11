'use client';

import { type AppRole, rolesForRoute } from '@/lib/roles';
import { cn } from '@/lib/utils';
import {
  Activity,
  Award,
  BarChart3,
  Boxes,
  Building2,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Heart,
  Home,
  Landmark,
  LineChart,
  ListTodo,
  Medal,
  Package,
  Receipt,
  ReceiptIndianRupee,
  Settings,
  ShoppingCart,
  Trophy,
  Truck,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Nav items carry no role list of their own — visibility is resolved from
 * ROUTE_ACCESS in lib/roles.ts, the same map the page guards use. That is what
 * keeps a tab from rendering for a role the page would bounce to /dashboard.
 */
const NAV: Array<{
  label: string;
  href: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  // Customer portal — client role only
  { label: 'My Orders', href: '/portal/customer', Icon: Package },
  { label: 'My Projects', href: '/portal/customer/projects', Icon: FolderKanban },

  // ── Everyone (all internal roles) ──────────────────────────────────────────
  { label: 'Dashboard', href: '/dashboard', Icon: Home },
  { label: 'My Tasks', href: '/my-tasks', Icon: ListTodo },
  { label: 'My Profile', href: '/me', Icon: Trophy },
  { label: 'Leaderboard', href: '/leaderboard', Icon: Medal },
  { label: 'Kudos', href: '/kudos', Icon: Heart },
  { label: 'Activity', href: '/activity', Icon: Activity },

  // ── Commercial (manager + admins) ──────────────────────────────────────────
  { label: 'Quotations', href: '/sales/quotations', Icon: FileSpreadsheet },
  { label: 'Proforma', href: '/sales/proformas', Icon: FileSpreadsheet },
  { label: 'Invoices', href: '/sales/invoices', Icon: FileText },
  { label: 'Organizations', href: '/organizations', Icon: Building2 },
  { label: 'Projects', href: '/projects', Icon: FolderKanban },
  { label: 'Certificates', href: '/certificates', Icon: Award },
  { label: 'Expenses', href: '/expenses', Icon: ReceiptIndianRupee },

  // ── Procurement & stock (manager + engineer + admins) ──────────────────────
  { label: 'Purchase Orders', href: '/purchase-orders', Icon: ShoppingCart },
  { label: 'Vendor Bills', href: '/vendor-bills', Icon: Receipt },
  { label: 'Deliveries', href: '/deliveries', Icon: Truck },
  { label: 'Inventory', href: '/inventory', Icon: Boxes },

  // ── Finance, compliance & configuration (admins only) ──────────────────────
  { label: 'Financials', href: '/finance', Icon: LineChart },
  { label: 'Payments', href: '/payments', Icon: CreditCard },
  { label: 'GST', href: '/gst', Icon: BarChart3 },
  { label: 'Bank Reconciliation', href: '/bank-reconcile', Icon: Landmark },
  { label: 'Approvals', href: '/approvals', Icon: ClipboardCheck },
  { label: 'Settings', href: '/settings', Icon: Settings },
];

interface SidebarNavLinksProps {
  role: AppRole;
}

export function SidebarNavLinks({ role }: SidebarNavLinksProps) {
  const pathname = usePathname();
  const items = NAV.filter((i) => rolesForRoute(i.href)?.includes(role) ?? false);

  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => {
        const isActive =
          item.href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(item.href);
        const { Icon } = item;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              className={cn(
                'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150',
                isActive
                  ? 'bg-emerald-500/12 text-emerald-300'
                  : 'text-sidebar-muted hover:bg-white/5 hover:text-white',
              )}
              aria-current={isActive ? 'page' : undefined}
            >
              {isActive && (
                <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-emerald-400" />
              )}
              <Icon
                className={cn(
                  'size-[18px] shrink-0 transition-colors',
                  isActive ? 'text-emerald-400' : 'text-sidebar-muted/70 group-hover:text-white',
                )}
              />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
