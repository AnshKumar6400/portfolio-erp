import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import {
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES, isManagerOrAbove } from '@/lib/roles';
import { listProjects } from '@/server/queries/projects';
import { FolderKanban, Plus } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Projects' };

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  draft: 'secondary',
  active: 'info',
  on_hold: 'warning',
  completed: 'success',
  cancelled: 'destructive',
};

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  active: 'Active',
  on_hold: 'On hold',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const TYPE_LABEL: Record<string, string> = {
  design: 'PCB Design',
  ems: 'EMS',
  consulting: 'IoT Consulting',
};

const PAGE_SIZE = 25;
const PROJECT_STATUSES = ['draft', 'active', 'on_hold', 'completed', 'cancelled'] as const;

function projectsHref({ q, status, page }: { q?: string; status?: string; page?: number }) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (status) params.set('status', status);
  if (page && page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `/projects?${query}` : '/projects';
}

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;

  const params = await searchParams;
  const query = params.q?.trim() ?? '';
  const status: (typeof PROJECT_STATUSES)[number] | '' = PROJECT_STATUSES.includes(
    params.status as (typeof PROJECT_STATUSES)[number],
  )
    ? (params.status as (typeof PROJECT_STATUSES)[number])
    : '';
  const requestedPage = Number.parseInt(params.page ?? '1', 10);
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const canCreate = isManagerOrAbove(session.user.role);
  let rows: Awaited<ReturnType<typeof listProjects>>['rows'] = [];
  let total = 0;
  let loadError = false;
  if (orgId) {
    try {
      const result = await listProjects(orgId, {
        search: query,
        status: status || undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      rows = result.rows;
      total = result.total;
    } catch {
      loadError = true;
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Project management"
        title="Projects"
        description="Track design, EMS and consulting projects — and share live progress with clients."
        actions={
          canCreate ? (
            <Link href="/projects/new">
              <Button>
                <Plus className="size-4" />
                New Project
              </Button>
            </Link>
          ) : undefined
        }
      />

      {loadError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          Could not load projects. Database may not be connected.
        </div>
      )}

      <form className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4" method="get">
        <div className="min-w-52 flex-1 space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="project-search">
            Search projects
          </label>
          <input
            id="project-search"
            name="q"
            defaultValue={query}
            placeholder="Name or project code"
            className="h-9 w-full rounded-md border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="project-status">
            Status
          </label>
          <select
            id="project-status"
            name="status"
            defaultValue={status}
            className="h-9 rounded-md border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">All statuses</option>
            {PROJECT_STATUSES.map((item) => (
              <option key={item} value={item}>
                {STATUS_LABEL[item]}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline">
          Apply filters
        </Button>
      </form>

      {rows.length === 0 && !loadError ? (
        <EmptyState
          icon={<FolderKanban />}
          title="No projects yet"
          description="Create your first project to start tracking milestones and sharing progress with clients."
          action={
            canCreate ? (
              <Link href="/projects/new">
                <Button variant="outline" size="sm">
                  <Plus className="size-4" />
                  New Project
                </Button>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="w-48">Progress</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Portal</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">
                    <Link href={`/projects/${r.id}`} className="text-primary hover:underline">
                      {r.code}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/projects/${r.id}`}
                      className="font-medium text-foreground hover:underline"
                    >
                      {r.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {r.organizationName ?? '—'}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {TYPE_LABEL[r.type] ?? r.type}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${r.percentComplete}%` }}
                        />
                      </div>
                      <span className="text-xs font-medium tabular-nums text-muted-foreground">
                        {r.percentComplete}%
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[r.status] ?? 'secondary'}>
                      {STATUS_LABEL[r.status] ?? r.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {r.clientVisible ? (
                      <Badge variant="success">Published</Badge>
                    ) : (
                      <Badge variant="outline">Internal</Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableCard>
      )}
      {!loadError && total > PAGE_SIZE && (
        <nav
          aria-label="Project list pages"
          className="flex items-center justify-between gap-3 text-sm"
        >
          <p className="text-muted-foreground">
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}{' '}
            projects
          </p>
          <div className="flex gap-2">
            {page > 1 && (
              <Link href={projectsHref({ q: query, status, page: page - 1 })}>
                <Button variant="outline" size="sm">
                  Previous
                </Button>
              </Link>
            )}
            {page * PAGE_SIZE < total && (
              <Link href={projectsHref({ q: query, status, page: page + 1 })}>
                <Button variant="outline" size="sm">
                  Next
                </Button>
              </Link>
            )}
          </div>
        </nav>
      )}
    </div>
  );
}
