'use client';

import { Button } from '@/components/ui/button';
import { requestStatusUpdate } from '@/server/actions/tasks';
import type { OrgEmployee } from '@/server/queries/tasks';
import { Bell, Loader2 } from 'lucide-react';
import { useState } from 'react';

/**
 * CEO/PM control: pick employees and nudge them to update their status on this
 * project. Rides the existing in-app + web-push fan-out. Internal only — never
 * reaches the client portal.
 */
export function RequestStatusUpdate({
  projectId,
  employees,
}: {
  projectId: string;
  employees: OrgEmployee[];
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function send() {
    if (selected.size === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await requestStatusUpdate(projectId, [...selected], message.trim() || undefined);
      if (res.ok) {
        setSent(true);
        setOpen(false);
        setSelected(new Set());
        setMessage('');
        setTimeout(() => setSent(false), 3000);
      } else {
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative">
      <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
        <Bell className="size-4" />
        {sent ? 'Sent ✓' : 'Request update'}
      </Button>

      {open && (
        <div className="absolute right-0 z-20 mt-2 w-72 space-y-3 rounded-xl border bg-card p-3 shadow-pop">
          <p className="text-sm font-semibold">Request a status update</p>
          <div className="max-h-48 space-y-1 overflow-y-auto">
            {employees.map((emp) => (
              <label
                key={emp.id}
                className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-muted/50"
              >
                <input
                  type="checkbox"
                  checked={selected.has(emp.id)}
                  onChange={() => toggle(emp.id)}
                  className="size-3.5"
                />
                <span className="truncate">{emp.name ?? emp.email}</span>
                <span className="ml-auto text-[10px] uppercase tracking-wider text-muted-foreground">
                  {emp.role}
                </span>
              </label>
            ))}
          </div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={2}
            placeholder="Optional message…"
            className="w-full resize-none rounded-md border bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || selected.size === 0} onClick={send}>
              {busy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                `Nudge${selected.size ? ` ${selected.size}` : ''}`
              )}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Sends an in-app + push notification. Internal only.
          </p>
        </div>
      )}
    </div>
  );
}
