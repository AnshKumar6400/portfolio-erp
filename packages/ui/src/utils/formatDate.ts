/**
 * Date formatting utilities for Indian business documents.
 *
 * All display dates use dd-MMM-yyyy (e.g., 09-May-2026) per Indian invoice conventions.
 * Timezone: Asia/Kolkata (IST, UTC+5:30).
 */

const IST = 'Asia/Kolkata';

/** Format a Date or ISO string as dd-MMM-yyyy (Indian invoice format) */
export function formatDateInvoice(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: IST,
  })
    .format(d)
    .replace(/ /g, '-');
}

/** Format a Date as dd/MM/yyyy — used for table cells */
export function formatDateShort(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: IST,
  }).format(d);
}

/** Format a Date as "09 May 2026, 14:30" — used for audit timestamps */
export function formatDateTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: IST,
  }).format(d);
}

/** Return ISO date string (yyyy-MM-dd) for the current date in IST */
export function todayIST(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date());
}

/** Parse a dd-MMM-yyyy string back to a Date object */
export function parseDateInvoice(str: string): Date | null {
  const normalized = str.replace(/-/g, ' ');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

/**
 * Return human-friendly relative description.
 * Examples: "Due in 3 days", "Overdue by 5 days", "Due today"
 */
export function dueDateLabel(due: Date | string): string {
  const dueDate = typeof due === 'string' ? new Date(due) : due;
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date());
  const nowIST = new Date(todayStr);
  const diffMs = dueDate.getTime() - nowIST.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Due today';
  if (diffDays > 0) return `Due in ${diffDays} day${diffDays === 1 ? '' : 's'}`;
  return `Overdue by ${Math.abs(diffDays)} day${Math.abs(diffDays) === 1 ? '' : 's'}`;
}
