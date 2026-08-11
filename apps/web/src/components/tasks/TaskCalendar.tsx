'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';

export interface CalEvent {
  id: string;
  title: string;
  date: Date | string;
  kind: 'task' | 'milestone';
  status: string;
  priority?: string;
  assigneeId?: string | null;
  assigneeName?: string | null;
  projectName?: string | null;
}

type CalView = 'month' | 'week';

const PRIORITY_COLOR: Record<string, string> = {
  urgent: 'bg-red-500',
  high: 'bg-orange-400',
  medium: 'bg-yellow-400',
  low: 'bg-blue-400',
};

const STATUS_CHIP: Record<string, string> = {
  open: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/40 dark:text-blue-300',
  in_progress:
    'bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-900/40 dark:text-indigo-300',
  in_review:
    'bg-violet-100 text-violet-700 border-violet-200 dark:bg-violet-900/40 dark:text-violet-300',
  pending_approval:
    'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300',
  done: 'bg-green-100 text-green-700 border-green-200 dark:bg-green-900/40 dark:text-green-300',
  rejected: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/40 dark:text-red-300',
  planned: 'bg-slate-100 text-slate-700 border-slate-200',
  completed:
    'bg-green-100 text-green-700 border-green-200 dark:bg-green-900/40 dark:text-green-300',
};

const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function startOfWeek(d: Date): Date {
  const r = new Date(d);
  r.setDate(d.getDate() - d.getDay());
  r.setHours(0, 0, 0, 0);
  return r;
}

function EventChip({ ev }: { ev: CalEvent }) {
  const chip = STATUS_CHIP[ev.status] ?? 'bg-slate-100 text-slate-700 border-slate-200';
  const pColor = ev.priority ? PRIORITY_COLOR[ev.priority] : undefined;
  return (
    <span
      className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium truncate ${chip}`}
      title={ev.title}
    >
      {ev.kind === 'milestone' && <span className="shrink-0 text-[8px]">◆</span>}
      {pColor && <span className={`size-1.5 shrink-0 rounded-full ${pColor}`} />}
      <span className="truncate">{ev.title}</span>
    </span>
  );
}

function MonthView({ year, month, events }: { year: number; month: number; events: CalEvent[] }) {
  const today = new Date();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const byDay = useMemo(() => {
    const map: Record<number, CalEvent[]> = {};
    for (const ev of events) {
      const d = new Date(ev.date);
      if (d.getFullYear() === year && d.getMonth() === month) {
        const day = d.getDate();
        map[day] ??= [];
        map[day].push(ev);
      }
    }
    return map;
  }, [events, year, month]);

  const cells: (number | null)[] = [
    ...Array<null>(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div className="overflow-hidden rounded-xl border">
      <div className="grid grid-cols-7 border-b bg-muted/40">
        {DAYS_SHORT.map((d) => (
          <div
            key={d}
            className="py-2 text-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 divide-x divide-y">
        {cells.map((day, i) => {
          const isToday = day !== null && sameDay(new Date(year, month, day), today);
          const evs = day !== null ? (byDay[day] ?? []) : [];
          return (
            <div
              key={day ?? `blank-${i}`}
              className={`min-h-[90px] p-1.5 ${day === null ? 'bg-muted/20' : 'bg-card'}`}
            >
              {day !== null && (
                <>
                  <span
                    className={`flex size-6 items-center justify-center rounded-full text-xs font-semibold ${
                      isToday ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    {day}
                  </span>
                  <div className="mt-1 space-y-0.5">
                    {evs.slice(0, 3).map((ev) => (
                      <EventChip key={ev.id} ev={ev} />
                    ))}
                    {evs.length > 3 && (
                      <span className="text-[10px] text-muted-foreground">
                        +{evs.length - 3} more
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WeekView({ weekStart, events }: { weekStart: Date; events: CalEvent[] }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });
  const today = new Date();

  const assignees = useMemo(() => {
    const map = new Map<string, { name: string; evsByDay: CalEvent[][] }>();
    for (const ev of events) {
      const key = ev.assigneeId ?? '__unassigned__';
      const name = ev.assigneeName ?? (ev.kind === 'milestone' ? 'Milestone' : 'Unassigned');
      if (!map.has(key)) map.set(key, { name, evsByDay: Array.from({ length: 7 }, () => []) });
      const d = new Date(ev.date);
      const idx = days.findIndex((day) => sameDay(day, d));
      const lane = map.get(key);
      const dayEvents = idx >= 0 ? lane?.evsByDay[idx] : undefined;
      dayEvents?.push(ev);
    }
    return [...map.values()];
  }, [events, days]);

  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="min-w-full divide-y">
        <thead className="bg-muted/40">
          <tr>
            <th className="w-28 border-r px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Assignee
            </th>
            {days.map((d) => {
              const isToday = sameDay(d, today);
              return (
                <th
                  key={d.toISOString()}
                  className="border-r px-2 py-2 text-center last:border-r-0"
                >
                  <div
                    className={`text-[10px] font-semibold uppercase tracking-wide ${isToday ? 'text-primary' : 'text-muted-foreground'}`}
                  >
                    {DAYS_SHORT[d.getDay()]}
                  </div>
                  <div
                    className={`mx-auto flex size-6 items-center justify-center rounded-full text-xs font-bold ${isToday ? 'bg-primary text-primary-foreground' : 'text-foreground'}`}
                  >
                    {d.getDate()}
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y bg-card">
          {assignees.length === 0 ? (
            <tr>
              <td colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                No tasks or milestones due this week.
              </td>
            </tr>
          ) : (
            assignees.map(({ name, evsByDay }) => (
              <tr key={name} className="divide-x">
                <td className="w-28 border-r px-3 py-2 align-top text-xs font-medium text-foreground">
                  {name}
                </td>
                {evsByDay.map((evs, i) => (
                  <td
                    key={days[i]?.toISOString()}
                    className="px-1.5 py-1.5 align-top last:border-r-0"
                  >
                    <div className="space-y-0.5">
                      {evs.map((ev) => (
                        <EventChip key={ev.id} ev={ev} />
                      ))}
                    </div>
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function TaskCalendar({ events }: { events: CalEvent[] }) {
  const now = new Date();
  const [calView, setCalView] = useState<CalView>('month');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [weekStart, setWeekStart] = useState(() => startOfWeek(now));

  function prevMonth() {
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else setMonth((m) => m - 1);
  }
  function nextMonth() {
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else setMonth((m) => m + 1);
  }
  function prevWeek() {
    setWeekStart((w) => {
      const d = new Date(w);
      d.setDate(w.getDate() - 7);
      return d;
    });
  }
  function nextWeek() {
    setWeekStart((w) => {
      const d = new Date(w);
      d.setDate(w.getDate() + 7);
      return d;
    });
  }

  const headerLabel =
    calView === 'month'
      ? `${MONTHS[month]} ${year}`
      : (() => {
          const end = new Date(weekStart);
          end.setDate(weekStart.getDate() + 6);
          return `${weekStart.getDate()} ${MONTHS[weekStart.getMonth()]} – ${end.getDate()} ${MONTHS[end.getMonth()]} ${end.getFullYear()}`;
        })();

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={calView === 'month' ? prevMonth : prevWeek}
            aria-label={calView === 'month' ? 'Previous month' : 'Previous week'}
            className="flex size-8 items-center justify-center rounded-md border bg-card shadow-sm hover:bg-accent"
          >
            <ChevronLeft className="size-4" />
          </button>
          <span
            aria-live="polite"
            className="min-w-[200px] text-center text-sm font-semibold text-foreground"
          >
            {headerLabel}
          </span>
          <button
            type="button"
            onClick={calView === 'month' ? nextMonth : nextWeek}
            aria-label={calView === 'month' ? 'Next month' : 'Next week'}
            className="flex size-8 items-center justify-center rounded-md border bg-card shadow-sm hover:bg-accent"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>

        <div
          aria-label="Calendar view"
          className="inline-flex rounded-lg border bg-card p-0.5 shadow-sm"
          role="tablist"
        >
          {(['month', 'week'] as CalView[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setCalView(v)}
              role="tab"
              aria-selected={calView === v}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-all ${
                calView === v
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {calView === 'month' ? (
        <MonthView year={year} month={month} events={events} />
      ) : (
        <WeekView weekStart={weekStart} events={events} />
      )}

      <div className="flex flex-wrap items-center gap-4 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-full bg-red-500" /> Urgent
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-full bg-orange-400" /> High
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-full bg-yellow-400" /> Medium
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-full bg-blue-400" /> Low
        </span>
        <span className="flex items-center gap-1">
          <span className="text-[8px]">◆</span> Milestone deadline
        </span>
      </div>
    </div>
  );
}
