import { requireRole } from '@/lib/auth';
import { INTERNAL_ROLES } from '@/lib/roles';
import { getKudosFeed, getTeammates } from '@/server/queries/social';
import { Heart, Sparkles } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { GiveKudos } from './_components/give-kudos';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Kudos — Rapid Circuitry' };

export default async function KudosPage() {
  await requireRole(INTERNAL_ROLES).catch(() => redirect('/dashboard'));

  const [feed, teammates] = await Promise.all([getKudosFeed(30), getTeammates()]);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">Team</p>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Heart className="size-6 text-emerald-600" aria-hidden="true" />
          Kudos wall
        </h1>
        <p className="text-sm text-muted-foreground">
          Recognise a teammate who kept things moving.
        </p>
      </header>

      <GiveKudos teammates={teammates} />

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <Sparkles className="size-4 text-emerald-600" aria-hidden="true" />
          Recent kudos
        </h2>

        {feed.length === 0 ? (
          <div className="rounded-xl border border-border/70 bg-card p-6 text-center text-sm text-muted-foreground shadow-card">
            No kudos yet — be the first to thank a teammate!
          </div>
        ) : (
          <ul className="grid gap-3">
            {feed.map((k) => (
              <li
                key={k.id}
                className="rounded-xl border border-border/70 bg-gradient-to-br from-emerald-50 to-card p-4 shadow-card dark:from-emerald-950/30"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm font-medium">
                    <Heart className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span className="break-words">{k.fromName}</span>
                    <span className="text-emerald-600" aria-hidden="true">
                      →
                    </span>
                    <span className="break-words">{k.toName}</span>
                  </p>
                  <time className="shrink-0 text-xs text-muted-foreground">
                    {new Date(k.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                  </time>
                </div>
                {k.message ? <p className="mt-2 text-sm text-foreground/90">{k.message}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-muted-foreground">
        Kudos give the recipient a little XP — one per teammate per day.
      </p>
    </div>
  );
}
