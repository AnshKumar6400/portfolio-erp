import { z } from 'zod';

/**
 * Centralised, Zod-validated environment access.
 *
 * Rules:
 *   - Never read process.env directly outside this file.
 *   - Server-only secrets MUST NOT be exported through anything that reaches a client bundle.
 *   - Validation runs once at module load; failures crash early in dev/build.
 */

const envSchema = z.object({
  // Runtime
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),

  // Database (Postgres shared with Frappe Cloud)
  DATABASE_URL: z.string().url(),

  // Auth.js v5
  AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 chars'),
  AUTH_URL: z
    .string()
    .url()
    .or(z.literal(''))
    .transform((v) => v || undefined)
    .optional(),
  AUTH_TRUST_HOST: z.coerce.boolean().default(true),

  // SMTP (Mailpit in dev, Hotmail/Outlook in prod)
  EMAIL_SERVER_HOST: z.string().min(1).default('192.168.0.193'),
  EMAIL_SERVER_PORT: z.coerce.number().int().default(1025),
  EMAIL_SERVER_USER: z.string().default(''),
  EMAIL_SERVER_PASSWORD: z.string().default(''),
  EMAIL_FROM: z.string().min(1).default('accounts@rapidcircuitry.com'),

  // Web Push (VAPID)
  VAPID_PUBLIC_KEY: z.string().min(1),
  VAPID_PRIVATE_KEY: z.string().min(1),
  VAPID_SUBJECT: z.string().default('mailto:aditya@rapidcircuitry.com'),

  // Frappe / ERPNext bridge
  FRAPPE_BASE_URL: z.string().url(),
  FRAPPE_API_KEY: z.string().min(1),
  FRAPPE_API_SECRET: z.string().min(1),
  FRAPPE_WEBHOOK_SECRET: z.string().min(16, 'Frappe webhook HMAC secret >= 16 chars'),

  // Sentry
  SENTRY_DSN: z.string().url().optional(),
  NEXT_PUBLIC_SENTRY_DSN: z.string().url().optional(),
  SENTRY_ENVIRONMENT: z.string().default('development'),

  // Company config override mode
  COMPANY_CONFIG_SOURCE: z.enum(['file', 'db', 'hybrid']).default('hybrid'),
  COMPANY_CONFIG_PATH: z.string().default('../../config/company.json'),

  // Dev bypass: set to a fixed code string to skip email OTP (never set in production)
  DEV_OTP_BYPASS: z.string().optional(),

  // NIC IRP (e-invoice) — credentials from einvoice1.gst.gov.in or sandbox
  NIC_IRP_SANDBOX: z.coerce.boolean().default(true),
  NIC_IRP_USER_ID: z.string().optional(),
  NIC_IRP_PASSWORD: z.string().optional(),
  NIC_IRP_GSTIN: z.string().optional(),
  NIC_IRP_APP_KEY: z.string().optional(),

  // Settings lock
  SETTINGS_LOCKED: z.coerce.boolean().default(false),

  // Internal cron secret (verified by irn-retry and health worker routes)
  CRON_SECRET: z.string().optional(),

  // HuggingFace — free inference API for AI description enhancement.
  // Free account at huggingface.co → Settings → Access Tokens → New token (read).
  // 1,000 free requests/day — more than enough for internal use.
  HF_TOKEN: z.string().optional(),

  // SMS — Fast2SMS (India). Leave blank to disable SMS.
  SMS_API_KEY: z.string().optional(),
  SMS_SENDER_ID: z.string().default('RPDCRC'),

  // Razorpay — online payment gateway for customer advance payments.
  // Get keys at https://dashboard.razorpay.com → Settings → API Keys
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  NEXT_PUBLIC_RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().min(16).optional(),

  // PDF invoice uploads — server-side file storage path.
  // In Docker, mount ./uploads:/app/uploads and set UPLOADS_DIR=/app/uploads.
  // Defaults to ./uploads (relative to CWD) in local dev.
  UPLOADS_DIR: z.string().default('./uploads'),
});

type Env = z.infer<typeof envSchema>;

function parseEnv(): Env {
  // Be lenient during any build context:
  //   - NEXT_PHASE is set by the main next-build process
  //   - CI=1 is set by Vercel (and other CI systems) during the build step
  //   - Worker processes spawned for page-data collection may have neither
  //     → we fall back to partial validation to avoid crashing on missing runtime vars
  const isBuildPhase =
    process.env.NEXT_PHASE === 'phase-production-build' || process.env.CI === '1';

  if (isBuildPhase) {
    // Strip empty strings so z.string().min(1) fields don't fail for unset vars
    const cleaned = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));
    return envSchema.partial().parse(cleaned) as Env;
  }

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const formatted = parsed.error.flatten().fieldErrors;
    console.error('Invalid environment variables:', formatted);
    throw new Error(
      'Invalid environment variables. See logs above. Check .env.example for required keys.',
    );
  }
  return parsed.data;
}

export const env = parseEnv();
export type AppEnv = Env;
