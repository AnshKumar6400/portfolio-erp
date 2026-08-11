/**
 * Lightweight logger. Sentry where available, console fallback.
 * Wrap rather than re-export so app code never imports @sentry/nextjs directly.
 */

type LogContext = Record<string, unknown>;

let sentry: typeof import('@sentry/nextjs') | null = null;
try {
  // Lazy load — Sentry SDK may not be installed in dev/test.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  sentry = require('@sentry/nextjs');
} catch {
  sentry = null;
}

function emit(level: 'debug' | 'info' | 'warn' | 'error', message: string, context?: LogContext) {
  const payload = context ? { message, ...context } : { message };

  if (level === 'error' && sentry?.captureException) {
    const err = context?.error instanceof Error ? context.error : new Error(message);
    sentry.captureException(err, { extra: payload });
  } else if (level === 'warn' && sentry?.captureMessage) {
    sentry.captureMessage(message, 'warning');
  }

  const fn = console[level] ?? console.log;
  fn.call(console, `[${level.toUpperCase()}]`, message, context ?? '');
}

export const logger = {
  debug: (msg: string, ctx?: LogContext) => emit('debug', msg, ctx),
  info: (msg: string, ctx?: LogContext) => emit('info', msg, ctx),
  warn: (msg: string, ctx?: LogContext) => emit('warn', msg, ctx),
  error: (msg: string, ctx?: LogContext) => emit('error', msg, ctx),
};
