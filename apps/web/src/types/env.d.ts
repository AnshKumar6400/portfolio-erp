/** process.env autocomplete in editors. Schema is enforced by lib/env.ts at runtime. */
declare namespace NodeJS {
  interface ProcessEnv {
    NODE_ENV: 'development' | 'test' | 'production';
    NEXT_PUBLIC_APP_URL: string;
    DATABASE_URL: string;
    AUTH_SECRET: string;
    AUTH_URL?: string;
    AUTH_TRUST_HOST?: string;
    RESEND_API_KEY: string;
    RESEND_FROM_EMAIL: string;
    VAPID_PUBLIC_KEY: string;
    VAPID_PRIVATE_KEY: string;
    VAPID_SUBJECT: string;
    FRAPPE_BASE_URL: string;
    FRAPPE_API_KEY: string;
    FRAPPE_API_SECRET: string;
    FRAPPE_WEBHOOK_SECRET: string;
    SENTRY_DSN?: string;
    NEXT_PUBLIC_SENTRY_DSN?: string;
    SENTRY_ENVIRONMENT: string;
    COMPANY_CONFIG_SOURCE: 'file' | 'db' | 'hybrid';
    COMPANY_CONFIG_PATH: string;
  }
}

export {};
