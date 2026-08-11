import { Confetti } from '@/components/celebration/confetti';
import { BottomNav } from '@/components/layout/BottomNav';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopBar } from '@/components/layout/TopBar';
import type { AppRole } from '@/lib/auth';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user || session.user.isActive === false) redirect('/login');

  const role = (session.user as { role?: string }).role ?? 'engineer';

  // Safety net: portal-only roles (client, vendor) that land on a non-portal ERP
  // page — via the post-login redirect to /dashboard, or direct URL navigation —
  // are sent to their own portal instead of bouncing off a staff-only guard
  // (which strands them on /login). Per-page RBAC still applies underneath.
  const PORTAL_HOME: Record<string, string> = {
    client: '/portal/customer',
    vendor: '/portal/vendor',
  };
  const portalHome = PORTAL_HOME[role];
  if (portalHome) {
    const hdrs = await headers();
    const pathname = hdrs.get('x-pathname') ?? '/';
    if (!pathname.startsWith(portalHome)) {
      redirect(portalHome);
    }
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-pop"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="flex flex-1 flex-col min-w-0">
        <TopBar />
        <main
          id="main-content"
          className="flex-1 overflow-y-auto px-4 py-6 pb-24 sm:px-6 sm:py-7 lg:px-8 lg:py-8 lg:pb-8 xl:px-12 xl:py-10"
        >
          <div className="mx-auto w-full max-w-[88rem] animate-rc-in">{children}</div>
        </main>
      </div>
      <BottomNav role={role as AppRole} />
      <Confetti />
    </div>
  );
}
