import { DeliverableActions } from '@/components/projects/DeliverableActions';
import { DeliverableUploader } from '@/components/projects/DeliverableUploader';
import { MilestoneGantt } from '@/components/projects/MilestoneGantt';
import { MilestoneManager } from '@/components/projects/MilestoneManager';
import { ProjectClientControls } from '@/components/projects/ProjectClientControls';
import { ProjectComponents } from '@/components/projects/ProjectComponents';
import { ProjectTabs } from '@/components/projects/ProjectTabs';
import { NudgeStaleButton } from '@/components/tasks/NudgeStaleButton';
import { ProjectTasksView } from '@/components/tasks/ProjectTasksView';
import { RequestStatusUpdate } from '@/components/tasks/RequestStatusUpdate';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { requireRole } from '@/lib/auth';
import { env } from '@/lib/env';
import { generateProjectShareToken } from '@/lib/project-share-token';
import { MANAGER_ROLES, isInternal, isManagerOrAbove } from '@/lib/roles';
import { cn } from '@/lib/utils';
import {
  getProjectBom,
  getProjectEbom,
  getProjectMaterialsLedger,
  listBomItemOptions,
} from '@/server/queries/project-bom';
import { getProjectDetail } from '@/server/queries/projects';
import { getOrgEmployees, listTaskDependencies, listTasksByProject } from '@/server/queries/tasks';
import { CheckCircle2, ChevronLeft, Cpu, FileText, Megaphone, Share2 } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

export const metadata = { title: 'Project' };

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

const TYPE_LABEL: Record<string, string> = {
  design: 'PCB Design',
  ems: 'EMS / Manufacturing',
  consulting: 'IoT Consulting',
};

const MS_VARIANT: Record<string, BadgeVariant> = {
  completed: 'success',
  in_progress: 'info',
  blocked: 'destructive',
  planned: 'secondary',
};

const MS_LABEL: Record<string, string> = {
  completed: 'Completed',
  in_progress: 'In progress',
  blocked: 'Blocked',
  planned: 'Planned',
};

const DELIVERABLE_VARIANT: Record<string, BadgeVariant> = {
  published: 'success',
};

function fmtDate(d: Date | null): string {
  return d
    ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '';
}

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  const { id } = await params;
  const project = await getProjectDetail(id, orgId);
  if (!project) notFound();

  const tasks = await listTasksByProject(id, orgId);
  const dependencies = await listTaskDependencies(id, orgId);
  const canWrite = isManagerOrAbove(session.user.role);
  const canManageTasks = isManagerOrAbove(session.user.role);
  const employees = canManageTasks ? await getOrgEmployees(orgId) : [];

  // Components / BOM (Phase 1a) — editors are ceo/pm/engineer; others read-only.
  const canEditBom = isInternal(session.user.role);
  const bom = await getProjectBom(id, orgId);
  const bomItems = canEditBom ? await listBomItemOptions(orgId) : [];
  const materialsLedger = await getProjectMaterialsLedger(id, orgId);
  const ebom = await getProjectEbom(id, orgId);

  // Public no-login progress link (only when a client org is linked and a
  // trusted https origin is configured).
  const appUrl = env.NEXT_PUBLIC_APP_URL ?? '';
  const shareUrl =
    project.organizationId && /^https?:\/\//i.test(appUrl)
      ? `${appUrl}/share/${generateProjectShareToken(project.id, orgId)}`
      : null;

  const overview = (
    <div className="space-y-6">
      {project.description && (
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            About this project
          </p>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
            {project.description}
          </p>
        </Card>
      )}

      {canWrite && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Share2 className="size-4 text-muted-foreground" />
            Sharing
          </h2>
          <ProjectClientControls
            projectId={project.id}
            clientVisible={project.clientVisible}
            hasOrganization={Boolean(project.organizationId)}
            organizationName={project.organizationName}
            recipientName={project.recipientName}
            recipientEmail={project.recipientEmail}
            shareUrl={shareUrl}
          />
        </section>
      )}

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <Megaphone className="size-4 text-muted-foreground" />
          Updates
        </h2>
        {project.updates.length === 0 ? (
          <Card className="p-5 text-sm text-muted-foreground">No updates posted yet.</Card>
        ) : (
          <ol className="space-y-3">
            {project.updates.map((u) => (
              <li key={u.id} className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
                <div className="flex items-start gap-3">
                  <span className="mt-1 size-2 shrink-0 rounded-full bg-primary" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">{u.title}</p>
                    {u.body && <p className="mt-0.5 text-sm text-muted-foreground">{u.body}</p>}
                    <p className="mt-1.5 text-xs text-muted-foreground">{fmtDate(u.createdAt)}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );

  const tasksTab = (
    <section className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Tasks</h2>
          <p className="text-sm text-muted-foreground">
            Internal work items for this project. Not shown in the client portal.
          </p>
        </div>
        {canManageTasks && employees.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <NudgeStaleButton projectId={project.id} />
            <RequestStatusUpdate projectId={project.id} employees={employees} />
          </div>
        )}
      </div>
      <ProjectTasksView
        projectId={project.id}
        tasks={tasks}
        isCeo={session.user.role === 'ceo'}
        employees={employees}
        milestones={project.milestones}
        dependencies={dependencies}
        canManage={canManageTasks}
        currentUserId={session.user.id}
      />
    </section>
  );

  const milestonesTab = (
    <div className="space-y-6">
      {project.milestones.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold tracking-tight">Schedule</h2>
          <MilestoneGantt milestones={project.milestones} interactive />
        </section>
      )}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold tracking-tight">Milestones</h2>
        {canWrite ? (
          <MilestoneManager
            projectId={project.id}
            milestones={project.milestones}
            tasks={tasks.map((t) => ({
              id: t.id,
              title: t.title,
              status: t.status,
              milestoneId: t.milestoneId,
            }))}
            canAssignTasks={canManageTasks}
          />
        ) : (
          <ReadOnlyMilestones milestones={project.milestones} />
        )}
      </section>
    </div>
  );

  const files = (
    <div className="space-y-6">
      <section className="space-y-4">
        <h2 className="text-lg font-semibold tracking-tight">Deliverables</h2>
        {project.deliverables.length === 0 ? (
          <EmptyState
            icon={<FileText />}
            title="No deliverables yet"
            description="Upload Gerbers, 3D models, schematics or documents — then publish them to share with the client."
          />
        ) : (
          <Card className="divide-y divide-border">
            {project.deliverables.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                  <FileText className="size-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{d.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{d.fileName}</p>
                </div>
                <Badge variant="outline" className="uppercase">
                  {d.kind}
                </Badge>
                <Badge variant={DELIVERABLE_VARIANT[d.status] ?? 'secondary'}>{d.status}</Badge>
                {canWrite && <DeliverableActions id={d.id} status={d.status} />}
              </div>
            ))}
          </Card>
        )}
        {canWrite && (
          <DeliverableUploader
            projectId={project.id}
            milestones={project.milestones.map((m) => ({ id: m.id, name: m.name }))}
          />
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Cpu className="size-4 text-muted-foreground" />
            Components
          </h2>
          <p className="text-sm text-muted-foreground">
            Inventory items that make up this project. Internal only — not shown in the client
            portal.
          </p>
        </div>
        <ProjectComponents
          projectId={project.id}
          bom={bom}
          ebom={ebom}
          items={bomItems}
          canEdit={canEditBom}
          ledger={materialsLedger}
        />
      </section>
    </div>
  );

  return (
    <div className="space-y-6">
      <Link
        href="/projects"
        className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Projects
      </Link>

      {/* Header card */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 p-6">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono">
                {project.code}
              </Badge>
              <Badge variant="secondary">{TYPE_LABEL[project.type] ?? project.type}</Badge>
              {project.clientVisible ? (
                <Badge variant="success">Client portal live</Badge>
              ) : (
                <Badge variant="outline">Internal</Badge>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{project.name}</h1>
            {project.organizationName && (
              <p className="text-sm text-muted-foreground">{project.organizationName}</p>
            )}
          </div>
          <div className="shrink-0 text-right">
            <p className="text-4xl font-bold tabular-nums tracking-tight text-foreground">
              {project.percentComplete}
              <span className="text-2xl text-muted-foreground">%</span>
            </p>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              complete
            </p>
          </div>
        </div>
        <div className="h-1.5 w-full bg-muted">
          <div
            className="h-full rounded-r-full bg-primary transition-all"
            style={{ width: `${project.percentComplete}%` }}
          />
        </div>
      </Card>

      <ProjectTabs
        initial="tasks"
        overview={overview}
        tasks={tasksTab}
        milestones={milestonesTab}
        files={files}
      />
    </div>
  );
}

function ReadOnlyMilestones({
  milestones,
}: {
  milestones: Array<{ id: string; name: string; status: string }>;
}) {
  if (milestones.length === 0) {
    return (
      <EmptyState
        icon={<CheckCircle2 />}
        title="No milestones yet"
        description="Milestones for this project haven't been set up."
      />
    );
  }
  return (
    <ol className="relative space-y-5 border-l border-border pl-6">
      {milestones.map((m) => {
        const done = m.status === 'completed';
        return (
          <li key={m.id} className="relative">
            <span
              className={cn(
                'absolute -left-[31px] top-0.5 flex size-4 items-center justify-center rounded-full border-2',
                done
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-muted-foreground/40 bg-background',
              )}
            >
              {done && <CheckCircle2 className="size-3" />}
            </span>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-foreground">{m.name}</p>
              <Badge variant={MS_VARIANT[m.status] ?? 'secondary'}>
                {MS_LABEL[m.status] ?? m.status}
              </Badge>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
