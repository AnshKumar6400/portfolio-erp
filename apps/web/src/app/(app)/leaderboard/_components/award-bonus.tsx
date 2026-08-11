'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { awardBonus } from '@/server/actions/social';
import * as Popover from '@radix-ui/react-popover';
import { Gift, Loader2, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

interface AwardBonusProps {
  userId: string;
  name: string;
}

export function AwardBonus({ userId, name }: AwardBonusProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [points, setPoints] = React.useState('25');
  const [note, setNote] = React.useState('');
  const [pending, startTransition] = React.useTransition();

  function reset() {
    setPoints('25');
    setNote('');
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) reset();
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const pts = Math.round(Number(points));
    if (!Number.isFinite(pts) || pts <= 0 || pts > 1000) {
      toast.error('Points must be between 1 and 1000');
      return;
    }
    const trimmed = note.trim();
    startTransition(async () => {
      try {
        await awardBonus(userId, pts, trimmed || undefined);
        toast.success(`Awarded ${pts.toLocaleString('en-IN')} XP to ${name}`);
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not award bonus');
      }
    });
  }

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex items-center gap-1 rounded-md border border-border/70 bg-card px-2 py-1',
            'text-[11px] font-medium text-muted-foreground shadow-sm transition-colors',
            'hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40',
            open && 'border-emerald-300 bg-emerald-50 text-emerald-700',
          )}
          aria-label={`Award bonus XP to ${name}`}
        >
          <Plus className="size-3" />
          Bonus
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className={cn(
            'z-50 w-64 rounded-xl border border-border/70 bg-card p-3 shadow-lg',
            'data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0',
            'data-[state=open]:zoom-in-95 data-[state=closed]:zoom-out-95',
          )}
        >
          <form onSubmit={handleSubmit} className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <Gift className="size-3.5 text-emerald-600" />
              Award bonus XP
            </div>
            <p className="text-[11px] leading-snug text-muted-foreground">
              A surprise boost for <span className="font-medium text-foreground">{name}</span>.
            </p>
            <div className="space-y-1">
              <Label htmlFor={`bonus-points-${userId}`} className="text-[11px]">
                Points (1–1000)
              </Label>
              <Input
                id={`bonus-points-${userId}`}
                type="number"
                min={1}
                max={1000}
                step={1}
                value={points}
                onChange={(event) => setPoints(event.target.value)}
                className="h-8 text-sm tabular-nums"
                disabled={pending}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`bonus-note-${userId}`} className="text-[11px]">
                Note <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id={`bonus-note-${userId}`}
                type="text"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="What's it for?"
                className="h-8 text-sm"
                maxLength={200}
                disabled={pending}
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-0.5">
              <Popover.Close asChild>
                <Button type="button" variant="ghost" size="sm" disabled={pending}>
                  Cancel
                </Button>
              </Popover.Close>
              <Button type="submit" size="sm" disabled={pending} className="gap-1.5">
                {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
                Award
              </Button>
            </div>
          </form>
          <Popover.Arrow className="fill-card" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
