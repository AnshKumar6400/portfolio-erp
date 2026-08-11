import { OrganizationsTable } from '@/components/masters/OrganizationsTable';
import { Button, EmptyState, PageHeader } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES } from '@/lib/roles';
import { listOrganizations } from '@/server/queries/organizations';
import { Building2, Plus } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Organizations' };

interface PageProps {
  searchParams: Promise<{ role?: string; inactive?: string }>;
}

export default async function OrganizationsPage({ searchParams }: PageProps) {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  const params = await searchParams;
  const roleFilter =
    params.role === 'customer' ? 'customer' : params.role === 'supplier' ? 'supplier' : undefined;
  const showInactive = params.inactive === '1';

  // Load the full filtered set; sorting, search and export happen client-side.
  const organizations = await listOrganizations({
    orgId,
    role: roleFilter,
    search: '',
    includeInactive: showInactive,
  });

  // Build a /organizations href that preserves filters, applying overrides.
  const hrefWith = (overrides: { role?: string | null; inactive?: boolean }) => {
    const sp = new URLSearchParams();
    const role = overrides.role === undefined ? roleFilter : overrides.role;
    if (role) sp.set('role', role);
    const inactive = overrides.inactive === undefined ? showInactive : overrides.inactive;
    if (inactive) sp.set('inactive', '1');
    const qs = sp.toString();
    return qs ? `/organizations?${qs}` : '/organizations';
  };

  const pill = (active: boolean) =>
    `rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
      active
        ? 'bg-primary text-primary-foreground'
        : 'border bg-card text-muted-foreground hover:bg-accent'
    }`;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Masters"
        title="Organizations"
        description="Customers and vendors — your unified legal entity master."
        actions={
          <Button asChild>
            <Link href="/organizations/new">
              <Plus className="size-4" />
              New organization
            </Link>
          </Button>
        }
      />

      {/* Role + status filters (server-side).
          prefetch={false} — these only change the query string on the same
          /organizations path; without it the App Router serves a prefetched
          (stale) RSC payload and the list appears not to update on toggle. */}
      <div className="flex flex-wrap items-center gap-2">
        <Link href={hrefWith({ role: null })} className={pill(!roleFilter)} prefetch={false}>
          All
        </Link>
        <Link
          href={hrefWith({ role: 'customer' })}
          className={pill(roleFilter === 'customer')}
          prefetch={false}
        >
          Customers
        </Link>
        <Link
          href={hrefWith({ role: 'supplier' })}
          className={pill(roleFilter === 'supplier')}
          prefetch={false}
        >
          Vendors
        </Link>
        <span className="mx-1 hidden h-5 w-px bg-border lg:inline-block" />
        <Link
          href={hrefWith({ inactive: !showInactive })}
          className={pill(showInactive)}
          prefetch={false}
        >
          {showInactive ? 'Showing inactive' : 'Show inactive'}
        </Link>
      </div>

      {organizations.length === 0 ? (
        <EmptyState
          icon={<Building2 />}
          title="No organizations yet"
          description="Create your first customer or vendor to start building your entity master."
          action={
            <Button asChild>
              <Link href="/organizations/new">
                <Plus className="size-4" />
                New organization
              </Link>
            </Button>
          }
        />
      ) : (
        <OrganizationsTable organizations={organizations} />
      )}
    </div>
  );
}
