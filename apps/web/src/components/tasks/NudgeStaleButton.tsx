'use client';

import { Button } from '@/components/ui/button';
import { nudgeStale } from '@/server/actions/tasks';
import { BellRing, Loader2 } from 'lucide-react';
import { useState } from 'react';

/**
 * One-click batched nudge: pings each assignee once about their overdue/stale
 * tasks on this project (24h per-task cooldown). The anti-spam default.
 */
export function NudgeStaleButton({ projectId }: { projectId: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await nudgeStale(projectId);
      if (!res.ok) setMsg(res.error);
      else if (res.tasks === 0) setMsg('Nothing stale 🎉');
      else setMsg(`Nudged ${res.recipients} · ${res.tasks} task${res.tasks === 1 ? '' : 's'}`);
      if (res.ok) setTimeout(() => setMsg(null), 4000);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
      <Button size="sm" variant="outline" disabled={busy} onClick={run}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
        Nudge stale
      </Button>
    </div>
  );
}
