/**
 * GET /api/tasks-digest — daily stale-task digest (Vercel Cron).
 *
 * For every assignee with stale or overdue open tasks, sends one in-app
 * notification + email summarising their tasks, then stamps lastNudgedAt to
 * honour the existing 24h nudge cooldown (so the same task isn't pinged twice
 * in a day across this digest and the manual "Nudge stale" button).
 *
 * Protected by CRON_SECRET (Bearer) like /api/irn-retry. Whitelisted in
 * middleware so the scheduled request isn't bounced to /login.
 */

import { appTask, users } from '@/db/schema';
import { isCronAuthorised } from '@/lib/cron-auth';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { escapeHtml } from '@/lib/escape-html';
import { logger } from '@/lib/logger';
import { sendRawEmail } from '@/lib/mailer';
import { notifyUsers } from '@/lib/notify';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const STALE_DAYS = 3;
const DAY_MS = 86_400_000;

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (!isCronAuthorised(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const now = Date.now();
  const staleCutoff = now - STALE_DAYS * DAY_MS;
  const cooldownCutoff = now - DAY_MS;

  const rows = await db
    .select({
      id: appTask.id,
      title: appTask.title,
      assigneeId: appTask.assigneeId,
      dueDate: appTask.dueDate,
      lastStatusAt: appTask.lastStatusAt,
      lastNudgedAt: appTask.lastNudgedAt,
      createdAt: appTask.createdAt,
      name: users.name,
      email: users.email,
    })
    .from(appTask)
    .innerJoin(users, eq(users.id, appTask.assigneeId))
    .where(
      and(
        isNotNull(appTask.assigneeId),
        inArray(appTask.status, ['open', 'in_progress', 'in_review', 'pending_approval']),
      ),
    );

  const stale = rows.filter((t) => {
    if (t.lastNudgedAt && t.lastNudgedAt.getTime() > cooldownCutoff) return false; // 24h cooldown
    const overdue = t.dueDate != null && t.dueDate.getTime() < now;
    const lastTouch = (t.lastStatusAt ?? t.createdAt).getTime();
    return overdue || lastTouch < staleCutoff;
  });

  type Row = (typeof stale)[number];
  const byUser = new Map<string, { name: string | null; email: string; tasks: Row[] }>();
  for (const t of stale) {
    if (!t.assigneeId || !t.email) continue;
    const g = byUser.get(t.assigneeId) ?? { name: t.name, email: t.email, tasks: [] };
    g.tasks.push(t);
    byUser.set(t.assigneeId, g);
  }

  const appUrl = /^https?:\/\//i.test(env.NEXT_PUBLIC_APP_URL ?? '') ? env.NEXT_PUBLIC_APP_URL : '';
  const stamp = new Date();
  let emailed = 0;

  for (const [userId, g] of byUser) {
    await notifyUsers([userId], {
      type: 'digest',
      title: `${g.tasks.length} task${g.tasks.length === 1 ? '' : 's'} need a status update`,
      body: g.tasks
        .slice(0, 3)
        .map((t) => t.title)
        .join(', '),
      url: '/my-tasks',
    }).catch(() => undefined);

    const items = g.tasks
      .map((t) => {
        const due =
          t.dueDate != null
            ? ` — ${t.dueDate.getTime() < now ? 'overdue, was due' : 'due'} ${t.dueDate.toLocaleDateString('en-IN')}`
            : '';
        return `<li style="margin:4px 0">${escapeHtml(t.title)}<span style="color:#64748b;font-size:13px">${escapeHtml(due)}</span></li>`;
      })
      .join('');
    const cta = appUrl
      ? `<p style="margin-top:20px"><a href="${escapeHtml(appUrl)}/my-tasks" style="background:#10B981;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;font-size:14px">Open My Tasks</a></p>`
      : '';
    const html = `
      <div style="font-family:-apple-system,Segoe UI,sans-serif;color:#0f172a;max-width:600px;margin:0 auto">
        <p style="font-size:15px">Hi ${escapeHtml(g.name ?? 'there')},</p>
        <p style="font-size:14px;color:#475569">These tasks are overdue or haven't moved in a while:</p>
        <ul style="font-size:14px;padding-left:18px">${items}</ul>
        ${cta}
        <p style="margin-top:24px;font-size:12px;color:#94a3b8">Daily digest from Rapid Circuitry. You're getting this because these tasks are assigned to you.</p>
      </div>`;
    const res = await sendRawEmail({
      to: g.email,
      subject: `${g.tasks.length} task${g.tasks.length === 1 ? '' : 's'} need a status update`,
      html,
    });
    if (res.ok) emailed += 1;

    await db
      .update(appTask)
      .set({ lastNudgedAt: stamp })
      .where(
        inArray(
          appTask.id,
          g.tasks.map((t) => t.id),
        ),
      );
  }

  logger.info('Stale-task digest sent', {
    recipients: byUser.size,
    emailed,
    tasks: stale.length,
  });
  return NextResponse.json({ ok: true, recipients: byUser.size, emailed, tasks: stale.length });
}
