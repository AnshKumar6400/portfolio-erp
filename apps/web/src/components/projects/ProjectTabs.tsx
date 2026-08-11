'use client';

import type { ReactNode } from 'react';
import { useEffect, useId, useState } from 'react';

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'milestones', label: 'Milestones' },
  { key: 'files', label: 'Files' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

/** Tabbed shell for the project detail page — keeps each area focused. */
export function ProjectTabs({
  overview,
  tasks,
  milestones,
  files,
  initial = 'tasks',
}: {
  overview: ReactNode;
  tasks: ReactNode;
  milestones: ReactNode;
  files: ReactNode;
  initial?: TabKey;
}) {
  const [tab, setTab] = useState<TabKey>(initial);
  const tabListId = useId();
  const slots: Record<TabKey, ReactNode> = { overview, tasks, milestones, files };

  // A project link can point directly at an area (for example #files from a
  // deliverable notification). Keep browser back/forward navigation in sync.
  useEffect(() => {
    const syncFromHash = () => {
      const key = window.location.hash.slice(1) as TabKey;
      if (TABS.some((item) => item.key === key)) setTab(key);
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  function selectTab(next: TabKey) {
    setTab(next);
    window.history.replaceState(null, '', `#${next}`);
  }

  return (
    <div className="space-y-6">
      <div
        aria-label="Project sections"
        className="flex gap-1 overflow-x-auto border-b border-border"
        role="tablist"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            id={`${tabListId}-${t.key}-tab`}
            role="tab"
            aria-controls={`${tabListId}-${t.key}-panel`}
            aria-selected={tab === t.key}
            tabIndex={tab === t.key ? 0 : -1}
            onClick={() => selectTab(t.key)}
            className={`relative shrink-0 px-4 py-2 text-sm font-medium transition-colors ${
              tab === t.key ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.label}
            {tab === t.key && (
              <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" />
            )}
          </button>
        ))}
      </div>
      <div
        id={`${tabListId}-${tab}-panel`}
        aria-labelledby={`${tabListId}-${tab}-tab`}
        role="tabpanel"
      >
        {slots[tab]}
      </div>
    </div>
  );
}
