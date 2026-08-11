import {
  ProjectTimeline,
  TimelineSummary,
  getTimelineStatus,
} from '@/components/portal/ProjectTimeline';
import { MilestoneGantt } from '@/components/projects/MilestoneGantt';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { auth } from '@/lib/auth';
import { getVerifiedCustomerPortalContact } from '@/lib/customer-portal';
import { type ClientProjectView, getClientProjects } from '@/server/queries/projects';
import { FolderKanban } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'My Projects — Rapid Circuitry' };

const KIND_LABEL: Record<string, string> = {
  gerber: 'PCB / Gerber',
  step: '3D model',
  glb: '3D model',
  kicad: 'KiCad',
  pdf: 'Document',
  image: 'Image',
  document: 'File',
};

function fmt(d: Date | null): string {
  return d
    ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '';
}

export default async function ClientProjectsPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  if (session.user.role !== 'client') {
    redirect('/dashboard');
  }

  const contact = await getVerifiedCustomerPortalContact(session.user);
  if (!contact) {
    return <div className="py-16 text-center text-muted-foreground">No email on account.</div>;
  }

  let projects: ClientProjectView[] = [];
  try {
    projects = await getClientProjects(contact.organizationId, contact.orgId);
  } catch {
    projects = [];
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-primary">Client portal</p>
        <h1 className="text-2xl font-bold tracking-tight">My Projects</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Live status of your engagements with Rapid Circuitry — milestones, deliverables and the
          latest updates, all in one place.
        </p>
      </header>

      {projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban />}
          title="No projects yet"
          description="When a project is shared with you it will appear here."
          action={
            <a
              href="mailto:accounts@rapidcircuitry.com"
              className="text-sm font-semibold text-primary hover:underline"
            >
              Questions? Contact accounts@rapidcircuitry.com
            </a>
          }
        />
      ) : (
        <div className="space-y-6">
          {projects.map((p) => {
            const status = getTimelineStatus(p.milestones);
            return (
              <Card key={p.id} className="overflow-hidden">
                <div className="border-b border-border px-6 py-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-3">
                      <div>
                        <h2 className="text-lg font-semibold tracking-tight">{p.name}</h2>
                        {p.description && (
                          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                            {p.description}
                          </p>
                        )}
                      </div>
                      <TimelineSummary status={status} />
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-3xl font-bold tabular-nums tracking-tight">
                        {p.percentComplete}
                        <span className="text-xl text-muted-foreground">%</span>
                      </p>
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        complete
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${p.percentComplete}%` }}
                    />
                  </div>
                </div>

                {p.milestones.length > 0 && (
                  <div className="border-b border-border px-6 py-5">
                    <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Schedule
                    </h3>
                    <MilestoneGantt milestones={p.milestones.filter((m) => m.clientVisible)} />
                  </div>
                )}

                <div className="grid grid-cols-1 gap-6 px-6 py-5 md:grid-cols-2">
                  {/* Timeline */}
                  <div>
                    <h3 className="mb-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Milestones
                    </h3>
                    <ProjectTimeline milestones={p.milestones} updates={p.updates} />
                  </div>

                  {/* Deliverables + updates */}
                  <div className="space-y-6">
                    <div>
                      <h3 className="mb-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Deliverables
                      </h3>
                      {p.deliverables.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No files shared yet.</p>
                      ) : (
                        <ul className="space-y-2">
                          {p.deliverables.map((d) => (
                            <li key={d.id}>
                              <Link
                                href={`/portal/customer/deliverables/${d.id}`}
                                className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-card px-3 py-2.5 transition-colors hover:border-primary/40 hover:bg-accent"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-foreground">
                                    {d.title}
                                  </p>
                                  <p className="text-xs text-muted-foreground">
                                    {KIND_LABEL[d.kind] ?? d.kind}
                                  </p>
                                </div>
                                <span className="shrink-0 text-xs font-semibold text-primary">
                                  View
                                </span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {p.updates.length > 0 && (
                      <div>
                        <h3 className="mb-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Recent updates
                        </h3>
                        <ul className="space-y-3">
                          {p.updates.slice(0, 4).map((u) => (
                            <li key={u.id} className="flex items-start gap-3">
                              <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-foreground">{u.title}</p>
                                {u.body && (
                                  <p className="text-xs text-muted-foreground">{u.body}</p>
                                )}
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  {fmt(u.createdAt)}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
