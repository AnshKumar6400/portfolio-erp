import { MilestoneWatcher } from '@/components/celebration/milestone-watcher';
import { type QuestState, questsSummary } from '@/lib/quests';
import { cn } from '@/lib/utils';
import { getMyQuests } from '@/server/queries/social';
import {
  CheckCircle2,
  Clock,
  Heart,
  type LucideIcon,
  MessageSquare,
  Sparkles,
  Target,
} from 'lucide-react';

const QUEST_ICONS: Record<string, LucideIcon> = {
  Clock,
  Sparkles,
  CheckCircle2,
  MessageSquare,
  Heart,
};

export async function QuestsCard() {
  const { quests } = await getMyQuests();
  if (quests.length === 0) return null;

  const { completed, total, reward } = questsSummary(quests);

  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <MilestoneWatcher questsCompleted={completed} questsTotal={total} />
      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-emerald-600" />
          <h2 className="text-sm font-semibold text-foreground">This week&rsquo;s quests</h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-emerald-700">
            {completed}/{total} complete
          </span>
          {reward > 0 ? (
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-emerald-600">
              +{reward} XP earned
            </span>
          ) : null}
        </div>
      </div>

      {/* ── Quest rows ──────────────────────────────────────────────────────── */}
      <ul className="divide-y divide-border/60">
        {quests.map((q) => (
          <QuestRow key={q.key} quest={q} />
        ))}
      </ul>

      {/* ── Footer ──────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-2 border-t border-border/70 px-4 py-2.5">
        <p className="text-[11px] text-muted-foreground">
          {completed === total
            ? 'Every quest cleared — beautiful work. 🎉'
            : 'Keep going — you complete these just by doing your everyday work.'}
        </p>
        <p className="text-[11px] text-muted-foreground/70">Resets every week</p>
      </div>
    </div>
  );
}

function QuestRow({ quest }: { quest: QuestState }) {
  const Icon = QUEST_ICONS[quest.icon] ?? Target;
  const { complete, pct } = quest;

  return (
    <li className={cn('flex items-start gap-3 px-4 py-3', complete && 'bg-emerald-50/40')}>
      {/* Icon chip */}
      <span
        className={cn(
          'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg',
          complete ? 'rc-glow-pulse bg-emerald-500 text-white' : 'bg-muted text-muted-foreground',
        )}
      >
        {complete ? <CheckCircle2 className="size-4" /> : <Icon className="size-4" />}
      </span>

      <div className="min-w-0 flex-1">
        {/* Title + reward */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {complete ? (
              <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden />
            ) : null}
            <span
              className={cn(
                'truncate text-sm font-medium',
                complete ? 'text-emerald-700 line-through' : 'text-foreground',
              )}
            >
              {quest.title}
            </span>
          </div>
          <span
            className={cn(
              'shrink-0 text-xs font-semibold tabular-nums',
              complete ? 'text-emerald-600' : 'text-muted-foreground',
            )}
          >
            +{quest.reward} XP
          </span>
        </div>

        {/* Description */}
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{quest.description}</p>

        {/* Progress */}
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                'h-full rounded-full transition-all',
                complete ? 'bg-emerald-500' : 'bg-emerald-400',
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
            {quest.progress}/{quest.target}
          </span>
        </div>
      </div>
    </li>
  );
}
