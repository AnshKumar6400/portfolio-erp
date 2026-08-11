import type { AppRole } from '@/lib/auth';
import { auth, signOut } from '@/lib/auth';
import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { Button } from '../ui/button';
import { CommandMenu } from './CommandMenu';
import { MobileNavButton } from './MobileNavButton';
import { NotificationBell } from './NotificationBell';
import { ThemeToggle } from './ThemeToggle';

export async function TopBar() {
  const session = await auth();
  const role = (session?.user?.role ?? 'engineer') as AppRole;
  const initials =
    session?.user?.name
      ?.split(' ')
      .map((p) => p[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() ?? '?';

  return (
    <header className="app-topbar sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-card/85 px-4 backdrop-blur-md sm:px-6 lg:px-8 xl:px-12">
      <div className="flex min-w-0 items-center gap-2">
        {/* Hamburger — only visible below lg */}
        <MobileNavButton role={role} />
        <Link href="/dashboard" className="text-sm font-bold tracking-wide lg:hidden">
          <span className="text-foreground">RAPID</span>
          <span className="text-emerald-600">CIRCUITRY</span>
        </Link>
        <CommandMenu role={role} />
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <ThemeToggle />
        <NotificationBell />

        <div className="mr-1 hidden text-right text-xs leading-tight sm:block">
          <div className="max-w-[160px] truncate font-semibold text-foreground">
            {session?.user?.email ?? 'Guest'}
          </div>
          <div className="text-muted-foreground">{role.toUpperCase()}</div>
        </div>

        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 text-xs font-bold text-white shadow-sm">
          {initials}
        </div>

        <form
          action={async () => {
            'use server';
            // signOut clears the session + csrf + callback cookies, then lands
            // on the login page so the next sign-in starts from a clean state.
            await signOut({ redirectTo: '/login' });
          }}
        >
          <Button
            variant="ghost"
            size="icon"
            type="submit"
            aria-label="Sign out"
            className="text-muted-foreground hover:text-foreground"
          >
            <LogOut className="size-4" />
          </Button>
        </form>
      </div>
    </header>
  );
}
