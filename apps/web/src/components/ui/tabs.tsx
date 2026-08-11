'use client';

import { cn } from '@/lib/utils';
import { useState } from 'react';

export interface TabItem {
  id: string;
  label: string;
  content: React.ReactNode;
}

/**
 * Lightweight client tabs — underline style matching the project detail tabs.
 * Panels are passed in (server-rendered) and toggled client-side with no
 * refetch, so a tall stack of statement cards collapses to one focused view.
 */
export function Tabs({
  items,
  initial,
  className,
  'aria-label': ariaLabel,
}: {
  items: TabItem[];
  initial?: string;
  className?: string;
  'aria-label'?: string;
}) {
  const [active, setActive] = useState(initial ?? items[0]?.id);

  return (
    <div className={cn('space-y-4', className)}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex gap-1 overflow-x-auto border-b border-border"
      >
        {items.map((t) => {
          const isActive = t.id === active;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActive(t.id)}
              className={cn(
                'relative shrink-0 px-4 py-2 text-sm font-medium transition-colors',
                isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
              {isActive && (
                <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" />
              )}
            </button>
          );
        })}
      </div>
      {items.map((t) => (
        <div key={t.id} role="tabpanel" hidden={t.id !== active}>
          {t.content}
        </div>
      ))}
    </div>
  );
}
