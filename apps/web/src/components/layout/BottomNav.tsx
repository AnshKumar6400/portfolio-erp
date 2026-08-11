'use client';

import { type AppRole, rolesForRoute } from '@/lib/roles';
import { cn } from '@/lib/utils';
import {
  Boxes,
  Building2,
  FileText,
  FolderKanban,
  Home,
  LineChart,
  ListTodo,
  Package,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

// Visibility comes from ROUTE_ACCESS (lib/roles.ts) — never a local role list,
// so this bar can't offer a destination the page would reject.
const ITEMS: Array<{
  label: string;
  href: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { label: 'Home', href: '/dashboard', Icon: Home },
  { label: 'Tasks', href: '/my-tasks', Icon: ListTodo },
  { label: 'Inventory', href: '/inventory', Icon: Boxes },
  { label: 'Invoices', href: '/sales/invoices', Icon: FileText },
  { label: 'Orgs', href: '/organizations', Icon: Building2 },
  { label: 'Projects', href: '/projects', Icon: FolderKanban },
  { label: 'Finance', href: '/finance', Icon: LineChart },
  { label: 'Orders', href: '/portal/customer', Icon: Package },
  { label: 'Projects', href: '/portal/customer/projects', Icon: FolderKanban },
];

/**
 * Fixed bottom navigation for small screens — quick access to the primary
 * destinations for the current role. The hamburger drawer still provides the
 * full nav. Hidden on lg+ (the dark sidebar takes over there).
 */
export function BottomNav({ role }: { role: AppRole }) {
  const pathname = usePathname();
  const items = ITEMS.filter((i) => rolesForRoute(i.href)?.includes(role) ?? false).slice(0, 5);
  if (items.length === 0) return null;

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-stretch border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      {items.map(({ label, href, Icon }) => {
        const active =
          href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
              active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="size-5" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
