'use client';

import { Bell, ChevronDown, LogOut, Settings, User } from 'lucide-react';
import type * as React from 'react';
import { cn } from '../cn';
import { Badge } from '../primitives/badge';
import { Button } from '../primitives/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../primitives/dropdown-menu';
import { SidebarTrigger } from '../primitives/sidebar';

// ---------------------------------------------------------------------------
// Notification types
// ---------------------------------------------------------------------------
export interface Notification {
  id: string;
  title: string;
  body?: string;
  read: boolean;
  /** UTC timestamp — displayed in IST (Asia/Kolkata) */
  timestamp: Date;
  href?: string;
}

// ---------------------------------------------------------------------------
// Notifications bell
// ---------------------------------------------------------------------------
interface NotificationsBellProps {
  notifications: Notification[];
  onMarkAllRead?: () => void;
  onNotificationClick?: (notification: Notification) => void;
}

function NotificationsBell({
  notifications,
  onMarkAllRead,
  onNotificationClick,
}: NotificationsBellProps) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications'}
          className="relative"
        >
          <Bell className="h-5 w-5" aria-hidden="true" />
          {unreadCount > 0 && (
            <Badge
              variant="destructive"
              className="absolute -right-1 -top-1 h-4 min-w-[1rem] rounded-full px-1 py-0 text-[10px] leading-4"
              aria-hidden="true"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </Badge>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-80">
        <div className="flex items-center justify-between px-3 py-2">
          <DropdownMenuLabel className="p-0 text-sm font-semibold">Notifications</DropdownMenuLabel>
          {unreadCount > 0 && onMarkAllRead && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="text-xs text-muted-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
            >
              Mark all read
            </button>
          )}
        </div>
        <DropdownMenuSeparator />

        {notifications.length === 0 ? (
          <div className="px-3 py-6 text-center text-sm text-muted-foreground">
            No notifications
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto">
            {notifications.slice(0, 10).map((n) => (
              <DropdownMenuItem
                key={n.id}
                className={cn(
                  'flex flex-col items-start gap-0.5 px-3 py-2 cursor-pointer',
                  !n.read && 'bg-muted/50',
                )}
                onClick={() => onNotificationClick?.(n)}
              >
                <span className={cn('text-sm', !n.read && 'font-medium')}>{n.title}</span>
                {n.body && (
                  <span className="text-xs text-muted-foreground line-clamp-1">{n.body}</span>
                )}
                <span className="text-[10px] text-muted-foreground/70 tabular-nums">
                  {new Intl.DateTimeFormat('en-IN', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Asia/Kolkata',
                  }).format(n.timestamp)}
                </span>
              </DropdownMenuItem>
            ))}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---------------------------------------------------------------------------
// User menu
// ---------------------------------------------------------------------------
export interface UserMenuUser {
  name: string;
  email: string;
  role?: string;
  /** URL to avatar image */
  avatarUrl?: string;
}

interface UserMenuProps {
  user: UserMenuUser;
  onSignOut?: () => void | Promise<void>;
  onProfileClick?: () => void;
  onSettingsClick?: () => void;
}

function UserMenu({ user, onSignOut, onProfileClick, onSettingsClick }: UserMenuProps) {
  const initials = user.name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="flex h-9 items-center gap-2 px-2" aria-label="User menu">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt=""
              className="h-7 w-7 rounded-full object-cover"
              aria-hidden="true"
            />
          ) : (
            <span
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-primary text-xs font-semibold text-white"
              aria-hidden="true"
            >
              {initials}
            </span>
          )}
          <span className="hidden max-w-[120px] truncate text-sm sm:block">{user.name}</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="truncate font-medium">{user.name}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
          {user.role && (
            <span className="text-[10px] font-normal text-muted-foreground/70 capitalize">
              {user.role}
            </span>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {onProfileClick && (
          <DropdownMenuItem onClick={onProfileClick}>
            <User className="mr-2 h-4 w-4" aria-hidden="true" />
            Profile
          </DropdownMenuItem>
        )}
        {onSettingsClick && (
          <DropdownMenuItem onClick={onSettingsClick}>
            <Settings className="mr-2 h-4 w-4" aria-hidden="true" />
            Settings
          </DropdownMenuItem>
        )}
        {(onProfileClick || onSettingsClick) && onSignOut && <DropdownMenuSeparator />}
        {onSignOut && (
          <DropdownMenuItem
            onClick={onSignOut}
            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          >
            <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---------------------------------------------------------------------------
// TopBar
// ---------------------------------------------------------------------------
export interface TopBarProps {
  user?: UserMenuUser;
  notifications?: Notification[];
  /** Page title displayed in the bar */
  title?: string;
  onSignOut?: () => void | Promise<void>;
  onProfileClick?: () => void;
  onSettingsClick?: () => void;
  onMarkAllNotificationsRead?: () => void;
  onNotificationClick?: (notification: Notification) => void;
  /** Extra controls rendered between title and the right-side cluster */
  actions?: React.ReactNode;
  className?: string;
  /** Show the sidebar toggle trigger — requires SidebarProvider in the tree */
  showSidebarTrigger?: boolean;
}

/**
 * TopBar — application top navigation bar.
 *
 * Contains: sidebar toggle, page title, custom action slot, notifications bell, user menu.
 * Must be rendered inside `<SidebarProvider>` when `showSidebarTrigger` is true.
 *
 * @example
 * <TopBar
 *   title="Invoices"
 *   user={{ name: 'Aditya Chilka', email: 'aditya@rapidcircuitry.com', role: 'admin' }}
 *   notifications={notifications}
 *   onSignOut={signOut}
 * />
 */
export function TopBar({
  user,
  notifications = [],
  title,
  onSignOut,
  onProfileClick,
  onSettingsClick,
  onMarkAllNotificationsRead,
  onNotificationClick,
  actions,
  className,
  showSidebarTrigger = true,
}: TopBarProps) {
  return (
    <header
      className={cn(
        'sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60',
        className,
      )}
    >
      {showSidebarTrigger && <SidebarTrigger className="-ml-1" />}

      {title && (
        <h1 className="text-base font-semibold leading-none tracking-tight truncate">{title}</h1>
      )}

      {actions && <div className="flex items-center gap-2">{actions}</div>}

      <div className="ml-auto flex items-center gap-1">
        <NotificationsBell
          notifications={notifications}
          onMarkAllRead={onMarkAllNotificationsRead}
          onNotificationClick={onNotificationClick}
        />

        {user && (
          <UserMenu
            user={user}
            onSignOut={onSignOut}
            onProfileClick={onProfileClick}
            onSettingsClick={onSettingsClick}
          />
        )}
      </div>
    </header>
  );
}
