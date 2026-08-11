import { verifyProjectShareToken } from '@/lib/project-share-token';
import { getClientProjectById } from '@/server/queries/projects';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Project progress — Rapid Circuitry' };

const MILESTONE_DOT: Record<string, string> = {
  completed: 'bg-emerald-500 border-emerald-500',
  in_progress: 'bg-blue-500 border-blue-500',
  blocked: 'bg-red-500 border-red-500',
  planned: 'bg-transparent border-slate-300',
};

const MILESTONE_LABEL: Record<string, string> = {
  completed: 'Completed',
  in_progress: 'In progress',
  blocked: 'On hold',
  planned: 'Upcoming',
};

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

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-slate-100 text-slate-900">
      <header className="bg-slate-900 px-6 py-4">
        <div className="mx-auto flex max-w-3xl items-center">
          <div className="text-lg font-extrabold tracking-wide">
            <span className="text-white">RAPID</span>
            <span className="text-emerald-500">CIRCUITRY</span>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">{children}</main>
    </div>
  );
}

export default async function ProjectSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const verified = verifyProjectShareToken(token);

  if (!verified) {
    return (
      <Shell>
        <div className="rounded-lg border bg-white p-10 text-center">
          <div className="mb-3 text-4xl">⚠️</div>
          <h1 className="mb-1 text-lg font-bold">Link expired or invalid</h1>
          <p className="text-sm text-slate-500">
            This progress link has expired or is no longer valid. Please contact us at{' '}
            <a href="mailto:accounts@rapidcircuitry.com" className="text-emerald-600 underline">
              accounts@rapidcircuitry.com
            </a>{' '}
            for an updated link.
          </p>
        </div>
      </Shell>
    );
  }

  const project = await getClientProjectById(verified.projectId, verified.orgId).catch(() => null);

  if (!project) {
    return (
      <Shell>
        <div className="rounded-lg border bg-white p-10 text-center">
          <div className="mb-3 text-4xl">📁</div>
          <h1 className="mb-1 text-lg font-bold">Project not available</h1>
          <p className="text-sm text-slate-500">
            This project is no longer shared. Questions?{' '}
            <a href="mailto:accounts@rapidcircuitry.com" className="text-emerald-600 underline">
              accounts@rapidcircuitry.com
            </a>
          </p>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <article className="overflow-hidden rounded-lg border bg-white">
        <div className="border-b px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold">{project.name}</h1>
              {project.description && (
                <p className="mt-0.5 max-w-2xl text-sm text-slate-500">{project.description}</p>
              )}
            </div>
            <div className="text-right">
              <p className="text-3xl font-bold">{project.percentComplete}%</p>
              <p className="text-xs text-slate-500">complete</p>
            </div>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${project.percentComplete}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 px-5 py-4 md:grid-cols-2">
          {/* Milestones */}
          <div>
            <h2 className="mb-3 text-sm font-semibold text-slate-500">Milestones</h2>
            {project.milestones.length === 0 ? (
              <p className="text-sm text-slate-500">No milestones shared yet.</p>
            ) : (
              <ol className="relative space-y-4 border-l border-slate-200 pl-5">
                {project.milestones.map((m) => (
                  <li key={m.id} className="relative">
                    <span
                      className={`absolute -left-[26px] top-0.5 size-3 rounded-full border-2 ${MILESTONE_DOT[m.status] ?? MILESTONE_DOT.planned}`}
                    />
                    <p className="text-sm font-medium">{m.name}</p>
                    {m.description && <p className="text-xs text-slate-500">{m.description}</p>}
                    <p className="mt-0.5 text-xs text-slate-500">
                      {MILESTONE_LABEL[m.status] ?? m.status}
                      {m.status === 'completed' && m.completedAt
                        ? ` · ${fmt(m.completedAt)}`
                        : m.dueDate
                          ? ` · due ${fmt(m.dueDate)}`
                          : ''}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* Deliverables + updates (read-only in the public view) */}
          <div className="space-y-5">
            <div>
              <h2 className="mb-3 text-sm font-semibold text-slate-500">Deliverables</h2>
              {project.deliverables.length === 0 ? (
                <p className="text-sm text-slate-500">No files shared yet.</p>
              ) : (
                <ul className="space-y-2">
                  {project.deliverables.map((d) => (
                    <li key={d.id} className="rounded-md border px-3 py-2">
                      <p className="truncate text-sm font-medium">{d.title}</p>
                      <p className="text-xs text-slate-500">{KIND_LABEL[d.kind] ?? d.kind}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {project.updates.length > 0 && (
              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-500">Recent updates</h2>
                <ul className="space-y-2">
                  {project.updates.slice(0, 5).map((u) => (
                    <li key={u.id} className="rounded-md border-l-2 border-emerald-500 pl-3">
                      <p className="text-sm font-medium">{u.title}</p>
                      {u.body && <p className="text-xs text-slate-500">{u.body}</p>}
                      <p className="text-xs text-slate-500">{fmt(u.createdAt)}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </article>

      <p className="mt-6 text-center text-xs text-slate-400">
        Live project status from Rapid Circuitry · To download deliverables, sign in to your portal.
      </p>
    </Shell>
  );
}
