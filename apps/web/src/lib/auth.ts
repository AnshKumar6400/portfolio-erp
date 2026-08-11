import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { checkMagicLinkRateLimit } from '@/lib/rate-limit';
import { type AppRole, isInternal, rolesForRoute } from '@/lib/roles';
import { DrizzleAdapter } from '@auth/drizzle-adapter';
import { eq } from 'drizzle-orm';
import NextAuth, { type DefaultSession, type NextAuthResult } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import Nodemailer from 'next-auth/providers/nodemailer';
import { z } from 'zod';

/**
 * Auth.js v5 configuration.
 *
 * Providers:
 *   - Resend     → email magic link (primary).
 *   - Credentials → 6-digit OTP fallback (when magic-link click is impractical).
 */

export type { AppRole } from '@/lib/roles';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      role: AppRole;
      orgId?: string;
      /** False when an administrator has disabled this account. */
      isActive?: boolean;
    } & DefaultSession['user'];
    totpPending?: boolean;
  }
  interface User {
    role?: AppRole;
    orgId?: string;
  }
}

const otpSchema = z.object({
  email: z.string().email(),
  code: z.string().regex(/^\d{6}$/),
});

// Explicit annotation needed: NextAuth's inferred return type references deeply-nested
// @auth/core types that TS can't name portably (TS2742).
// Only use Secure cookies when actually served over HTTPS. The server runs
// NODE_ENV=production over plain HTTP on the LAN, where Secure cookies would be
// silently dropped by the browser → login appears to "not stick" / refresh loop.
const APP_URL = env.AUTH_URL ?? env.NEXT_PUBLIC_APP_URL ?? '';
const USE_SECURE_COOKIES = APP_URL.startsWith('https://');

const nextAuth: NextAuthResult = NextAuth({
  // Adapter typing across @auth/drizzle-adapter and next-auth beta is in flux;
  // narrow until upstream lands matching definitions.
  adapter: DrizzleAdapter(db) as never,
  trustHost: env.AUTH_TRUST_HOST,
  secret: env.AUTH_SECRET,
  useSecureCookies: USE_SECURE_COOKIES,
  // JWT strategy required — Auth.js v5 Credentials provider (OTP fallback) does not
  // work with database sessions. The Drizzle adapter still backs users/accounts.
  session: { strategy: 'jwt' },
  pages: {
    signIn: '/login',
    verifyRequest: '/verify',
  },
  providers: [
    Nodemailer({
      server: {
        host: env.EMAIL_SERVER_HOST,
        port: env.EMAIL_SERVER_PORT,
        auth: env.EMAIL_SERVER_USER
          ? { user: env.EMAIL_SERVER_USER, pass: env.EMAIL_SERVER_PASSWORD }
          : undefined,
        // Port 465 requires implicit TLS (e.g. Resend/Gmail); 587/1025 use STARTTLS/plain.
        secure: env.EMAIL_SERVER_PORT === 465,
      },
      from: env.EMAIL_FROM,
      async sendVerificationRequest({ identifier: email, url }) {
        // Auth.js' email provider otherwise auto-provisions a user when the
        // verification link is consumed. This ERP is invite-only: only an
        // existing active user may receive a sign-in link.
        const { users } = await import('@/db/schema');
        const invitedUser = await db.query.users.findFirst({
          where: eq(users.email, email.toLowerCase()),
        });
        if (!invitedUser?.isActive)
          throw new Error('This email is not invited to Rapid Circuitry ERP.');

        // Rate-limit: block if more than 3 magic-link requests in the last 5 minutes
        const { allowed } = checkMagicLinkRateLimit(email);
        if (!allowed) throw new Error('Too many magic link requests. Please wait 5 minutes.');

        // Use nodemailer to send the verification email
        const nodemailer = await import('nodemailer');
        const transport = nodemailer.default.createTransport({
          host: env.EMAIL_SERVER_HOST,
          port: env.EMAIL_SERVER_PORT,
          auth: env.EMAIL_SERVER_USER
            ? { user: env.EMAIL_SERVER_USER, pass: env.EMAIL_SERVER_PASSWORD }
            : undefined,
          secure: env.EMAIL_SERVER_PORT === 465,
        });

        await transport.sendMail({
          to: email,
          from: env.EMAIL_FROM,
          subject: 'Sign in to Rapid Circuitry ERP',
          text: `Click to sign in: ${url}`,
          html: `<a href="${url}">Sign in to Rapid Circuitry ERP</a>`,
        });
      },
    }),
    Credentials({
      id: 'otp',
      name: 'OTP',
      credentials: {
        email: { label: 'Email', type: 'email' },
        code: { label: 'OTP Code', type: 'text' },
      },
      authorize: async (raw) => {
        const parsed = otpSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { verifyOtp } = await import('@/server/actions/auth-otp');
        const user = await verifyOtp(parsed.data.email, parsed.data.code);
        if (!user) return null;
        return {
          id: user.id,
          email: user.email,
          role: user.role as AppRole,
        };
      },
    }),
  ],
  callbacks: {
    // On sign-in (and refreshes), copy id + role onto the JWT.
    // For Resend magic link the user comes from the adapter; for OTP it comes from authorize().
    jwt: async ({ token, user, trigger }) => {
      // Capture identity on fresh sign-in
      if (user) {
        if (user.id) token.sub = user.id;
        if (user.email) token.email = user.email;
      }

      // ALWAYS re-hydrate role + orgId from the database so a stale session
      // (e.g. logging out and back in as a different user) can never show the
      // wrong role. Lookup by user id first, then fall back to email.
      const { users } = await import('@/db/schema');
      let dbUser = token.sub
        ? await db.query.users.findFirst({ where: eq(users.id, token.sub as string) })
        : null;
      if (!dbUser && token.email) {
        dbUser = await db.query.users.findFirst({ where: eq(users.email, token.email as string) });
      }
      if (dbUser) {
        token.sub = dbUser.id;
        token.email = dbUser.email;
        token.role = dbUser.role as AppRole;
        token.orgId = dbUser.orgId ?? undefined;
        token.isActive = dbUser.isActive;

        // On fresh sign-in, set totpPending if the user has TOTP enabled
        if (trigger === 'signIn') {
          if (dbUser.totpEnabled && isInternal(dbUser.role as AppRole)) {
            token.totpPending = true;
          } else {
            token.totpPending = false;
          }
        }
      } else {
        // A deleted account must never retain the privileges embedded in an old
        // JWT. Keep the token invalid until the browser signs in again.
        token.isActive = false;
        token.role = undefined;
        token.orgId = undefined;
      }
      return token;
    },
    session: ({ session, token }) => ({
      ...session,
      totpPending: token.totpPending ?? false,
      user: {
        ...session.user,
        id: (token.sub as string | undefined) ?? '',
        role: (token.role as AppRole | undefined) ?? 'engineer',
        orgId: token.orgId as string | undefined,
        isActive: token.isActive === true,
      },
    }),
    // Standard same-origin redirect. Role-based landing (clients → portal) is
    // handled server-side in (app)/layout.tsx, so no custom routing here.
    redirect: async ({ url, baseUrl }) => {
      if (url.startsWith('/')) return `${baseUrl}${url}`;
      if (new URL(url).origin === baseUrl) return url;
      return baseUrl;
    },
    authorized: ({ auth: session, request }) => {
      const path = request.nextUrl.pathname;
      const isPublic =
        path === '/' ||
        path.startsWith('/login') ||
        path.startsWith('/verify') ||
        path.startsWith('/verify-2fa');
      if (isPublic) return true;
      return Boolean(session?.user && session.user.isActive !== false);
    },
  },
});

// Each export gets an explicit named-access type so the inferred type stays portable (TS2742).
export const auth: NextAuthResult['auth'] = nextAuth.auth;
export const handlers: NextAuthResult['handlers'] = nextAuth.handlers;
export const signIn: NextAuthResult['signIn'] = nextAuth.signIn;
export const signOut: NextAuthResult['signOut'] = nextAuth.signOut;

/** Assert role membership; throw if absent. Use in server actions only. */
export async function requireRole(allowed: ReadonlyArray<AppRole>) {
  const session = await auth();
  if (!session?.user || session.user.isActive === false) throw new Error('UNAUTHENTICATED');
  if (!allowed.includes(session.user.role)) {
    throw new Error(`FORBIDDEN: requires one of ${allowed.join(', ')}`);
  }
  return session;
}

/**
 * Assert the signed-in user may open `pathname`, using the shared ROUTE_ACCESS
 * map. Prefer this over hand-written role arrays in pages: it is the same map
 * the sidebar filters on, so a visible tab is always an openable page.
 */
export async function requireRouteAccess(pathname: string) {
  const allowed = rolesForRoute(pathname);
  if (allowed === null) throw new Error(`No ROUTE_ACCESS entry for ${pathname}`);
  return requireRole(allowed);
}
