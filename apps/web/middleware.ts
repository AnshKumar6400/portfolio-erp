import { TOTP_COOKIE_NAME, verifyTotpCookie } from './src/lib/totp-cookie';
import { getToken } from 'next-auth/jwt';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Edge middleware for Caropet web app.
 *
 * Responsibilities:
 *   1. Force HTTPS in production.
 *   2. Lightweight auth gate for /(app) routes — redirect unauthenticated users to /login.
 *   3. Two-factor (TOTP) gate — a staff user whose session carries `totpPending`
 *      is forced through /verify-2fa before ANY protected route until they pass
 *      the second factor (marked by a signed `totp_verified` cookie).
 *   4. Apply security headers (CSP, HSTS, frame, content-type, referrer, permissions).
 *   5. Inject `x-pathname` for server-side role-based routing; locale stub.
 *
 * Runs on the edge runtime, so it reads the session via `getToken` (JWT decode,
 * no DB) and verifies the 2FA cookie with Web Crypto — never `node:crypto` / the
 * DB-backed `auth()`, which are not edge-safe.
 */

const SESSION_COOKIE = 'authjs.session-token';
const SECURE_SESSION_COOKIE = '__Secure-authjs.session-token';

const PUBLIC_PATHS = [
  '/',
  '/login',
  '/verify',
  '/pay', // Customer payment portal (token-authenticated externally)
  '/share', // Public project-progress link (HMAC token-authenticated)
  '/api/auth',
  '/api/health',
  '/api/webhooks',
  '/api/pay', // Payment API routes (OTP, Razorpay order, verify)
  '/api/doc-action', // Quotation accept / confirm links sent in customer emails
  '/api/tasks-digest', // Daily stale-task digest cron (CRON_SECRET-authenticated)
  '/api/irn-retry', // IRN retry cron (CRON_SECRET-authenticated)
  '/manifest.json',
  '/sw.js',
  '/robots.txt',
  '/favicon.ico',
];

function isPublic(pathname: string): boolean {
  if (pathname.startsWith('/_next')) return true;
  if (pathname.startsWith('/icons')) return true;
  if (pathname.startsWith('/branding')) return true;
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** /verify-2fa (and its server-action POST) must stay reachable for a pending
 *  user, otherwise the 2FA redirect loops forever. */
function isTwoFactorPath(pathname: string): boolean {
  return pathname === '/verify-2fa' || pathname.startsWith('/verify-2fa/');
}

function buildSecurityHeaders(isPrivateHost: boolean): Record<string, string> {
  const isProd = process.env.NODE_ENV === 'production';
  // Don't upgrade insecure requests on private LAN — the server is HTTP-only there.
  const upgradeInsecure = isProd && !isPrivateHost;

  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.sentry.io https://*.vercel-analytics.com https://*.razorpay.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self' https://*.sentry.io https://*.vercel-analytics.com https://*.razorpay.com",
    // Razorpay Checkout opens its UI/risk-detection in iframes (checkout./api.razorpay.com).
    "frame-src 'self' https://*.razorpay.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    upgradeInsecure ? 'upgrade-insecure-requests' : '',
  ]
    .filter(Boolean)
    .join('; ');

  return {
    'Content-Security-Policy': csp,
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
    'Strict-Transport-Security':
      isProd && !isPrivateHost ? 'max-age=63072000; includeSubDomains; preload' : 'max-age=0',
    'X-DNS-Prefetch-Control': 'on',
  };
}

export async function middleware(request: NextRequest) {
  const { pathname, protocol, host } = request.nextUrl;

  // 1. HTTPS enforcement in prod.
  const isPrivateHost =
    host.startsWith('localhost') ||
    host.startsWith('0.0.0.0') ||
    host.startsWith('127.') ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);

  if (process.env.NODE_ENV === 'production' && protocol === 'http:' && !isPrivateHost) {
    const httpsUrl = request.nextUrl.clone();
    httpsUrl.protocol = 'https:';
    return NextResponse.redirect(httpsUrl, 308);
  }

  // 2 + 3. Auth gate + two-factor gate for app routes.
  if (!isPublic(pathname)) {
    const secureCookie = request.cookies.get(SECURE_SESSION_COOKIE);
    const plainCookie = request.cookies.get(SESSION_COOKIE);
    const sessionCookie = plainCookie ?? secureCookie;

    // 2. Unauthenticated → /login. (Full RBAC still enforced server-side.)
    if (!sessionCookie) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.searchParams.set('callbackUrl', pathname);
      return NextResponse.redirect(loginUrl);
    }

    // 3. Two-factor gate. Skip on /verify-2fa itself (avoid a redirect loop).
    if (!isTwoFactorPath(pathname)) {
      const cookieName = secureCookie ? SECURE_SESSION_COOKIE : SESSION_COOKIE;
      const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
      const token = secret
        ? await getToken({
            req: request,
            secret,
            salt: cookieName,
            secureCookie: Boolean(secureCookie),
            cookieName,
          })
        : null;

      if (token?.totpPending === true) {
        const verified = await verifyTotpCookie(
          request.cookies.get(TOTP_COOKIE_NAME)?.value,
          String(token.sub ?? ''),
        );
        if (!verified) {
          const verifyUrl = request.nextUrl.clone();
          verifyUrl.pathname = '/verify-2fa';
          verifyUrl.search = '';
          return NextResponse.redirect(verifyUrl);
        }
      }
    }
  }

  // 4. Inject pathname into the REQUEST so (app)/layout can read it for role-based routing.
  //    Strip any client-supplied x-pathname first — otherwise a client can spoof
  //    x-pathname: /portal/customer and bypass the client-role redirect.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete('x-pathname');
  requestHeaders.set('x-pathname', pathname);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  for (const [key, value] of Object.entries(buildSecurityHeaders(isPrivateHost))) {
    response.headers.set(key, value);
  }

  // 5. Locale stub.
  response.headers.set('Content-Language', 'en-IN');

  return response;
}

export const config = {
  matcher: [
    // Run on every path except Next internals + the file extensions Vercel handles statically.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)',
  ],
};
