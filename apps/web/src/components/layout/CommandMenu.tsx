'use client';

import { type AppRole, rolesForRoute } from '@/lib/roles';
import type { SearchResult } from '@/server/actions/search';
import { searchEntities } from '@/server/actions/search';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@rapidcircuitry/ui';
import {
  BarChart3,
  Boxes,
  Building2,
  ClipboardCheck,
  CreditCard,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  FolderPlus,
  Home,
  Landmark,
  LineChart,
  type LucideIcon,
  Package,
  Plus,
  Receipt,
  Search,
  Settings,
  ShoppingCart,
  Truck,
  UserPlus,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';

interface Cmd {
  label: string;
  href: string;
  Icon: LucideIcon;
  keywords?: string;
}

// Navigate-to commands (mirror the sidebar surface, role-filtered).
const GO: Cmd[] = [
  { label: 'Dashboard', href: '/dashboard', Icon: Home },
  {
    label: 'Quotations',
    href: '/sales/quotations',
    Icon: FileSpreadsheet,
  },
  {
    label: 'Proforma invoices',
    href: '/sales/proformas',
    Icon: FileSpreadsheet,
  },
  { label: 'Invoices', href: '/sales/invoices', Icon: FileText },
  {
    label: 'Organizations',
    href: '/organizations',
    Icon: Building2,
    keywords: 'customers vendors clients',
  },
  { label: 'Projects', href: '/projects', Icon: FolderKanban },
  {
    label: 'Financials',
    href: '/finance',
    Icon: LineChart,
    keywords: 'finance pnl profit loss cash flow report dso runway gst ebitda',
  },
  {
    label: 'Purchase orders',
    href: '/purchase-orders',
    Icon: ShoppingCart,
    keywords: 'po procurement',
  },
  { label: 'Vendor bills', href: '/vendor-bills', Icon: Receipt },
  { label: 'Deliveries', href: '/deliveries', Icon: Truck },
  { label: 'Inventory', href: '/inventory', Icon: Boxes, keywords: 'stock items' },
  { label: 'Payments', href: '/payments', Icon: CreditCard },
  { label: 'GST', href: '/gst', Icon: BarChart3, keywords: 'tax compliance gstr' },
  {
    label: 'Bank reconciliation',
    href: '/bank-reconcile',
    Icon: Landmark,
  },
  { label: 'Approvals', href: '/approvals', Icon: ClipboardCheck },
  { label: 'My orders', href: '/portal/customer', Icon: Package },
  {
    label: 'My projects',
    href: '/portal/customer/projects',
    Icon: FolderKanban,
  },
  { label: 'Settings', href: '/settings', Icon: Settings },
];

// Create-new quick actions.
const CREATE: Cmd[] = [
  {
    label: 'New quotation',
    href: '/sales/quotations/new',
    Icon: FilePlus2,
  },
  {
    label: 'New proforma invoice',
    href: '/sales/proformas/new',
    Icon: FilePlus2,
  },
  { label: 'New invoice', href: '/sales/invoices/new', Icon: FilePlus2 },
  {
    label: 'New organization',
    href: '/organizations/new',
    Icon: UserPlus,
    keywords: 'customer vendor client',
  },
  { label: 'New project', href: '/projects/new', Icon: FolderPlus },
  { label: 'New purchase order', href: '/purchase-orders/new', Icon: Plus },
  { label: 'New vendor bill', href: '/vendor-bills/new', Icon: Plus },
  { label: 'Record a payment', href: '/payments/new', Icon: Plus },
  { label: 'New delivery', href: '/deliveries/new', Icon: Plus },
];

const KIND_ICON: Record<SearchResult['kind'], LucideIcon> = {
  project: FolderKanban,
  org: Building2,
  invoice: FileText,
  item: Boxes,
  task: ClipboardCheck,
};

export function CommandMenu({ role }: { role: AppRole }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [, startTransition] = useTransition();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const handleQuery = useCallback((value: string) => {
    setQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (value.trim().length < 2) {
      setResults([]);
      return;
    }
    debounceRef.current = setTimeout(() => {
      startTransition(async () => {
        const res = await searchEntities(value);
        setResults(res);
      });
    }, 300);
  }, []);

  const nav = useCallback(
    (href: string) => {
      setOpen(false);
      setQuery('');
      setResults([]);
      router.push(href);
    },
    [router],
  );

  const goItems = GO.filter((c) => rolesForRoute(c.href)?.includes(role) ?? false);
  const createItems = CREATE.filter((c) => rolesForRoute(c.href)?.includes(role) ?? false);
  // While actively searching, show only server results; otherwise show the
  // static quick-action groups (which cmdk no longer filters, see shouldFilter).
  const searching = query.trim().length >= 2;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search and quick actions"
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-background px-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:w-56 sm:justify-between"
      >
        <span className="flex items-center gap-2">
          <Search className="size-4" />
          <span className="hidden sm:inline">Search or jump to…</span>
        </span>
        <kbd className="hidden items-center gap-0.5 rounded border border-border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground sm:inline-flex">
          ⌘K
        </kbd>
      </button>

      <CommandDialog
        open={open}
        // Search is performed server-side (searchEntities); disable cmdk's
        // built-in client filter so it doesn't re-filter and hide valid server
        // results whose visible text doesn't contain the raw query (e.g. matched
        // by GSTIN/email). Static Create/Go groups are gated below instead.
        shouldFilter={false}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) {
            setQuery('');
            setResults([]);
          }
        }}
      >
        <CommandInput
          placeholder="Search pages and actions…"
          value={query}
          onValueChange={handleQuery}
        />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>

          {results.length > 0 && (
            <>
              <CommandGroup heading="Results">
                {results.map((r) => {
                  const Icon = KIND_ICON[r.kind];
                  return (
                    <CommandItem key={r.id} onSelect={() => nav(r.href)}>
                      <Icon className="mr-2 size-4 shrink-0 text-muted-foreground" />
                      <span className="flex-1 truncate">{r.label}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{r.sub}</span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
              <CommandSeparator />
            </>
          )}

          {!searching && createItems.length > 0 && (
            <CommandGroup heading="Create">
              {createItems.map((c) => (
                <CommandItem
                  key={c.href}
                  value={`create ${c.label} ${c.keywords ?? ''}`}
                  onSelect={() => nav(c.href)}
                >
                  <c.Icon />
                  <span>{c.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {!searching && createItems.length > 0 && goItems.length > 0 && <CommandSeparator />}
          {!searching && goItems.length > 0 && (
            <CommandGroup heading="Go to">
              {goItems.map((c) => (
                <CommandItem
                  key={c.href}
                  value={`go ${c.label} ${c.keywords ?? ''}`}
                  onSelect={() => nav(c.href)}
                >
                  <c.Icon />
                  <span>{c.label}</span>
                  <CommandShortcut>↵</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}
