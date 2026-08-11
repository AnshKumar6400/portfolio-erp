import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { requireRole } from '@/lib/auth';
import { INTERNAL_ROLES } from '@/lib/roles';
import { type CompletedActivityRow, listCompletedActivity } from '@/server/queries/tasks';
import { CheckCircle2, User } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Activity' };

const DAY_FMT = new Intl.DateTimeFormat('en-IN', {
  weekday: 'long',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const TIME_FMT = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit' });

function dayKey(d: Date): string {
  return new Date(d).toDateString();
}

export default async function ActivityPage() {
  const session = await requireRole(INTERNAL_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  let rows: CompletedActivityRow[] = [];
  let loadError = false;
  try {
    rows = await listCompletedActivity(orgId, 30);
  } catch {
    loadError = true;
  }

  // Group by day (newest first; rows already sorted desc).
  const groups: { key: string; label: string; rows: CompletedActivityRow[] }[] = [];
  const todayKey = new Date().toDateString();
  for (const r of rows) {
    const k = dayKey(r.completedAt);
    let g = groups.find((x) => x.key === k);
    if (!g) {
      g = { key: k, label: k === todayKey ? 'Today' : DAY_FMT.format(r.completedAt), rows: [] };
      groups.push(g);
    }
    g.rows.push(r);
  }

  const todayCount = groups.find((g) => g.key === todayKey)?.rows.length ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Team"
        title="Activity"
        description="Tasks completed across every project — who did what, and when."
      />

      {!loadError && (
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
              <CheckCircle2 className="size-5" />
            </span>
            <div>
              <p className="text-2xl font-bold tabular-nums">{todayCount}</p>
              <p className="text-xs text-muted-foreground">completed today</p>
            </div>
          </CardContent>
        </Card>
      )}

      {loadError ? (
        <p className="text-sm text-muted-foreground">
          Could not load activity. The database may not be connected.
        </p>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 />}
          title="No completed tasks yet"
          description="Completed tasks from the last 30 days will appear here, grouped by day."
        />
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.key} className="space-y-2">
              <h2 className="text-sm font-semibold text-muted-foreground">
                {g.label} <span className="font-normal">· {g.rows.length}</span>
              </h2>
              <Card>
                <CardContent className="divide-y p-0">
                  {g.rows.map((r) => (
                    <div key={r.id} className="flex items-center gap-3 px-4 py-3">
                      <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{r.title}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {r.projectId ? (
                            <Link href={`/projects/${r.projectId}`} className="hover:underline">
                              {r.projectCode ? `${r.projectCode} · ` : ''}
                              {r.projectName ?? 'Project'}
                            </Link>
                          ) : (
                            'No project'
                          )}
                        </p>
                      </div>
                      <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                        <User className="size-3" />
                        {r.completedByName ?? 'Unknown'}
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {TIME_FMT.format(r.completedAt)}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
