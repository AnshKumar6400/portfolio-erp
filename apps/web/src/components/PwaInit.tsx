'use client';

import { useEffect } from 'react';

/**
 * Registers the service worker on mount. Renders nothing.
 */
export function PwaInit() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);
  return null;
}
