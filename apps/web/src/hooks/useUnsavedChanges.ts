'use client';

import { useEffect } from 'react';

/**
 * Warn the user before they leave the page (refresh / tab close / external
 * navigation) while a form has unsaved changes. Pass `true` while the form is
 * dirty and not currently submitting. Uses the native `beforeunload` prompt,
 * which covers full-page unloads; in-app soft navigations are intentionally
 * not blocked (App Router has no stable hook for that yet).
 */
export function useUnsavedChanges(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Legacy browsers require returnValue to be set to trigger the prompt.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [enabled]);
}
