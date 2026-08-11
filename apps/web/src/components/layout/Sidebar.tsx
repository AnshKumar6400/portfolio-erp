import { auth } from '@/lib/auth';
import type { AppRole } from '@/lib/auth';
import { Wrench } from 'lucide-react';
import { SidebarNavLinks } from './SidebarNavLinks';

export async function Sidebar() {
  const session = await auth();
  const role = (session?.user?.role ?? 'engineer') as AppRole;

  return (
    <aside className="hidden w-64 shrink-0 lg:flex lg:flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
      {/* Logo area */}
      <div className="flex h-16 items-center gap-2.5 px-5 border-b border-sidebar-border">
        <div className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-600 text-[13px] font-black text-white shadow-[0_2px_8px_-1px_rgb(16_185_129/0.5)]">
          RC
        </div>
        <div className="flex items-baseline gap-0 font-bold tracking-wide text-[15px]">
          <span className="text-white">RAPID</span>
          <span className="text-emerald-400">CIRCUITRY</span>
        </div>
      </div>

      {/* Nav links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        <SidebarNavLinks role={role} />
      </nav>

      {/* Role badge */}
      <div className="border-t border-sidebar-border p-4">
        <div className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2 text-xs font-medium text-sidebar-muted">
          <Wrench className="size-3.5 text-emerald-400" />
          <span className="tracking-wide">{role.toUpperCase()}</span>
        </div>
      </div>
    </aside>
  );
}
