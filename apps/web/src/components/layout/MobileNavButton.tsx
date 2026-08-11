'use client';

import type { AppRole } from '@/lib/auth';
import { Menu, Wrench, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { SidebarNavLinks } from './SidebarNavLinks';

export function MobileNavButton({ role }: { role: AppRole }) {
  const [open, setOpen] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);
  const pathname = usePathname();

  React.useEffect(() => setMounted(true), []);

  // Close the drawer whenever the route changes (pathname is the trigger).
  // biome-ignore lint/correctness/useExhaustiveDependencies: run on navigation
  React.useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:hidden"
        aria-label="Open navigation menu"
      >
        <Menu className="size-5" />
      </button>

      {/* Portal to <body> so the drawer escapes the sticky/backdrop-blur header's
          stacking context (otherwise it renders *behind* the page content). */}
      {open &&
        mounted &&
        createPortal(
          <>
            {/* Backdrop */}
            <button
              type="button"
              aria-label="Close navigation menu"
              className="fixed inset-0 z-[60] bg-black/60 lg:hidden"
              onClick={() => setOpen(false)}
            />

            {/* Drawer */}
            <aside className="fixed inset-y-0 left-0 z-[70] flex w-64 flex-col bg-sidebar text-sidebar-foreground lg:hidden shadow-2xl">
              <div className="flex h-16 items-center justify-between px-5 border-b border-sidebar-border">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-600 text-[13px] font-black text-white">
                    RC
                  </div>
                  <div className="flex items-baseline font-bold tracking-wide text-[15px]">
                    <span className="text-white">RAPID</span>
                    <span className="text-emerald-400">CIRCUITRY</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="flex size-8 items-center justify-center rounded-lg text-sidebar-muted hover:bg-white/5 hover:text-white"
                  aria-label="Close navigation"
                >
                  <X className="size-4" />
                </button>
              </div>

              <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
                <SidebarNavLinks role={role} />
              </nav>

              <div className="border-t border-sidebar-border p-4">
                <div className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2 text-xs font-medium text-sidebar-muted">
                  <Wrench className="size-3.5 text-emerald-400" />
                  <span className="tracking-wide">{role.toUpperCase()}</span>
                </div>
              </div>
            </aside>
          </>,
          document.body,
        )}
    </>
  );
}
