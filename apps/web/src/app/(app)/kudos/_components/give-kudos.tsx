'use client';

import { cn } from '@/lib/utils';
import { giveKudos } from '@/server/actions/social';
import type { Teammate } from '@/server/queries/social';
import { Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { toast } from 'sonner';

const FIELD =
  'h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40';

const MAX_MESSAGE = 280;

export function GiveKudos({ teammates }: { teammates: Teammate[] }) {
  const router = useRouter();
  const uid = useId();
  const [pending, start] = useTransition();
  const [toUserId, setToUserId] = useState('');
  const [message, setMessage] = useState('');

  if (teammates.length === 0) {
    return (
      <div className="rounded-xl border border-border/70 bg-card p-4 text-sm text-muted-foreground shadow-card">
        No teammates to thank yet.
      </div>
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!toUserId) {
      toast.error('Pick a teammate to thank');
      return;
    }
    start(async () => {
      try {
        await giveKudos(toUserId, message);
        toast.success('Kudos sent! 🎉');
        setToUserId('');
        setMessage('');
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not send kudos');
      }
    });
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <label htmlFor={`${uid}-to`} className="text-sm font-medium">
            Teammate
          </label>
          <select
            id={`${uid}-to`}
            value={toUserId}
            onChange={(e) => setToUserId(e.target.value)}
            disabled={pending}
            className={FIELD}
          >
            <option value="">Choose a teammate…</option>
            {teammates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.role})
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-1.5">
          <label htmlFor={`${uid}-msg`} className="text-sm font-medium">
            Message <span className="text-muted-foreground">(optional)</span>
          </label>
          <textarea
            id={`${uid}-msg`}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={MAX_MESSAGE}
            rows={3}
            disabled={pending}
            placeholder="Thanks for unblocking the release…"
            className="w-full rounded-md border border-border bg-background px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          <span className="text-right text-xs text-muted-foreground">
            {message.length}/{MAX_MESSAGE}
          </span>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={pending}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-sm font-medium text-white',
              'bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60',
            )}
          >
            <Send className="size-4" aria-hidden="true" />
            {pending ? 'Sending…' : 'Send kudos'}
          </button>
        </div>
      </div>
    </form>
  );
}
