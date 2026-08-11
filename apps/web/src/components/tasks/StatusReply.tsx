'use client';

import { Button } from '@/components/ui/button';
import { postStatusNote } from '@/server/actions/tasks';
import { Loader2, MessageSquarePlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/**
 * One-tap "reply to a nudge": post a 1-line status update on a task without
 * changing its column. Pings the project owner with the answer (closes the
 * loop) and freshens the stale clock.
 */
export function StatusReply({ taskId }: { taskId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function send() {
    if (!note.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await postStatusNote(taskId, note.trim());
      if (res.ok) {
        setSent(true);
        setOpen(false);
        setNote('');
        router.refresh();
        setTimeout(() => setSent(false), 3000);
      } else {
        setErr(res.error);
      }
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button
        size="sm"
        variant="ghost"
        className="h-7 shrink-0 text-xs"
        onClick={() => setOpen(true)}
      >
        <MessageSquarePlus className="size-3.5" />
        {sent ? 'Sent ✓' : 'Update'}
      </Button>
    );
  }

  return (
    <div className="w-full space-y-2">
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        // biome-ignore lint/a11y/noAutofocus: deliberate — opens on user click
        autoFocus
        placeholder="e.g. On track — BLE firmware done, testing tomorrow"
        className="w-full resize-none rounded-md border bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
      />
      {err && <p className="text-xs text-destructive">{err}</p>}
      <div className="flex gap-2">
        <Button size="sm" className="h-7 text-xs" disabled={busy || !note.trim()} onClick={send}>
          {busy ? <Loader2 className="size-3 animate-spin" /> : 'Send update'}
        </Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
