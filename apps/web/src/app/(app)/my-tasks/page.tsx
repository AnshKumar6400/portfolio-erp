import { MyTasksView } from '@/components/tasks/MyTasksView';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { requireRole } from '@/lib/auth';
import { INTERNAL_ROLES } from '@/lib/roles';
import { listMyTasks } from '@/server/queries/tasks';
import { CheckCircle2 } from 'lucide-react';
import { redirect } from 'next/navigation';

export const metadata = { title: 'My Tasks' };

export default async function MyTasksPage() {
  const session = await requireRole(INTERNAL_ROLES).catch(() => redirect('/login'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  let tasks: Awaited<ReturnType<typeof listMyTasks>> = [];
  let loadError = false;
  try {
    tasks = await listMyTasks(session.user.id, orgId);
  } catch {
    loadError = true;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Projects"
        title="My Tasks"
        description="Your open work across every project, soonest due first."
      />

      {loadError ? (
        <p className="text-sm text-muted-foreground">
          Could not load tasks. The database may not be connected.
        </p>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 />}
          title="Nothing on you"
          description="You have no open assigned tasks. Enjoy the calm."
        />
      ) : (
        <MyTasksView
          tasks={tasks}
          currentUserId={session.user.id}
          isCeo={session.user.role === 'ceo'}
        />
      )}
    </div>
  );
}
